// Qualify new immutable CF task templates for corrected retained runtimes.
// This lane handles public executable/source bytes only, never customer State.
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateEntry } from './retain-runtime.mjs';
import { restoreRuntimeWorkspaceLinks } from './harden-retained.mjs';
import { removePrivateRuntime } from '../../deploy/cloud-foundry/retained-archives.mjs';
import { omitHistoricalImage } from '../../deploy/cloud-foundry/retained-images.mjs';

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function sha(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
function cf(args, json=true){const value=execFileSync('cf',args,{encoding:'utf8',timeout:900000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']});return json?JSON.parse(value):value;}
export function successorRecords(entry, successor){
  validateEntry(entry);if(!uuid.test(successor))throw Error('Invalid qualified native successor');
  const m=entry.maintenance;if(!m)return [];
  return m.predecessors.filter(p=>p.dropletId!==successor).map(p=>({predecessor:p.dropletId,successor,
    platformRevision:m.platformRevision,applicationRevisions:m.applicationRevisions,engineVersion:entry.engineVersion,
    providerLockSha256:m.providerLockSha256,recipeSha256:m.recipeSha256,
    originalInspectionId:p.platformInspectionId,correctedInspectionId:entry.platformInspectionId}));
}
export function uniqueSuccessorRecords(records){
  const result=new Map();for(const r of records){const old=result.get(r.predecessor);if(old&&JSON.stringify(old)!==JSON.stringify(r))throw Error('Conflicting native runtime successors');result.set(r.predecessor,r);}return [...result.values()];
}
export async function stageNativeSuccessors({directory,privateDirectory,spaceId,runId,command=cf}){
  if(!uuid.test(spaceId)||!/^\d+$/.test(runId))throw Error('Invalid native qualification scope');
  const catalogue=JSON.parse(await readFile(join(directory,'retained-runners.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '[]';}));
  if(!Array.isArray(catalogue)||catalogue.length>32)throw Error('Invalid native catalogue');catalogue.forEach(validateEntry);
  const qualified=new Map(),records=[],templates={};
  for(const entry of catalogue){
    const m=entry.maintenance;if(!m)continue;
    if(qualified.has(m.templateName)){records.push(...successorRecords(entry,qualified.get(m.templateName)));continue;}
    const found=command(['curl',`/v3/apps?space_guids=${spaceId}&names=${m.templateName}`]);
    if(!Array.isArray(found.resources)||found.pagination?.total_results!==found.resources.length||found.resources.length>1)throw Error('Ambiguous native template');
    let app=found.resources[0],droplet;
    if(app){
      if(!uuid.test(app.guid)||app.relationships?.space?.data?.guid!==spaceId||app.name!==m.templateName)throw Error('Native template scope changed');
      const metadata=command(['curl',`/v3/apps/${app.guid}`]);
      const receipt=metadata.metadata?.annotations?.['lzc-qualified-runtime'];
      if(receipt){droplet=command(['curl',`/v3/apps/${app.guid}/droplets/current`]);if(droplet.state!=='STAGED'||!uuid.test(droplet.guid)||receipt!==`${app.guid}:${droplet.guid}:${m.templateName.slice('lzc-plan-template-'.length)}`)throw Error('Native template receipt changed');}
    }
    if(!droplet){
      await writeFile(join(privateDirectory,'staged-template-name'),m.templateName+'\n',{mode:0o600});
      const scratch=await mkdtemp(join(privateDirectory,'native-stage-'));
      try{
        const root=join(scratch,'runner'),key=entry.inspectionArchiveKey??entry.archiveSha256;
        if(entry.inspectionArchiveFormat!=='xz'||!entry.inspectionArchiveSha256)throw Error('Native archive proof missing');
        execFileSync('python3',[new URL('../../app/apps/api/assets/retained-runtime.py',import.meta.url).pathname,'unpack',join(directory,'retained-inspection',key+'.tar.xz'),entry.inspectionArchiveSha256,root,join(privateDirectory,'native-maintenance-donor')],{timeout:300000,stdio:'pipe'});
        if(entry.firewallImageSha256 && !entry.firewallImageDelivery){
          const image=join(privateDirectory,'native-maintenance-images',entry.firewallImageSha256+'.qcow2');
          if(await sha(image)!==entry.firewallImageSha256)throw Error('Native image checksum changed');
          await copyFile(image,join(root,'accelerator/firewall-image.qcow2'),constants.COPYFILE_FICLONE);
        }
        const {LocalPlanRunner}=await import(pathToFileURL(resolve(directory,'apps/api/dist/plans/local.js')));
        await LocalPlanRunner.open(root,join(scratch,'inspect'),'platform',{inspectionId:entry.platformInspectionId,engineVersion:entry.engineVersion,...(entry.firewallImageSha256?{firewallImageSha256:entry.firewallImageSha256}:{})});
        if(entry.applicationInspectionId)await LocalPlanRunner.open(root,join(scratch,'inspect-app'),'application',{inspectionId:entry.applicationInspectionId,engineVersion:entry.engineVersion});
        const sources=['accelerator'];
        for(const relative of ['application-src/application','retirement-src/retirement'])if(await lstat(join(root,relative)).catch(e=>{if(e.code!=='ENOENT')throw e;return null;}))sources.push(relative);
        for(const name of await readdir(join(root,'application-sources')).catch(e=>{if(e.code!=='ENOENT')throw e;return [];}))if(/^[a-f0-9]{40}$/.test(name))sources.push(`application-sources/${name}/application`);
        if(entry.firewallImageSha256 && !entry.firewallImageDelivery)await omitHistoricalImage(root,entry.firewallImageSha256);
        await restoreRuntimeWorkspaceLinks(root);
        command(['push','--task','-f','deploy/runner/manifest.yml','-p',root,'--var',`LZC_RUNNER_TEMPLATE_NAME=${m.templateName}`,'--vars-file',join(privateDirectory,'runner-vars.json'),'--redact-env'],false);
        const staged=command(['curl',`/v3/apps?space_guids=${spaceId}&names=${m.templateName}`]);
        if(staged.pagination?.total_results!==1||staged.resources?.length!==1)throw Error('Staged native template missing');
        app=staged.resources[0];if(!uuid.test(app.guid)||app.relationships?.space?.data?.guid!==spaceId)throw Error('Staged native template scope changed');
        droplet=command(['curl',`/v3/apps/${app.guid}/droplets/current`]);if(droplet.state!=='STAGED'||!uuid.test(droplet.guid))throw Error('Native droplet not staged');
        // Static argv-derived paths contain only reviewed literals or hex source revisions.
        const check=`./tools/python3 -c "import gzip, lzma, ssl, xml.etree.ElementTree" && ./runtime/bin/node --input-type=module -e 'await import("./apps/worker/dist/runner.js")' && ./runtime/bin/node tools/verify-native-runtime.mjs ${sources.join(' ')}`;
        command(['run-task',m.templateName,'--command',check,'--name',`native-${runId}`,'-m','1024M','-k','4096M','--wait'],false);
        const receipt=`${app.guid}:${droplet.guid}:${m.templateName.slice('lzc-plan-template-'.length)}`;
        command(['curl',`/v3/apps/${app.guid}`,'-X','PATCH','-d',JSON.stringify({metadata:{annotations:{'lzc-qualified-runtime':receipt}}})]);
      }finally{await removePrivateRuntime(scratch);}
    }
    templates[m.templateName]={templateId:app.guid,dropletId:droplet.guid};
    qualified.set(m.templateName,droplet.guid);records.push(...successorRecords(entry,droplet.guid));
    console.log(JSON.stringify({event:'native_successor_qualified',engineVersion:entry.engineVersion,inspectionId:entry.platformInspectionId,dropletId:droplet.guid}));
  }
  const mappings=uniqueSuccessorRecords(records);
  await writeFile(join(privateDirectory,'native-successors.json'),JSON.stringify(mappings),{flag:'wx',mode:0o600});
  await writeFile(join(privateDirectory,'inspection-templates.json'),JSON.stringify(templates),{flag:'wx',mode:0o600});
  return mappings.length;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077);
  try{const count=await stageNativeSuccessors({directory:resolve('.local/release'),privateDirectory:process.env.LZC_PRIVATE,spaceId:process.env.LZC_RUNNER_SPACE_ID,runId:process.env.GITHUB_RUN_ID});console.log(`Qualified native maintenance mappings: ${count}`);}
  catch{console.error('Retained native qualification failed; activation stopped.');process.exitCode=1;}
}
