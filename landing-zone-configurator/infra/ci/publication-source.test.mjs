import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {verifyPublicationSource} from './publication-source.mjs';
import {productionRelease,verifyProductionPublisher} from './production-release.mjs';
const source='a'.repeat(40), publisher='b'.repeat(40), repo='stackitcloud/stackit-landing-zone';
const comparison={status:'ahead',behind_by:0,base_commit:{sha:source},merge_base_commit:{sha:source},total_commits:1,commits:[{sha:publisher}],files:[{filename:'.github/workflows/configurator-production.yml'}]};
test('only controlled pipeline maintenance can separate tested bytes from publication',()=>{
 assert.equal(verifyPublicationSource(source,source,undefined,false),source);
 assert.equal(verifyPublicationSource(source,publisher,comparison,true),source);
 assert.throws(()=>verifyPublicationSource(source,publisher,comparison,false));
 for(const change of [{status:'diverged'},{behind_by:1},{base_commit:{sha:publisher}},{merge_base_commit:{sha:publisher}},{total_commits:2},{commits:[{sha:source}]},{files:[]},{total_commits:101}])assert.throws(()=>verifyPublicationSource(source,publisher,{...comparison,...change},true));
 for(const filename of ['src/main.tf','landing-zone-configurator/app/apps/api/src/main.ts','landing-zone-configurator/deploy/cloud-foundry/manifest.yml','.github/workflows/configurator-platform.yml']){
  assert.throws(()=>verifyPublicationSource(source,publisher,{...comparison,files:[{filename}]},true));
  assert.throws(()=>verifyPublicationSource(source,publisher,{...comparison,files:[{filename:comparison.files[0].filename,previous_filename:filename}]},true));
 }
});
test('publisher provenance is distinct from the original build and cannot be forged or replayed unfinished',()=>{
 const metadata={schemaVersion:1,repository:repo,tag:'v2.6.0',revision:source,runId:'123',mode:'skip',publisherRevision:publisher,publisherRunId:'456'};
 const release={tag_name:'v2.6.0',draft:false,prerelease:false,published_at:new Date().toISOString()};
 assert.equal(productionRelease(metadata,release,source),metadata);
 for(const bad of [{publisherRevision:'bad'},{publisherRunId:'0'},{publisherRevision:undefined},{publisherRunId:undefined}])assert.throws(()=>productionRelease({...metadata,...bad},release,source));
 const run={id:456,head_sha:publisher,path:'.github/workflows/configurator-production.yml',head_branch:'main',head_repository:{full_name:repo},event:'workflow_dispatch',run_attempt:1,status:'completed',conclusion:'success'};
 const jobs=[{name:'scan',conclusion:'success'},{name:'publish',conclusion:'success'}];
 assert.equal(verifyProductionPublisher(run,jobs,metadata),metadata);
 for(const change of [{id:457},{head_sha:source},{path:'.github/workflows/other.yml'},{head_branch:'feature'},{head_repository:{full_name:'other/repo'}},{event:'push'},{run_attempt:2},{conclusion:'failure'},{status:'in_progress',conclusion:null}])assert.throws(()=>verifyProductionPublisher({...run,...change},jobs,metadata));
 assert.equal(verifyProductionPublisher({...run,status:'in_progress',conclusion:null},jobs,metadata,{runId:'456',revision:publisher}),metadata);
 assert.throws(()=>verifyProductionPublisher({...run,status:'in_progress',conclusion:null},jobs,metadata,{runId:'789',revision:publisher}));
 assert.throws(()=>verifyProductionPublisher(run,[jobs[1]],metadata));
});
test('new publication metadata preserves tested revision and separately binds its publisher',()=>{
 const root=mkdtempSync(join(tmpdir(),'lzc-publisher-'));
 try{
  mkdirSync(join(root,'.local'));for(const name of ['release.tar.gz','runner.tar.gz'])writeFileSync(join(root,'.local',name),'fixture');
  // Use the real release-manifest generator, then run the actual metadata entry point.
  const module=new URL('./release-artifact.mjs',import.meta.url).href;
  const setup=spawnSync(process.execPath,['--input-type=module','-e',`import {createReleaseManifest} from ${JSON.stringify(module)};createReleaseManifest('.local',{revision:${JSON.stringify(source)},runId:'123',mode:'skip'});`],{cwd:root,encoding:'utf8'});assert.equal(setup.status,0,setup.stderr);
  const result=spawnSync(process.execPath,[new URL('./production-release.mjs',import.meta.url).pathname,'metadata'],{cwd:root,encoding:'utf8',env:{...process.env,GITHUB_REPOSITORY:repo,GITHUB_SHA:publisher,GITHUB_RUN_ID:'456',LZC_RELEASE_TAG:'v2.6.0',LZC_RELEASE_REVISION:source,LZC_RELEASE_RUN_ID:'123',LZC_RELEASE_MODE:'skip'}});
  assert.equal(result.status,0,result.stderr);const value=JSON.parse(readFileSync(join(root,'.local/production-release.json')));assert.equal(value.revision,source);assert.equal(value.publisherRevision,publisher);assert.equal(value.publisherRunId,'456');
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('deployment verifies the publisher signature and the exact authenticated metadata before retained scope checks',()=>{
 const workflow=readFileSync(new URL('../../../.github/workflows/configurator-production.yml',import.meta.url),'utf8');
 assert.match(workflow,/run: node infra\/ci\/publication-source\.mjs/);
 assert.match(workflow,/--source-digest "\$LZC_PUBLISHER_REVISION" --signer-digest "\$LZC_PUBLISHER_REVISION"/);
 assert.ok(workflow.indexOf('"$LZC_PRODUCTION_METADATA_SHA256  .local/production-release.json"')<workflow.indexOf('run: node infra/ci/retained-security-admission.mjs'));
});
test('the real source resolver binds attestations to the publisher while retaining the original build and tag',()=>{
 const root=mkdtempSync(join(tmpdir(),'lzc-source-binding-'));
 try{
  mkdirSync(join(root,'.local'));const metadata={schemaVersion:1,repository:repo,tag:'v2.6.0',revision:source,runId:'123',mode:'skip',publisherRevision:publisher,publisherRunId:'456'};
  const bytes=JSON.stringify(metadata);writeFileSync(join(root,'.local/production-release.json'),bytes);
  const replies={
   [`repos/${repo}/releases/tags/v2.6.0`]:{tag_name:'v2.6.0',draft:false,prerelease:false,published_at:new Date().toISOString()},
   [`repos/${repo}/git/ref/tags/v2.6.0`]:{object:{type:'commit',sha:source}},
   [`repos/${repo}/actions/runs/123`]:{id:123,head_sha:source,path:'.github/workflows/configurator-release.yml',head_branch:'main',head_repository:{full_name:repo},event:'workflow_dispatch',run_attempt:1,conclusion:'success'},
   [`repos/${repo}/actions/runs/123/jobs?per_page=100`]:{jobs:[{name:'build-skip',conclusion:'success'}]},
   [`repos/${repo}/actions/runs/456`]:{id:456,head_sha:publisher,path:'.github/workflows/configurator-production.yml',head_branch:'main',head_repository:{full_name:repo},event:'workflow_dispatch',run_attempt:1,status:'in_progress',conclusion:null},
   [`repos/${repo}/actions/runs/456/jobs?per_page=100`]:{jobs:[{name:'scan',conclusion:'success'},{name:'publish',conclusion:'success'}]},
  };
  writeFileSync(join(root,'replies.json'),JSON.stringify(replies));
  writeFileSync(join(root,'gh'),`#!/usr/bin/env node\nconst fs=require('node:fs');const a=process.argv.slice(2);fs.appendFileSync('calls.jsonl',JSON.stringify(a)+'\\n');if(a[0]==='attestation')process.exit(0);const r=JSON.parse(fs.readFileSync('replies.json'))[a[1]];if(!r)process.exit(1);console.log(JSON.stringify(r));\n`,{mode:0o700});
  const env={...process.env,PATH:`${root}:${process.env.PATH}`,GITHUB_REPOSITORY:repo,GITHUB_RUN_ID:'456',GITHUB_SHA:publisher,GITHUB_OUTPUT:join(root,'output'),LZC_RELEASE_TAG:'v2.6.0'};
  const run=()=>spawnSync(process.execPath,[new URL('./production-release.mjs',import.meta.url).pathname,'source'],{cwd:root,env,encoding:'utf8'});
  const success=run();assert.equal(success.status,0,success.stderr);
  const output=readFileSync(join(root,'output'),'utf8');assert.match(output,new RegExp(`revision=${source}\\n`));assert.match(output,new RegExp(`publisher_revision=${publisher}\\n`));assert.ok(output.includes(`metadata_sha256=${createHash('sha256').update(bytes).digest('hex')}`));
  const signature=readFileSync(join(root,'calls.jsonl'),'utf8').trim().split('\n').map(JSON.parse).find(a=>a[0]==='attestation');assert.equal(signature[signature.indexOf('--source-digest')+1],publisher);assert.equal(signature[signature.indexOf('--signer-digest')+1],publisher);
  replies[`repos/${repo}/actions/runs/456`].head_sha=source;writeFileSync(join(root,'replies.json'),JSON.stringify(replies));assert.notEqual(run().status,0);
 }finally{rmSync(root,{recursive:true,force:true});}
});
