import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, cp, lstat, mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { compressRetainedRuntime, restoreHistoricalArchives } from "../../deploy/cloud-foundry/retained-archives.mjs";
import { retentionWidth, runRetentionWorkers } from "./retention-workers.mjs";
import { retainRuntime, validateEntry, verifyDownloadLocation } from "./retain-runtime.mjs";
const id="11111111-1111-4111-a111-111111111111", other="22222222-2222-4222-a222-222222222222";
const entry={archiveSha256:"a".repeat(64),templateId:id,dropletId:other,platformInspectionId:id,engineVersion:"1.12.6"};
test("retained catalogue forbids tenant-controlled paths and unknown engines",()=>{
 assert.deepEqual(validateEntry(entry),entry);
 for(const value of [{...entry,path:"/tmp/job"},{...entry,archiveSha256:"../x"},{...entry,engineVersion:"latest"},{...entry,applicationInspectionId:"wrong"},{...entry,firewallImageUrl:"https://opnsense.object.storage.eu01.onstackit.cloud/x"},{...entry,firewallImageSha256:"d".repeat(64),firewallImageUrl:"https://attacker.test/x"}])assert.throws(()=>validateEntry(value));
});
test("download never follows off-platform, plaintext or credential-bearing redirects",()=>{
 assert.equal(verifyDownloadLocation("https://blobstore.system.01.cf.eu01.stackit.cloud/object?signature=x").protocol,"https:");
 assert.equal(verifyDownloadLocation("https://object.storage.eu01.onstackit.cloud/cf-droplet?signature=x").protocol,"https:");
 for(const value of ["http://blobstore.system.01.cf.eu01.stackit.cloud/x","https://cf.eu01.stackit.cloud.attacker.test/x","https://user:password@blobstore.system.01.cf.eu01.stackit.cloud/x","https://blobstore.system.01.cf.eu01.stackit.cloud:444/x"])assert.throws(()=>verifyDownloadLocation(value));
});
for (const engine of ["1.12.5","1.12.6"]) for (const deferred of [false,true,"compressed","shared","shared-compressed","shared-xz"]) test("previous deployed inspection survives staging; engine="+engine+" deferred history="+deferred,async()=>{
 const root=await mkdtemp(join(tmpdir(),"lzc-retention-test-"));
 const savedPath=process.env.PATH;
 try{
  const tree=join(root,"tree"),directory=join(root,"release");
  await mkdir(join(tree,"app/inspection"),{recursive:true});
  const historicalImage=Buffer.from("verified historical appliance image"),imageSha=createHash("sha256").update(historicalImage).digest("hex");
  await mkdir(join(tree,"app/inspection/accelerator"));
  await mkdir(join(tree,"app/inspection/tools"));
  await writeFile(join(tree,"app/inspection/tools/tofu"),`#!/bin/sh\nprintf '{"terraform_version":"${engine}"}'\n`,{mode:0o700});
  await mkdir(join(tree,"app/inspection/packages/contracts/dist"),{recursive:true});
  await writeFile(join(tree,"app/inspection/package.json"),'{"type":"module"}');
  await writeFile(join(tree,"app/inspection/packages/contracts/dist/index.js"),`export const platformFirewallImage=${JSON.stringify({url:"https://opnsense.object.storage.eu01.onstackit.cloud/old.qcow2",sha256:imageSha})};`);
  await writeFile(join(tree,"app/inspection/accelerator/firewall-image.qcow2"),historicalImage);
  await writeFile(join(tree,"app/inspection/platform-source.json"),JSON.stringify({firewallImageSha256:imageSha}));
  await writeFile(join(tree,"app/inspection/immutable-marker"),"original runtime");
  await mkdir(join(directory,"apps/api/dist/plans"),{recursive:true});
  await cp(join(tree,"app/inspection"),join(directory,"inspection"),{recursive:true});
  await writeFile(join(directory,"inspection/immutable-marker"),"current runtime differs");
  await chmod(join(directory,"inspection"),0o700);
  for(const file of ["package.json","platform-source.json","immutable-marker","packages/contracts/dist/index.js","accelerator/firewall-image.qcow2"])
   await chmod(join(directory,"inspection",file),0o644);
  await writeFile(join(directory,"package.json"),'{"type":"module"}');
  await writeFile(join(directory,"apps/api/dist/plans/local.js"),`export async function fingerprint(){return ${JSON.stringify(id)}};export class LocalPlanRunner{
    static async open(root,jobs,broker,expected){
      if(expected.inspectionId!==${JSON.stringify(id)})throw Error('wrong inspection');
      if(broker==='platform')await import('node:fs/promises').then(fs=>fs.access(root+'/accelerator/firewall-image.qcow2'));
      return {describe:()=>({broker,engine:expected.engineVersion})};
    }
    static async openRetainedPair(root,p,a,platform,application,startup,offline){
      if(!offline)throw Error('expected offline verification');
      return {platform:await this.open(root,p,'platform',platform),application:await this.open(root,a,'application',application)};
    }
  }`);
  const oldArchive="b".repeat(64), oldDroplet="33333333-3333-4333-a333-333333333333";
  if(deferred){
   const oldRoot=join(tree,"app/retained-inspection",oldArchive);
   await cp(join(tree,"app/inspection"),oldRoot,{recursive:true});
   await rm(join(oldRoot,"accelerator/firewall-image.qcow2"));
   const inspectionArchiveSha256=["compressed","shared-compressed","shared-xz"].includes(deferred)?await compressRetainedRuntime(oldRoot,deferred==="shared-xz"?"xz":"gzip"):undefined;
   const retained={...entry,engineVersion:engine,archiveSha256:oldArchive,dropletId:oldDroplet,firewallImageSha256:imageSha,firewallImageUrl:"https://opnsense.object.storage.eu01.onstackit.cloud/old.qcow2",...(String(deferred).startsWith("shared")?{applicationInspectionId:id}:{}),...(inspectionArchiveSha256?{inspectionArchiveSha256}:{}),...(deferred==="shared-xz"?{inspectionArchiveFormat:"xz"}:{})};
   const aliases=deferred==="shared-compressed"?[{...retained,archiveSha256:"c".repeat(64),dropletId:"44444444-4444-4444-a444-444444444444",inspectionArchiveKey:oldArchive}]:[];
   await writeFile(join(tree,"app/retained-runners.json"),JSON.stringify([retained,...aliases]));
  }
  const archive=join(root,"fixture.tgz");execFileSync("tar",["-czf",archive,"-C",tree,"."]);
  const bytes=await readFile(archive),checksum=createHash("sha256").update(bytes).digest("hex");
  const calls=[];
  const cf=(args,raw)=>{
   if(raw)return "bearer private-token";
   if(args[1].includes("?names="))return {pagination:{total_results:1},resources:[{guid:id,name:"landing-zone-configurator",relationships:{space:{data:{guid:id}}}}]};
   if(args[1].endsWith("environment_variables"))return {var:{LZC_EXECUTION_ENABLED:"true",LZC_RUNNER_TEMPLATE_ID:id,LZC_RUNNER_DROPLET_ID:other,LZC_RUNNER_SPACE_ID:other,PRIVATE_SECRET:"never copied"}};
   return {guid:other,state:"STAGED",checksum:{type:"sha256",value:checksum}};
  };
  const descriptions=engine==="1.12.6"?{}:undefined;
  await retainRuntime({descriptions,directory,privateDirectory:root,spaceId:id,runnerSpaceId:other,cf,
   ...(deferred?{restoreImages:async(extracted)=>{await writeFile(join(extracted,"retained-inspection",oldArchive,"accelerator/firewall-image.qcow2"),historicalImage);}}:{}),
   request:async(url,options)=>{
   calls.push({url:String(url),options});return calls.length===1?new Response(null,{status:302,headers:{location:"https://blobstore.system.01.cf.eu01.stackit.cloud/test"}}):new Response(bytes);
  }});
  const catalogue=JSON.parse(await readFile(join(directory,"retained-runners.json"),"utf8"));
  if(descriptions)assert.deepEqual(descriptions[id],{broker:"application",engine});
  if(deferred)assert.equal(catalogue[0].dropletId,oldDroplet);
  const captured=catalogue.find(x=>x.dropletId===other);
  assert.equal(catalogue.length,deferred==="shared-compressed"?3:deferred?2:1);assert.equal(captured.platformInspectionId,id);
  assert.equal(captured.archiveSha256,checksum);
  assert.equal(captured.engineVersion,engine);
  const key=captured.inspectionArchiveKey??checksum;
  if(String(deferred).startsWith("shared")){
    assert.equal(key,oldArchive);
    assert.equal(new Set(catalogue.map(e=>e.inspectionArchiveKey??e.archiveSha256)).size,1);
    assert.equal(new Set(catalogue.map(e=>e.dropletId)).size,catalogue.length);
  }
  assert.equal(captured.firewallImageSha256,imageSha);
  assert.match(captured.firewallImageUrl,/old.qcow2$/);
  assert.match(captured.inspectionArchiveSha256,/^[a-f0-9]{64}$/);
  await assert.rejects(readFile(join(directory,"retained-inspection",key,"immutable-marker")),{code:"ENOENT"});
  await restoreHistoricalArchives(directory);
  if(deferred)await assert.rejects(readFile(join(directory,"retained-inspection",oldArchive,"accelerator/firewall-image.qcow2")),{code:"ENOENT"});
  await assert.rejects(readFile(join(directory,"retained-inspection",key,"accelerator/firewall-image.qcow2")),{code:"ENOENT"});
  assert.equal(await readFile(join(directory,"retained-inspection",key,"immutable-marker"),"utf8"),"original runtime");
  assert.equal(calls[0].options.headers.Authorization,"bearer private-token");
  assert.equal(calls[1].options.headers,undefined);
  assert.doesNotMatch(JSON.stringify(catalogue),/private-token|never copied/);
 }finally{process.env.PATH=savedPath;await rm(root,{recursive:true,force:true});}
});
test("an ambiguous application or changed runner scope fails before downloading",async()=>{
 for(const ambiguous of [true,false]){
  let requested=false;
  await assert.rejects(retainRuntime({spaceId:id,runnerSpaceId:other,cf(args){
   if(args[1].includes("?names="))return {pagination:{total_results:ambiguous?2:1},resources:[{guid:id,name:"landing-zone-configurator",relationships:{space:{data:{guid:id}}}}]};
   return {var:{LZC_EXECUTION_ENABLED:"true",LZC_RUNNER_TEMPLATE_ID:id,LZC_RUNNER_DROPLET_ID:other,LZC_RUNNER_SPACE_ID:id}};
  },request(){requested=true;throw Error("Unexpected download");}}));
  assert.equal(requested,false);
 }
});

