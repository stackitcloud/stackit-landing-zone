import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Standalone, provider-free native engine acceptance. Cloud broker/retirement
// acceptance is separate; this deliberately never accepts credentials or state.
export function qualifyEngines(oldBinary, currentBinary) {
 const binaries=[resolve(oldBinary),resolve(currentBinary)];
 const versions=binaries.map(binary=>JSON.parse(execFileSync(binary,['version','-json'],{encoding:'utf8'})).terraform_version);
 if(versions[0]!=='1.12.5'||versions[1]!=='1.12.6')throw Error('Expected historical 1.12.5 and current qualified 1.12.6');
 const root=mkdtempSync(join(tmpdir(),'lzc-engine-qualification-'));
 const receipts=[];
 const env={PATH:'/usr/bin:/bin',HOME:root,TF_IN_AUTOMATION:'1',TF_INPUT:'0',CHECKPOINT_DISABLE:'1',TF_VAR_runtime_secret:randomBytes(32).toString('hex')};
 try {
  for(const [index,binary] of binaries.entries()) {
   const directory=join(root,String(index));mkdirSync(directory);
   writeFileSync(join(directory,'main.tf'),`terraform {
 required_version = ">= 1.11"
}
variable "runtime_secret" {
 type = string
 sensitive = true
 ephemeral = true
}
resource "terraform_data" "acceptance" {
 input = "runtime-binding"
}
`,{mode:0o600});
   const run=(args)=>execFileSync(binary,args,{cwd:directory,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:60000});
   run(['init','-backend=false','-input=false']);
   run(['plan','-input=false','-out=initial.plan']);
   const plan=JSON.parse(run(['show','-json','initial.plan']));
   if(plan.terraform_version!==versions[index]||plan.variables?.runtime_secret)throw Error('Native plan engine or ephemeral-secret mismatch');
   let otherRejected=false;
   try {execFileSync(binaries[1-index],['show','-json','initial.plan'],{cwd:directory,env,stdio:'pipe',timeout:60000});}catch {otherRejected=true;}
   if(!otherRejected)throw Error('A different engine unexpectedly accepted the saved plan');
   run(['apply','-input=false','initial.plan']);
   const state=JSON.parse(run(['state','pull']));
   if(state.terraform_version!==versions[index]||state.resources?.length!==1)throw Error('Native apply state mismatch');
   run(['plan','-input=false','-out=unchanged.plan']);
   const unchanged=JSON.parse(run(['show','-json','unchanged.plan']));
   if(unchanged.resource_changes.some(resource=>resource.change.actions.join(',')!=='no-op'))throw Error('Fresh plan contains unexpected drift');
   run(['plan','-destroy','-input=false','-out=destroy.plan']);
   run(['apply','-input=false','destroy.plan']);
   if(JSON.parse(run(['state','pull'])).resources?.length)throw Error('Native destroy left resources');
   receipts.push({engine:versions[index],binarySha256:createHash('sha256').update(readFileSync(binary)).digest('hex'),plan:true,apply:true,noChangePlan:true,destroy:true,otherEngineRejectedSavedPlan:true});
  }
  return {schemaVersion:1,scope:'native-provider-free-engine-binding',verified:true,engines:receipts};
 } finally {rmSync(root,{recursive:true,force:true});}
}
if(process.argv[1]===new URL(import.meta.url).pathname) {
 if(process.argv.length!==4)throw Error('Provide verified historical and current binaries');
 console.log(JSON.stringify(qualifyEngines(process.argv[2],process.argv[3])));
}
