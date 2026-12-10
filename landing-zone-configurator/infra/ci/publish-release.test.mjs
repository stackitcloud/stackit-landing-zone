import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicationTarget} from './publish-release.mjs';
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const source='a'.repeat(40), publisher='b'.repeat(40);
test('current revision can create its tag',()=>assert.deepEqual(publicationTarget(source,source),['--target',source]));
test('historical exact tag does not submit target_commitish',()=>assert.deepEqual(publicationTarget(source,publisher,source),['--verify-tag']));
test('historical publication refuses missing or different tags',()=>{
  for(const tag of [undefined,publisher]) assert.throws(()=>publicationTarget(source,publisher,tag));
});
test('malformed revisions cannot publish',()=>assert.throws(()=>publicationTarget('main',publisher,source)));
test('real publication verifies an annotated tag and never creates a release on mismatch',()=>{
  const root=mkdtempSync(join(tmpdir(),'lzc-publish-tag-'));
  try{
    mkdirSync(join(root,'bin'));
    writeFileSync(join(root,'bin','gh'),`#!${process.execPath}\nconst fs=require('node:fs'),args=process.argv.slice(2);if(args[0]==='api'){console.log(JSON.stringify({object:args[1].includes('/git/ref/')?{type:'tag',sha:'c'.repeat(40)}:{type:'commit',sha:process.env.TAGGED_REVISION}}));}else{fs.writeFileSync(process.env.CALL_LOG,JSON.stringify(args));}\n`,{mode:0o700});
    const env={...process.env,PATH:join(root,'bin')+':'+process.env.PATH,GITHUB_REPOSITORY:'stackitcloud/stackit-landing-zone',GITHUB_SHA:publisher,REVISION:source,LZC_RELEASE_TAG:'v2.6.0',LZC_RELEASE_NOTES:'notes.md',CALL_LOG:join(root,'call.json')};
    const run=tag=>spawnSync(process.execPath,[new URL('./publish-release.mjs',import.meta.url).pathname,'bundle.tar.gz'],{env:{...env,TAGGED_REVISION:tag},encoding:'utf8'});
    const rejected=run(publisher);assert.notEqual(rejected.status,0);assert.equal(existsSync(env.CALL_LOG),false);
    const accepted=run(source);assert.equal(accepted.status,0,accepted.stderr);
    assert.deepEqual(JSON.parse(readFileSync(env.CALL_LOG)),['release','create','v2.6.0','bundle.tar.gz','--verify-tag','--title','v2.6.0','--notes-file','notes.md']);
  }finally{rmSync(root,{recursive:true,force:true});}
});