test("historical image transport restores original bytes and rejects changed provenance", async () => {
 const { omitHistoricalImage, restoreHistoricalImages } = await import("../../deploy/cloud-foundry/retained-images.mjs");
 const root=await mkdtemp(join(tmpdir(),"lzc-retained-image-"));
 try {
  const archive="c".repeat(64), pkg=join(root,"retained-inspection",archive),cache=join(root,"cache/lzc-firewall-images");
  await mkdir(join(pkg,"accelerator"),{recursive:true});
  await mkdir(join(pkg,"packages/contracts/dist"),{recursive:true});
  await mkdir(cache,{recursive:true});
  const image=Buffer.from("qualified historical image; deliberately different from current image"),sha=createHash("sha256").update(image).digest("hex"),file=join(pkg,"accelerator/firewall-image.qcow2");
  await writeFile(join(pkg,"package.json"),'{"type":"module"}');
  await writeFile(join(pkg,"packages/contracts/dist/index.js"),`export const platformFirewallImage=${JSON.stringify({url:"https://image.invalid/previous.qcow2",sha256:sha})};`);
  await writeFile(join(pkg,"platform-source.json"),JSON.stringify({firewallImageSha256:sha}));
  await writeFile(join(root,"retained-runners.json"),JSON.stringify([{...entry,archiveSha256:archive,firewallImageSha256:sha}]));
  await writeFile(file,image);await writeFile(join(cache,sha+".qcow2"),image);
  await assert.rejects(omitHistoricalImage(pkg,"d".repeat(64)),/checksum/);
  assert.deepEqual(await readFile(file),image);
  await omitHistoricalImage(pkg,sha);await assert.rejects(readFile(file),{code:"ENOENT"});
  const another="b".repeat(64), second=join(root,"retained-inspection",another);
  await cp(pkg,second,{recursive:true});
  await writeFile(join(root,"retained-runners.json"),JSON.stringify([archive,another].map(archiveSha256=>({...entry,archiveSha256,firewallImageSha256:sha}))));
  let calls=0;
  const {prepareFirewallImage}=await import("../../deploy/cloud-foundry/firewall-image.mjs");
  await restoreHistoricalImages(root,join(root,"cache"),(...args)=>{
    assert.equal(++calls,1);
    return prepareFirewallImage(...args);
  });
  assert.equal(calls,1);
  assert.deepEqual(await readFile(file),image);
  const secondFile=join(second,"accelerator/firewall-image.qcow2");
  assert.equal((await lstat(file)).ino,(await lstat(secondFile)).ino);
  await omitHistoricalImage(second,sha);
  assert.deepEqual(await readFile(file),image);
  await omitHistoricalImage(pkg,sha);
  await writeFile(join(pkg,"platform-source.json"),JSON.stringify({firewallImageSha256:"d".repeat(64)}));
  await assert.rejects(restoreHistoricalImages(root,join(root,"cache")),/retained source/);
  await writeFile(join(root,"retained-runners.json"),JSON.stringify([{archiveSha256:"../escape"}]));
  await assert.rejects(restoreHistoricalImages(root,join(root,"cache")),/package path/);
 } finally {await rm(root,{recursive:true,force:true});}
});

