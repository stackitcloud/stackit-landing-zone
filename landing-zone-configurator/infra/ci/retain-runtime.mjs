// Preserve the previously deployed runtime before any deployment lane changes CF.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { omitHistoricalImage, restoreHistoricalImages } from "../../deploy/cloud-foundry/retained-images.mjs";

import { retainedArchiveHash, compressRetainedRuntime, removePrivateRuntime } from "../../deploy/cloud-foundry/retained-archives.mjs";
import { retentionWidth, runRetentionWorkers } from "./retention-workers.mjs";
import { hardenRetainedRuntime } from "./harden-retained.mjs";
import { downloadRetainedDroplet, retentionFailureReason } from "./retained-droplet.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const digest = /^[0-9a-f]{64}$/;
export function validHistoricalImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try { const url=new URL(value); return url.protocol==='https:' && !url.username && !url.password && !url.port && !url.search && !url.hash && /^[a-z0-9.-]+\.object\.storage\.eu0[12]\.onstackit\.cloud$/.test(url.hostname); } catch { return false; }
}
export function validateEntry(entry) {
  const allowed = ["archiveSha256", "templateId", "dropletId", "platformInspectionId", "applicationInspectionId", "engineVersion", "firewallImageSha256", "firewallImageDelivery", "firewallImageUrl", "inspectionArchiveSha256", "inspectionArchiveKey", "inspectionArchiveFormat", "maintenance"];
  if (!entry || Object.keys(entry).some(k => !allowed.includes(k)) ||
      (entry.firewallImageDelivery !== undefined && (entry.firewallImageDelivery !== "on-demand-v1" || !entry.firewallImageSha256)) ||
      (entry.firewallImageUrl !== undefined && (!entry.firewallImageSha256 || !validHistoricalImageUrl(entry.firewallImageUrl))) ||
      (entry.inspectionArchiveSha256 !== undefined && !digest.test(entry.inspectionArchiveSha256)) ||
      (entry.inspectionArchiveKey !== undefined && (!digest.test(entry.inspectionArchiveKey) || !digest.test(entry.inspectionArchiveSha256))) ||
      (entry.inspectionArchiveFormat !== undefined && (!["gzip","xz"].includes(entry.inspectionArchiveFormat) || !digest.test(entry.inspectionArchiveSha256))) ||
      !digest.test(entry.archiveSha256) ||
      [entry.templateId, entry.dropletId, entry.platformInspectionId].some(v => !uuid.test(v)) ||
      entry.applicationInspectionId !== undefined && !uuid.test(entry.applicationInspectionId) ||
      !["1.12.5", "1.12.6"].includes(entry.engineVersion) ||
      entry.firewallImageSha256 !== undefined && !digest.test(entry.firewallImageSha256))
    throw Error("Invalid retained runtime descriptor");
  if(entry.maintenance){
    const m=entry.maintenance,keys=["templateName","platformRevision","applicationRevisions","providerLockSha256","recipeSha256","predecessors"];
    if(Object.keys(m).sort().join()!==keys.sort().join()||!/^lzc-plan-template-[a-f0-9]{64}$/.test(m.templateName)||!/^[a-f0-9]{40}$/.test(m.platformRevision)||!digest.test(m.providerLockSha256)||!digest.test(m.recipeSha256)||!Array.isArray(m.applicationRevisions)||m.applicationRevisions.length>32||m.applicationRevisions.some(v=>!/^[a-f0-9]{40}$/.test(v))||!Array.isArray(m.predecessors)||!m.predecessors.length||m.predecessors.length>128)
      throw Error("Invalid retained native maintenance descriptor");
    const seen=new Set();for(const p of m.predecessors){if(!p||Object.keys(p).some(k=>!["templateId","dropletId","platformInspectionId","applicationInspectionId"].includes(k))||[p.templateId,p.dropletId,p.platformInspectionId].some(v=>!uuid.test(v))||p.applicationInspectionId!==undefined&&!uuid.test(p.applicationInspectionId)||seen.has(p.dropletId))throw Error("Invalid retained native predecessor");seen.add(p.dropletId);}
  }
  return entry;
}
export function verifyDownloadLocation(location) {
  const url = new URL(location);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !(url.hostname.endsWith(".cf.eu01.stackit.cloud") || url.hostname === "object.storage.eu01.onstackit.cloud"))
    throw Error("Unexpected CF droplet download origin");
  return url;
}
export async function retainRuntime({ descriptions, directory, privateDirectory, spaceId, runnerSpaceId, cf, request = fetch, restoreImages = restoreHistoricalImages, maintenance = hardenRetainedRuntime }) {
  if (!uuid.test(spaceId) || !uuid.test(runnerSpaceId)) throw Error("Invalid retention scope");
  const apps = cf(["curl", `/v3/apps?names=landing-zone-configurator&space_guids=${spaceId}`]);
  if (!Array.isArray(apps.resources) || apps.pagination?.total_results !== apps.resources.length || apps.resources.length > 1)
    throw Error("Runtime retention application lookup failed");
  const [app] = apps.resources;
  if (!app) return;
  if (!uuid.test(app.guid) || app.name !== "landing-zone-configurator" || app.relationships?.space?.data?.guid !== spaceId)
    throw Error("Unexpected runtime retention application");
  const current = cf(["curl", `/v3/apps/${app.guid}/environment_variables`]).var;
  if (!current || typeof current !== "object") throw Error("Runtime environment unavailable");
  if (current.LZC_EXECUTION_ENABLED !== "true" && !current.LZC_RUNNER_TEMPLATE_ID) return;
  const templateId = current.LZC_RUNNER_TEMPLATE_ID, dropletId = current.LZC_RUNNER_DROPLET_ID;
  if (![templateId, dropletId].every(v => uuid.test(v)) || current.LZC_RUNNER_SPACE_ID !== runnerSpaceId)
    throw Error("Existing runtime scope unavailable; explicit migration required");
  const droplet = cf(["curl", `/v3/apps/${app.guid}/droplets/current`]);
  if (!uuid.test(droplet.guid) || droplet.state !== "STAGED" || droplet.checksum?.type !== "sha256" || !digest.test(droplet.checksum?.value))
    throw Error("Previous CF application has no verified droplet");
  const token = cf(["oauth-token"], true).trim();
  if (!/^bearer [^\s]+$/i.test(token)) throw Error("CF authentication unavailable");
  const scratch = await mkdtemp(join(privateDirectory, "retained-runtime-"));
  let stage = "download";
  try {
    const report = detail => console.log(JSON.stringify({ event: "runtime_retention_progress", ...detail }));
    const archive = join(scratch, "droplet.tgz");
    await downloadRetainedDroplet({ dropletId: droplet.guid, token, archive, sha256: droplet.checksum.value, request, verifyLocation: verifyDownloadLocation, report });
    stage = "extract"; report({ stage });
    execFileSync("python3", [new URL("./retained-runtime-extract.py", import.meta.url).pathname, archive, join(scratch,"extracted")], { stdio: "pipe", timeout: 180000 });
    const root = join(scratch,"extracted/app");
    const old = JSON.parse(await readFile(join(root,"retained-runners.json"),"utf8").catch(e => {
      if(e.code !== "ENOENT") throw e; return "[]";
    }));
    if (!Array.isArray(old) || old.length > 32) throw Error("Retained runtime capacity reached; review active deployments before cleanup");
    old.forEach(validateEntry);
    stage = "restore_archives"; report({ stage, workers: retentionWidth(old.length) });
    const reusable = await runRetentionWorkers({ job: "archives", root, directory }, old.length);
    const { fingerprint, LocalPlanRunner } = await import(pathToFileURL(resolve(directory,"apps/api/dist/plans/local.js")));
    const { CloudFoundryPlanRunner } = await import(pathToFileURL(resolve(directory,"apps/api/dist/plans/cloud-foundry.js"))).catch(error=>{if(error.code!=="ERR_MODULE_NOT_FOUND")throw error;return {};});
    const inspection = join(root,"inspection");
    const metadata = JSON.parse(await readFile(join(inspection,"platform-source.json"),"utf8"));
    stage = "verify_current"; report({ stage });
    const entry = validateEntry({ archiveSha256: droplet.checksum.value, templateId, dropletId,
      platformInspectionId: await fingerprint(inspection),
      applicationInspectionId: await fingerprint(inspection,"application"),
      engineVersion: JSON.parse(execFileSync(join(inspection,"tools/tofu"),["version","-json"],{encoding:"utf8",timeout:10000,env:{PATH:"/usr/bin:/bin",CHECKPOINT_DISABLE:"1"}})).terraform_version, ...(metadata.firewallImageDelivery ? {firewallImageDelivery:metadata.firewallImageDelivery}:{}), ...(metadata.firewallImageSha256 ? {firewallImageSha256:metadata.firewallImageSha256}: {}) });
    const catalogue = old.filter(value => validateEntry(value).dropletId !== dropletId);
    catalogue.push(entry);
    if(catalogue.length > 32)throw Error("Retained runtime capacity reached; review active deployments before cleanup");
    if(new Set(catalogue.map(v=>v.dropletId)).size !== catalogue.length)throw Error("Duplicate retained runtime");
    await mkdir(join(directory,"retained-inspection"),{recursive:true,mode:0o700});
    const shared = new Map();
    const published = [];
    let maintenanceDonor = false;
    const currentInspection = join(directory,"inspection");
    const hardened = await readFile(join(currentInspection,"tools/native-runtime.json"),"utf8")
      .then(()=>true,error=>{if(error.code!=="ENOENT")throw error;return false;});
    const items = catalogue.map(item => ({
      item, source: item === entry ? inspection : join(root,"retained-inspection",item.inspectionArchiveKey ?? item.archiveSha256),
    }));
    // Current and on-demand packages never read a deferred legacy image. Keep
    // all aliases of a writable archive out of this first verification group.
    const deferred = new Set(old.filter(item => item.firewallImageSha256 && !item.firewallImageDelivery)
      .map(item => item.inspectionArchiveKey ?? item.archiveSha256));
    const waitsForImage = ({ item }) => item !== entry && deferred.has(item.inspectionArchiveKey ?? item.archiveSha256);
    const ready = items.filter(record => !waitsForImage(record));
    const legacy = items.filter(waitsForImage);
    const inspect = group => runRetentionWorkers({
      job: "inspect", items: group, directory, scratch, describe: Boolean(descriptions), hardened,
    }, group.length);
    stage = "verify_historical"; report({ stage, count: ready.length, workers: retentionWidth(ready.length) });
    const restore = async () => {
      const started = Date.now();
      report({ stage: "restore_images", count: deferred.size });
      await restoreImages(root, join(scratch,"historical-image-cache"));
      report({ stage: "images_restored", elapsedMs: Date.now() - started });
    };
    const [verified, images] = await Promise.allSettled([
      inspect(ready), restore(),
    ]);
    if (images.status === "rejected") { stage = "restore_images"; throw images.reason; }
    if (verified.status === "rejected") throw verified.reason;
    const checks = verified.value;
    if (legacy.length) {
      stage = "verify_image_backed"; report({ stage, count: legacy.length, workers: retentionWidth(legacy.length) });
      for (const [id, check] of await inspect(legacy)) checks.set(id, check);
    }
    if (checks.size !== items.length || items.some(({item}) => !checks.has(item.dropletId)))
      throw Error("Incomplete retained runtime checks");
    stage = "publish_historical"; report({ stage });
    for (const record of items) {
      const { item } = record;
      let { source } = record;
      const sourceKey = item.inspectionArchiveKey ?? item.archiveSha256;
      const check = checks.get(item.dropletId);
      if (item.firewallImageSha256) {
        const { platformFirewallImage } = await import(pathToFileURL(join(source,"packages/contracts/dist/index.js")));
        if (platformFirewallImage?.sha256 !== item.firewallImageSha256) throw Error("Historical image descriptor mismatch");
        item.firewallImageUrl = platformFirewallImage.url;
        validateEntry(item);
      }
      if(check.maintenance){
        if(!maintenanceDonor){
          await cp(currentInspection,join(privateDirectory,"native-maintenance-donor"),{recursive:true,mode:constants.COPYFILE_FICLONE,errorOnExist:true,force:false,verbatimSymlinks:true});
          maintenanceDonor=true;
        }
        const previous=item.maintenance?.predecessors??[{templateId:item.templateId,dropletId:item.dropletId,platformInspectionId:item.platformInspectionId,...(item.applicationInspectionId?{applicationInspectionId:item.applicationInspectionId}:{})}];
        if(item.maintenance){
          if(!CloudFoundryPlanRunner)throw Error("Native successor lookup unavailable");
          const actual=await CloudFoundryPlanRunner.qualifiedTemplate({username:process.env.LZC_RUNNER_CF_USERNAME??current.LZC_RUNNER_CF_USERNAME,password:process.env.LZC_RUNNER_CF_PASSWORD??current.LZC_RUNNER_CF_PASSWORD,spaceId:runnerSpaceId,templateId:item.templateId},item.maintenance.templateName);
          if(!previous.some(p=>p.dropletId===actual.dropletId))previous.push({...actual,platformInspectionId:item.platformInspectionId,...(item.applicationInspectionId?{applicationInspectionId:item.applicationInspectionId}:{})});
        }
        const destination=join(scratch,"corrected",item.dropletId);
        stage = "native_maintenance"; report({ stage });
        await maintenance(currentInspection,source,destination,item.engineVersion);
        const originalPlatformId=item.platformInspectionId;
        item.platformInspectionId=await fingerprint(destination);
        if(item.applicationInspectionId)item.applicationInspectionId=await fingerprint(destination,"application");
        const verified=await LocalPlanRunner.open(destination,join(scratch,"verify-corrected",item.dropletId),"platform",{inspectionId:item.platformInspectionId,engineVersion:item.engineVersion,...(item.firewallImageSha256?{firewallImageSha256:item.firewallImageSha256}:{})});
        if(descriptions)check.platform=verified.describe();
        if(descriptions && item.applicationInspectionId)check.application=(await LocalPlanRunner.open(destination,join(scratch,"verify-app-corrected",item.dropletId),"application",{inspectionId:item.applicationInspectionId,engineVersion:item.engineVersion})).describe();
        const sourceLock=createHash("sha256").update(await readFile(join(destination,"accelerator/.terraform.lock.hcl"))).digest("hex");
        const appManifest=await readFile(join(destination,"application-execution.json"),"utf8").then(JSON.parse,error=>{if(error.code!=="ENOENT")throw error;return null;});
        const appMetadata=await readFile(join(destination,"application-source.json"),"utf8").then(JSON.parse,error=>{if(error.code!=="ENOENT")throw error;return null;});
        const provider=JSON.parse(await readFile(join(destination,"tools/native-runtime.json"),"utf8"));
        const suffix=createHash("sha256").update(JSON.stringify([item.platformInspectionId,item.applicationInspectionId,item.engineVersion,item.firewallImageSha256])).digest("hex");
        item.maintenance={templateName:`lzc-plan-template-${suffix}`,platformRevision:verified.acceleratorCommit,applicationRevisions:item.applicationInspectionId?(appManifest?appManifest.profiles.filter(p=>p.status==="supported").map(p=>p.revision):[appMetadata?.acceleratorCommit??"c4b43c36af198985980b17626c48d357795e3fbd"]):[],providerLockSha256:sourceLock,recipeSha256:provider.recipeSha256,predecessors:previous};
        validateEntry(item);source=destination;
        await writeFile(join(privateDirectory,"native-maintenance-required"),"true\n",{mode:0o600});
        console.log(JSON.stringify({event:"retained_native_maintenance",previousInspection:originalPlatformId,correctedInspection:item.platformInspectionId,engineVersion:item.engineVersion}));
      }
      if(item.maintenance){
        if(!maintenanceDonor){await cp(currentInspection,join(privateDirectory,"native-maintenance-donor"),{recursive:true,mode:constants.COPYFILE_FICLONE,errorOnExist:true,force:false,verbatimSymlinks:true});maintenanceDonor=true;}
        await writeFile(join(privateDirectory,"native-maintenance-required"),"true\n",{mode:0o600});
        if(item.firewallImageSha256 && !item.firewallImageDelivery){
          const cache=join(privateDirectory,"native-maintenance-images");await mkdir(cache,{recursive:true,mode:0o700});
          const image=join(cache,item.firewallImageSha256+".qcow2");
          await copyFile(join(source,"accelerator/firewall-image.qcow2"),image,constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL).catch(error=>{if(error.code!=="EEXIST")throw error;});
        }
      }
      if(descriptions){
        descriptions[item.platformInspectionId]=check.platform;
        if(item.applicationInspectionId)descriptions[item.applicationInspectionId]=check.application;
      }
      const cleanupCorrected=async()=>{if(source.startsWith(join(scratch,"corrected")+"/"))await removePrivateRuntime(source);};
      const identity = JSON.stringify([item.platformInspectionId,item.applicationInspectionId,item.engineVersion,item.firewallImageSha256]);
      const previous = shared.get(identity);
      if(previous?.item?.maintenance && item.maintenance){
        const first=previous.item.maintenance,second=item.maintenance;
        if(JSON.stringify({...first,predecessors:[]})!==JSON.stringify({...second,predecessors:[]}))throw Error("Conflicting native maintenance scope");
        for(const candidate of second.predecessors){const existing=first.predecessors.find(p=>p.dropletId===candidate.dropletId);if(existing&&JSON.stringify(existing)!==JSON.stringify(candidate))throw Error("Conflicting native predecessor proof");if(!existing)first.predecessors.push(candidate);}
        validateEntry(previous.item);
        await cleanupCorrected();
        continue;
      }
      if(previous){
        item.inspectionArchiveKey = previous.key;
        item.inspectionArchiveSha256 = previous.sha256;
        item.inspectionArchiveFormat = "xz";
        published.push(item);
        await cleanupCorrected();
        continue;
      }
      delete item.inspectionArchiveKey;
      const destination = join(directory,"retained-inspection",item.archiveSha256);
      // Only carry forward the exact input verified above. A corrected runtime
      // has a different source and must always be packaged from scratch.
      const prior=reusable.get(sourceKey);
      if(prior && source===join(root,"retained-inspection",sourceKey) && prior.sha256===item.inspectionArchiveSha256){
        stage = "reuse_archive"; report({ stage, index: published.length });
        const output=destination+".tar.xz";
        await copyFile(prior.archive,output,constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL);
        if(await retainedArchiveHash(output)!==prior.sha256)throw Error("Historical archive changed during transfer");
        shared.set(identity,{key:item.archiveSha256,sha256:prior.sha256,item});
        published.push(item);
        continue;
      }
      // Rebase remaining archives onto this release's complete inspection package.
      // Its authenticated manifest carries old bytes only where they differ;
      // unchanged public files are reconstructed from exact SHA-256 matches.

      stage = "copy_archive"; report({ stage });
      await cp(source,destination,{recursive:true,errorOnExist:true,force:false,preserveTimestamps:true});
      if (item.firewallImageSha256 && !item.firewallImageDelivery) await omitHistoricalImage(destination,item.firewallImageSha256);
      stage = "compress_archive"; report({ stage });
      item.inspectionArchiveSha256 = await compressRetainedRuntime(destination, "xz", join(directory,"inspection"));
      item.inspectionArchiveFormat = "xz";
      shared.set(identity,{key:item.archiveSha256,sha256:item.inspectionArchiveSha256,item});
      published.push(item);
      await cleanupCorrected();
    }
    if(published.length>32)throw Error("Retained runtime capacity reached; review active deployments before cleanup");
    await writeFile(join(directory,"retained-runners.json"),JSON.stringify(published),{mode:0o600,flag:"wx"});
    console.log(`Preserved ${published.length} verified historical runtime packages`);
    const sizes = await Promise.all([...shared.values()].map(item => stat(join(directory,"retained-inspection",item.key+".tar.xz"))));
    console.log(JSON.stringify({event:"retained_runtime_transport",runtimeBindings:published.length,archives:sizes.length,archiveBytes:sizes.reduce((total,item)=>total+item.size,0)}));
  } catch (error) {
    console.error(JSON.stringify({ event: "runtime_retention_failed", stage, reason: retentionFailureReason(error) }));
    throw error;
  } finally { await removePrivateRuntime(scratch); }
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  try {
    const descriptions={};
    await retainRuntime({descriptions,directory:resolve(".local/release"),privateDirectory:process.env.LZC_PRIVATE,spaceId:process.env.LZC_CF_SPACE_ID,runnerSpaceId:process.env.LZC_RUNNER_SPACE_ID,cf(args,raw=false){
      const value=execFileSync("cf",args,{encoding:"utf8",timeout:45000,maxBuffer:4*1024*1024});return raw?value:JSON.parse(value);
    }});
    const {stageCatalogue}=await import("./inspection-catalogue.mjs");
    await stageCatalogue(resolve(".local/release"),process.env.LZC_PRIVATE,descriptions);
  }catch { console.error("Runtime retention failed; deployment stopped before staging. Existing application and runner remain unchanged.");process.exitCode=1; }
}
