import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stageNativeSuccessors,successorRecords,uniqueSuccessorRecords} from './stage-native-successors.mjs';
const old='11111111-1111-4111-a111-111111111111',next='22222222-2222-4222-a222-222222222222',space='33333333-3333-4333-a333-333333333333';
const name='lzc-plan-template-'+'a'.repeat(64);
const entry={archiveSha256:'b'.repeat(64),templateId:old,dropletId:old,platformInspectionId:next,engineVersion:'1.12.5',maintenance:{templateName:name,platformRevision:'a'.repeat(40),applicationRevisions:['c'.repeat(40)],providerLockSha256:'d'.repeat(64),recipeSha256:'e'.repeat(64),predecessors:[{templateId:old,dropletId:old,platformInspectionId:old}]}};
test('qualified immutable successor is reused; original approval is never aliased',async()=>{
 const root=await mkdtemp(join(tmpdir(),'lzc-successor-'));
 try{
  await writeFile(join(root,'retained-runners.json'),JSON.stringify([entry]));const calls=[];
  const command=args=>{calls.push(args);assert.equal(args[0],'curl');if(args[1].includes('?'))return {pagination:{total_results:1},resources:[{guid:next,name,relationships:{space:{data:{guid:space}}}}]};if(args[1].endsWith('/droplets/current'))return {guid:next,state:'STAGED'};return {metadata:{annotations:{'lzc-qualified-runtime':`${next}:${next}:${'a'.repeat(64)}`}}};};
  assert.equal(await stageNativeSuccessors({directory:root,privateDirectory:root,spaceId:space,runId:'123',command}),1);
  const [record]=JSON.parse(await readFile(join(root,'native-successors.json'),'utf8'));
  assert.equal(record.predecessor,old);assert.equal(record.successor,next);assert.equal(record.engineVersion,'1.12.5');assert.equal(record.originalInspectionId,old);assert.equal(record.correctedInspectionId,next);
  assert.equal(calls.length,3);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('changed qualification receipt fails before publishing a registry',async()=>{
 const root=await mkdtemp(join(tmpdir(),'lzc-successor-'));
 try{await writeFile(join(root,'retained-runners.json'),JSON.stringify([entry]));
  await assert.rejects(stageNativeSuccessors({directory:root,privateDirectory:root,spaceId:space,runId:'123',command:args=>args[1].includes('?')?{pagination:{total_results:1},resources:[{guid:next,name,relationships:{space:{data:{guid:space}}}}]}:args[1].endsWith('/droplets/current')?{guid:old,state:'STAGED'}:{metadata:{annotations:{'lzc-qualified-runtime':`${next}:${next}:${'a'.repeat(64)}`}}}}),/receipt changed/);
  await assert.rejects(readFile(join(root,'native-successors.json')),{code:'ENOENT'});
 }finally{await rm(root,{recursive:true,force:true});}
});
test('conflicting predecessor mappings fail closed; duplicate identical proofs coalesce',()=>{
 const records=successorRecords(entry,next);assert.equal(uniqueSuccessorRecords([...records,...records]).length,1);
 assert.throws(()=>uniqueSuccessorRecords([...records,{...records[0],successor:space}]),/Conflicting/);
 assert.deepEqual(successorRecords(entry,old),[]);
});