test("verified immutable mirrors can be archived and removed without changing shared executable permissions",async()=>{
 const root=await mkdtemp(join(tmpdir(),"lzc-immutable-archive-"));
 try{
  const pkg=join(root,'package'),donor=join(root,'donor');
  await mkdir(join(pkg,'providers'),{recursive:true});await mkdir(donor);
  await writeFile(join(pkg,'providers/provider'),'reviewed',{mode:0o500});
  await chmod(join(pkg,'providers'),0o500);
  assert.match(await compressRetainedRuntime(pkg,'xz'),/^[a-f0-9]{64}$/);
  await assert.rejects(readFile(join(pkg,'providers/provider')),{code:'ENOENT'});
 }finally{await rm(root,{recursive:true,force:true});}
});

test("large droplet transfer retries only transient reads with a fresh verified redirect and no bearer on the blob", async () => {
 const { downloadRetainedDroplet, retentionTransferPolicy } = await import('./retained-droplet.mjs');
 assert.equal(retentionTransferPolicy.totalMilliseconds, 1800000);
 assert.equal(retentionTransferPolicy.idleMilliseconds, 60000);
 assert.equal(retentionTransferPolicy.maxBytes, 8 * 1024**3);
 const dir=await mkdtemp(join(tmpdir(),'retention-transfer-'));
 try {
  const file=join(dir,'droplet.tgz'),bytes=Buffer.from('checksum-bound immutable code'),sha=createHash('sha256').update(bytes).digest('hex');
  const calls=[],events=[];
  let blobs=0;
  await downloadRetainedDroplet({dropletId:id,token:'bearer sensitive-test-token',archive:file,sha256:sha,verifyLocation:verifyDownloadLocation,report:event=>events.push(event),request:async(url,options)=>{
   calls.push({url:String(url),options});
   if(options.redirect==='manual')return new Response(null,{status:302,headers:{location:'https://blobstore.system.01.cf.eu01.stackit.cloud/object?private-signature=hidden'}});
   assert.equal(options.headers,undefined);
   if(++blobs===1)return new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1,2,3]));controller.error(Object.assign(new TypeError('signed URL and token must never be logged'),{cause:{code:'UND_ERR_SOCKET'}}));}}));
   return new Response(bytes);
  }});
  assert.deepEqual(await readFile(file),bytes);
  assert.equal(calls.length,4);
  assert.equal(calls.filter(x=>x.options.headers?.Authorization==='bearer sensitive-test-token').length,2);
  assert.equal(events.filter(x=>x.stage==='download_retry').length,1);
  assert.equal((await readdir(dir)).length,1);
  assert.doesNotMatch(JSON.stringify(events),/hidden|sensitive|signed|https:/);
 } finally {await rm(dir,{recursive:true,force:true});}
});
test("checksum, origin and size failures never retry or leave unverified droplets",async()=>{
 const { downloadRetainedDroplet, retentionFailureReason, retentionTransferPolicy }=await import('./retained-droplet.mjs');
 for(const failure of ['checksum','origin','size']){
  const dir=await mkdtemp(join(tmpdir(),'retention-reject-'));
  try {
   const file=join(dir,'droplet.tgz'),bytes=Buffer.from('immutable code');let calls=0;
   await assert.rejects(downloadRetainedDroplet({dropletId:id,token:'bearer hidden',archive:file,sha256:'f'.repeat(64),verifyLocation:verifyDownloadLocation,policy:{...retentionTransferPolicy,maxBytes:failure==='size'?1:retentionTransferPolicy.maxBytes},request:async()=>{
    calls++;return calls===1?new Response(null,{status:302,headers:{location:failure==='origin'?'https://attacker.test/download?hidden':'https://blobstore.system.01.cf.eu01.stackit.cloud/object?hidden'}}):new Response(bytes);
   }}),failure==='origin'?/origin/:failure==='size'?/budget/:/checksum/);
   assert.equal(calls,failure==='origin'?1:2);
   await assert.rejects(readFile(file),{code:'ENOENT'});
   assert.deepEqual(await readdir(dir),[]);
  } finally {await rm(dir,{recursive:true,force:true});}
 }
 assert.equal(retentionFailureReason(new Error('private data https://hidden.example?secret=hidden')),'verification_failed');
 assert.equal(retentionFailureReason(Object.assign(new Error('hidden'),{code:'ETIMEDOUT'})),'process_timeout');
});

