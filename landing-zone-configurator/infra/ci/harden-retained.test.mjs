import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {hardenRetainedRuntime,needsNativeMaintenance} from './harden-retained.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
async function file(root,name,value){await mkdir(dirname(join(root,name)),{recursive:true});await writeFile(join(root,name),typeof value==='object'?JSON.stringify(value):value);}
test('maintenance preserves original sources and Worker while replacing runtimes and removing unsafe old transport',async()=>{
 const scratch=await mkdtemp(join(tmpdir(),'lzc-hardening-'));
 try{
  const current=join(scratch,'current'),original=join(scratch,'original'),corrected=join(scratch,'corrected');
  for(const [root,version] of [[current,'4.6.7'],[original,'4.6.5']]){
   await file(root,'node_modules/zod/package.json',{name:'zod',version});
   await file(root,'runtime/bin/node',version);
   await file(root,'tools/python3','python-wrapper');
   await file(root,'tools/native-runtime.mjs','reviewed-helper');
   await file(root,'tools/verify-native-runtime.mjs','reviewed-verifier');
   await file(root,'providers/registry.opentofu.org/hashicorp/time/0.14.2/linux_amd64/terraform-provider-time','patched-provider');
   await file(root,'package-lock.json',{packages:{'node_modules/zod':{version,resolved:'https://registry.npmjs.org/zod'},'packages/contracts':{dependencies:{zod:version}}}});
   await file(root,'packages/contracts/package.json',{dependencies:{zod:version}});
   await file(root,'apps/worker/dist/runner.js','original-worker-'+version);
   await file(root,'accelerator/.terraform.lock.hcl','original-lock-'+version);
  }
  await file(current,'tools/tofu-1.12.6','patched-engine');
  const provider={address:'registry.opentofu.org/hashicorp/time',version:'0.14.2',files:[{name:'terraform-provider-time',sha256:sha('patched-provider')}]};
  await file(current,'tools/native-runtime.json',{schemaVersion:1,recipeSha256:'a'.repeat(64),engine:{version:'1.12.6',sha256:sha('patched-engine')},providers:[provider]});
  await file(current,'tools/native-builds.json',{schemaVersion:1,recipeSha256:'a'.repeat(64),builds:[{name:'tofu',version:'1.12.6',binarySha256:sha('patched-engine')}]});
  await file(original,'dev-provider-transport.json',{restore:'unsafe-original-providers'});
  assert.equal(await needsNativeMaintenance(current,original,'1.12.6'),true);
  await hardenRetainedRuntime(current,original,corrected,'1.12.6');
  for(const path of ['apps/worker/dist/runner.js','accelerator/.terraform.lock.hcl'])assert.deepEqual(await readFile(join(corrected,path)),await readFile(join(original,path)));
  assert.equal(await readFile(join(corrected,'runtime/bin/node'),'utf8'),'4.6.7');
  assert.equal(JSON.parse(await readFile(join(corrected,'package-lock.json'),'utf8')).packages['node_modules/zod'].version,'4.6.7');
  await assert.rejects(readFile(join(corrected,'dev-provider-transport.json')),{code:'ENOENT'});
  assert.equal(await needsNativeMaintenance(current,corrected,'1.12.6'),false);
  await file(corrected,'runtime/bin/node','tampered');
  assert.equal(await needsNativeMaintenance(current,corrected,'1.12.6'),true);
 } finally {await rm(scratch,{recursive:true,force:true});}
});
