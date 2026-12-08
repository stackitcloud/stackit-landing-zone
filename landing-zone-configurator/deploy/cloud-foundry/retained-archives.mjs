import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const script = new URL('../../app/apps/api/assets/retained-runtime.py', import.meta.url).pathname;
const digest = /^[a-f0-9]{64}$/;
async function hash(path) { const h=createHash('sha256');for await(const block of createReadStream(path))h.update(block);return h.digest('hex'); }
export async function compressRetainedRuntime(root) {
 const archive=root+'.tar.gz';
 execFileSync('python3',[script,'pack',root,archive],{stdio:'pipe',timeout:180000});
 const sha=await hash(archive);await rm(root,{recursive:true});return sha;
}
export async function restoreHistoricalArchives(directory) {
 const catalogue=JSON.parse(await readFile(join(directory,'retained-runners.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '[]';}));
 const seen=new Map();
 for(const entry of catalogue){
  if(!entry.inspectionArchiveSha256)continue;
  if(!digest.test(entry.archiveSha256)||!digest.test(entry.inspectionArchiveSha256))throw Error('Invalid runtime archive descriptor');
  const key=entry.inspectionArchiveKey??entry.archiveSha256;
  if(!digest.test(key))throw Error('Invalid runtime archive storage key');
  const descriptor=JSON.stringify([entry.inspectionArchiveSha256,entry.platformInspectionId,entry.applicationInspectionId,entry.engineVersion,entry.firewallImageSha256]);
  if(seen.has(key)){if(seen.get(key)!==descriptor)throw Error('Conflicting shared runtime archive');continue;}
  seen.set(key,descriptor);
  const root=join(directory,'retained-inspection',key),archive=root+'.tar.gz';
  const existing=await lstat(root).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
  if(existing){if(!existing.isDirectory()||existing.isSymbolicLink())throw Error('Unsafe existing runtime directory');continue;}
  const info=await lstat(archive);if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024**3)throw Error('Invalid runtime archive');
  const temp=await mkdtemp(join(dirname(root),'.restore-'));
  try {const output=join(temp,'package');execFileSync('python3',[script,'unpack',archive,entry.inspectionArchiveSha256,output],{stdio:'pipe',timeout:180000});await rename(output,root);}finally{await rm(temp,{recursive:true,force:true});}
 }
}