test("a stalled body is cancelled and partial files are removed without publishing; existing droplets survive",async()=>{
 const { downloadRetainedDroplet, retentionTransferPolicy }=await import('./retained-droplet.mjs');
 const dir=await mkdtemp(join(tmpdir(),'retention-idle-'));
 try {
  const file=join(dir,'droplet.tgz'),bytes=Buffer.from('immutable code'),sha=createHash('sha256').update(bytes).digest('hex');
  let calls=0,cancelled=false;
  await assert.rejects(downloadRetainedDroplet({dropletId:id,token:'bearer hidden',archive:file,sha256:sha,verifyLocation:verifyDownloadLocation,policy:{...retentionTransferPolicy,idleMilliseconds:20,attempts:1},request:async()=>{
   if(++calls===1)return new Response(null,{status:302,headers:{location:'https://blobstore.system.01.cf.eu01.stackit.cloud/object'}});
   return new Response(new ReadableStream({cancel(){cancelled=true;}}));
  }}),error=>['AbortError','TimeoutError'].includes(error.name));
  assert.equal(cancelled,true);assert.deepEqual(await readdir(dir),[]);
  await writeFile(file,'existing');calls=0;
  await assert.rejects(downloadRetainedDroplet({dropletId:id,token:'bearer hidden',archive:file,sha256:sha,verifyLocation:verifyDownloadLocation,request:async()=>++calls===1?new Response(null,{status:302,headers:{location:'https://blobstore.system.01.cf.eu01.stackit.cloud/object'}}):new Response(bytes)}),{code:'EEXIST'});
  assert.equal(await readFile(file,'utf8'),'existing');assert.equal((await readdir(dir)).length,1);
 } finally {await rm(dir,{recursive:true,force:true});}
});

