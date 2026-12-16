import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const script = new URL('../../app/apps/api/assets/retained-runtime.py', import.meta.url).pathname;
const digest = /^[a-f0-9]{64}$/;
export async function retainedArchiveHash(path) { const h=createHash('sha256');for await(const block of createReadStream(path))h.update(block);return h.digest('hex'); }
// A verified runtime can deliberately contain owner-read-only mirror directories.
// Make only directories in our disposable copy removable; never follow links or
// chmod shared executable files linked to the authenticated donor.
export async function removePrivateRuntime(root) {
 const info=await lstat(root).catch(e=>{if(e.code!=="ENOENT")throw e;return null;});
 if(!info)return;
 if(info.isDirectory()&&!info.isSymbolicLink()){
  await chmod(root,0o700);
  for(const name of await readdir(root)){
   const path=join(root,name),child=await lstat(path);
   if(child.isDirectory()&&!child.isSymbolicLink())await removePrivateRuntime(path);
  }
 }
 await rm(root,{recursive:true,force:true});
}
export async function compressRetainedRuntime(root, encoding="gzip", donor) {
 if(!["gzip","xz"].includes(encoding))throw Error("Unsupported runtime archive encoding");
 const archive=root+(encoding==="xz"?".tar.xz":".tar.gz");
 execFileSync('python3',[script,'pack',root,archive,encoding,...(donor?[donor]:[])],{stdio:'pipe',timeout:300000});
 const sha=await retainedArchiveHash(archive);await removePrivateRuntime(root);return sha;
}
export async function restoreHistoricalArchives(directory, nextDonor, { index=0, width=1 }={}) {
 if (!Number.isInteger(width) || width<1 || width>3 || !Number.isInteger(index) || index<0 || index>=width)
   throw Error('Invalid runtime archive partition');
 const reusable = new Map();
 const catalogue=JSON.parse(await readFile(join(directory,'retained-runners.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '[]';}));
 const seen=new Map();
 for(const entry of catalogue){
  if(!entry.inspectionArchiveSha256)continue;
  if(!digest.test(entry.archiveSha256)||!digest.test(entry.inspectionArchiveSha256))throw Error('Invalid runtime archive descriptor');
  const key=entry.inspectionArchiveKey??entry.archiveSha256;
  if(!digest.test(key))throw Error('Invalid runtime archive storage key');
  const descriptor=JSON.stringify([entry.inspectionArchiveSha256,entry.platformInspectionId,entry.applicationInspectionId,entry.engineVersion,entry.firewallImageSha256,entry.inspectionArchiveFormat]);
  if(seen.has(key)){if(seen.get(key)!==descriptor)throw Error('Conflicting shared runtime archive');continue;}
  seen.set(key,descriptor);
  const encoding=entry.inspectionArchiveFormat??'gzip';if(!['gzip','xz'].includes(encoding))throw Error('Unsupported runtime archive encoding');
  // Every worker validates all aliases. Only one writes a given destination.
  if ((seen.size-1)%width !== index) continue;
  const root=join(directory,'retained-inspection',key),archive=root+(encoding==='xz'?'.tar.xz':'.tar.gz');
  const existing=await lstat(root).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
  if(existing){if(!existing.isDirectory()||existing.isSymbolicLink())throw Error('Unsafe existing runtime directory');continue;}
  const info=await lstat(archive);if(!info.isFile()||info.isSymbolicLink()||info.size>4*1024**3)throw Error('Invalid runtime archive');
  const temp=await mkdtemp(join(dirname(root),'.restore-'));
  try {
   const output=join(temp,'package');
   const unpack=donor=>execFileSync('python3',[script,'unpack',archive,entry.inspectionArchiveSha256,output,donor],{stdio:'pipe',timeout:180000});
   // A delta can travel unchanged only if every referenced file is present
   // in the new donor with the exact digest, size and safe permissions.
   if(nextDonor && encoding==='xz'){
    try {
     unpack(nextDonor);
     reusable.set(key,{archive,sha256:entry.inspectionArchiveSha256});
    }catch(error){
     // The extractor checks the entire manifest before creating the destination.
     if(error.status!==1 || !error.stderr?.toString().trimEnd().endsWith("ValueError: Shared runtime donor mismatch"))throw error;
     unpack(join(directory,'inspection'));
    }
   }else unpack(join(directory,'inspection'));
   await rename(output,root);
  }finally{await rm(temp,{recursive:true,force:true});}
 }
 return reusable;
}
