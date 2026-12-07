import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { retainRuntime, validateEntry, verifyDownloadLocation } from "./retain-runtime.mjs";
const id="11111111-1111-4111-a111-111111111111", other="22222222-2222-4222-a222-222222222222";
const entry={archiveSha256:"a".repeat(64),templateId:id,dropletId:other,platformInspectionId:id,engineVersion:"1.12.6"};
test("retained catalogue forbids tenant-controlled paths and unknown engines",()=>{
 assert.deepEqual(validateEntry(entry),entry);
 for(const value of [{...entry,path:"/tmp/job"},{...entry,archiveSha256:"../x"},{...entry,engineVersion:"latest"},{...entry,applicationInspectionId:"wrong"}])assert.throws(()=>validateEntry(value));
});
test("download never follows off-platform, plaintext or credential-bearing redirects",()=>{
 assert.equal(verifyDownloadLocation("https://blobstore.system.01.cf.eu01.stackit.cloud/object?signature=x").protocol,"https:");
 assert.equal(verifyDownloadLocation("https://object.storage.eu01.onstackit.cloud/cf-droplet?signature=x").protocol,"https:");
 for(const value of ["http://blobstore.system.01.cf.eu01.stackit.cloud/x","https://cf.eu01.stackit.cloud.attacker.test/x","https://user:password@blobstore.system.01.cf.eu01.stackit.cloud/x","https://blobstore.system.01.cf.eu01.stackit.cloud:444/x"])assert.throws(()=>verifyDownloadLocation(value));
});
test("previous deployed inspection package survives staging with exact runtime identity",async()=>{
 const root=await mkdtemp(join(tmpdir(),"lzc-retention-test-"));
 try{
  const tree=join(root,"tree"),directory=join(root,"release");
  await mkdir(join(tree,"app/inspection"),{recursive:true});
  await writeFile(join(tree,"app/inspection/platform-source.json"),"{}");
  await writeFile(join(tree,"app/inspection/immutable-marker"),"original runtime");
  await mkdir(join(directory,"apps/api/dist/plans"),{recursive:true});
  await writeFile(join(directory,"package.json"),'{"type":"module"}');
  await writeFile(join(directory,"apps/api/dist/plans/local.js"),`export async function fingerprint(){return ${JSON.stringify(id)}};export class LocalPlanRunner{static async open(root,jobs,broker,expected){if(expected.inspectionId!==${JSON.stringify(id)})throw Error('wrong inspection')}}`);
  const archive=join(root,"fixture.tgz");execFileSync("tar",["-czf",archive,"-C",tree,"."]);
  const bytes=await readFile(archive),checksum=createHash("sha256").update(bytes).digest("hex");
  const calls=[];
  const cf=(args,raw)=>{
   if(raw)return "bearer private-token";
   if(args[1].includes("?names="))return {pagination:{total_results:1},resources:[{guid:id,name:"landing-zone-configurator",relationships:{space:{data:{guid:id}}}}]};
   if(args[1].endsWith("environment_variables"))return {var:{LZC_EXECUTION_ENABLED:"true",LZC_RUNNER_TEMPLATE_ID:id,LZC_RUNNER_DROPLET_ID:other,LZC_RUNNER_SPACE_ID:other,PRIVATE_SECRET:"never copied"}};
   return {guid:other,state:"STAGED",checksum:{type:"sha256",value:checksum}};
  };
  await retainRuntime({directory,privateDirectory:root,spaceId:id,runnerSpaceId:other,cf,request:async(url,options)=>{
   calls.push({url:String(url),options});return calls.length===1?new Response(null,{status:302,headers:{location:"https://blobstore.system.01.cf.eu01.stackit.cloud/test"}}):new Response(bytes);
  }});
  const catalogue=JSON.parse(await readFile(join(directory,"retained-runners.json"),"utf8"));
  assert.equal(catalogue[0].dropletId,other);assert.equal(catalogue[0].platformInspectionId,id);
  assert.equal(await readFile(join(directory,"retained-inspection",checksum,"immutable-marker"),"utf8"),"original runtime");
  assert.equal(calls[0].options.headers.Authorization,"bearer private-token");
  assert.equal(calls[1].options.headers,undefined);
  assert.doesNotMatch(JSON.stringify(catalogue),/private-token|never copied/);
 }finally{await rm(root,{recursive:true,force:true});}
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