test("reuse an XZ delta only with an exact new donor and a valid archive digest", async () => {
 const dir=await mkdtemp(join(tmpdir(),"reuse-runner-"));
 try {
  const prior=join(dir,"inspection"),next=join(dir,"next"),key=entry.archiveSha256;
  const root=join(dir,"retained-inspection",key);
  for(const path of [prior,next,root]){
   await mkdir(path,{recursive:true});
   await chmod(path,0o700);
   await writeFile(join(path,"shared"),"verified",{mode:0o600});
  }
  await writeFile(join(root,"private-to-package"),"original");
  const sum=await compressRetainedRuntime(root,"xz",prior);
  const writeCatalogue=sha=>writeFile(join(dir,"retained-runners.json"),JSON.stringify([{...entry,inspectionArchiveFormat:"xz",inspectionArchiveSha256:sha}]));
  await writeCatalogue(sum);
  assert.equal((await restoreHistoricalArchives(dir,next)).get(key).sha256,sum);
  assert.equal(await readFile(join(root,"private-to-package"),"utf8"),"original");
  await rm(root,{recursive:true});
  await writeFile(join(next,"shared"),"modified");
  assert.equal((await restoreHistoricalArchives(dir,next)).size,0);
  assert.equal(await readFile(join(root,"shared"),"utf8"),"verified");
  await rm(root,{recursive:true});
  await writeCatalogue("e".repeat(64));
  await assert.rejects(restoreHistoricalArchives(dir,next));
 } finally {await rm(dir,{recursive:true,force:true});}
});

test("parallel extraction assigns aliases to one worker and rejects altered archives",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"lzc-workers-"));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const donor=join(dir,"inspection");
 await mkdir(donor,{mode:0o700});
 const packages=[];
 for(const letter of ["a","b","c","d"]){
  const archiveSha256=letter.repeat(64);
  const root=join(dir,"retained-inspection",archiveSha256);
  await mkdir(root,{recursive:true,mode:0o700});
  await writeFile(join(root,"marker"),letter);
  const inspectionArchiveSha256=await compressRetainedRuntime(root,"xz",donor);
  packages.push({...entry,archiveSha256,inspectionArchiveSha256,inspectionArchiveFormat:"xz"});
 }
 const alias={...packages[0],inspectionArchiveKey:packages[0].archiveSha256,archiveSha256:"f".repeat(64)};
 const write=()=>writeFile(join(dir,"retained-runners.json"),JSON.stringify([...packages,alias]));
 await write();
 const run=()=>runRetentionWorkers({job:"archives",root:dir,directory:dir},packages.length+1);
 const reused=await run();
 assert.equal(reused.size,4);
 for(const pkg of packages){
  const root=join(dir,"retained-inspection",pkg.archiveSha256);
  assert.equal(await readFile(join(root,"marker"),"utf8"),pkg.archiveSha256[0]);
  await rm(root,{recursive:true});
 }
 alias.engineVersion="1.12.5";
 await write();
 await assert.rejects(run(),/Conflicting shared runtime archive/);
 alias.engineVersion="1.12.6";
 await write();
 for(const pkg of packages)await rm(join(dir,"retained-inspection",pkg.archiveSha256),{recursive:true,force:true});
 await writeFile(join(dir,"retained-inspection",packages[1].archiveSha256+".tar.xz"),"changed");
 await assert.rejects(run());
});

test("a failed check rejects the batch only after sibling workers exit",async t=>{
 assert.equal(retentionWidth(0),0);
 assert.equal(retentionWidth(1),1);
 assert.ok(retentionWidth(32)<=3);
 const directory=await mkdtemp(join(tmpdir(),"lzc-worker-failure-"));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const api=join(directory,"apps/api/dist/plans");
 await mkdir(api,{recursive:true});
 await writeFile(join(directory,"package.json"),'{"type":"module"}');
 await writeFile(join(api,"local.js"),`
  import {writeFile} from "node:fs/promises";
  export class LocalPlanRunner {
   static async open(source){
    if(source==="broken")throw Error("bad fingerprint");
    await new Promise(resolve=>setTimeout(resolve,150));
    await writeFile(source,"done");
   }
  }`);
 const marker=join(directory,"finished");
 const items=[{item:entry,source:"broken"},{item:{...entry,dropletId:id},source:marker}];
 await assert.rejects(runRetentionWorkers({job:"inspect",directory,scratch:directory,items},items.length),/bad fingerprint/);
 if(retentionWidth(2)>1)assert.equal(await readFile(marker,"utf8"),"done");
});
