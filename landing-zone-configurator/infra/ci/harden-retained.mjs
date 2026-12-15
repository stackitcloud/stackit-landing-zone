// Preserve native sources and Worker behavior; replace reviewed runtime dependencies.
import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { chmod, cp, lstat, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
async function hash(path) { const result=createHash("sha256");for await(const chunk of createReadStream(path))result.update(chunk);return result.digest("hex"); }
async function regular(path) {const info=await lstat(path);if(!info.isFile()||info.isSymbolicLink())throw Error("Invalid retained runtime file");return info;}
async function treeHash(root) {
  const result=createHash("sha256");
  async function add(relative){const path=join(root,relative);const info=await lstat(path);if(info.isSymbolicLink())throw Error("Linked native runtime dependency");result.update(relative+"\0");if(info.isDirectory()){for(const name of (await readdir(path)).sort())await add(join(relative,name));}else if(info.isFile()){for await(const chunk of createReadStream(path))result.update(chunk);}else throw Error("Invalid native runtime dependency");}
  await add("");return result.digest("hex");
}
// This exact shell revision rejected federated maintenance before tofu init.
// Retain the original Worker, plan contract and IaC. Never transplant an
// arbitrary future entry point into a historical runner.
async function needsApplicationShell(current, original) {
  const script = "run-plan.sh";
  const worker = "apps/worker/dist/runner.js";
  const path = join(original,script);
  if (!await lstat(path).then(info=>info.isFile(),error=>{if(error.code==="ENOENT")return false;throw error;})) return false;
  if (await hash(path)!=="bb947082d8f08eb2d984d58931e7821c3dc3734b63f17b462920ea6e6ae8d860") return false;
  await regular(join(current,script));
  if (await hash(join(current,script))!=="8d08bf02ed0abcb904751553790b31b3bd4e9d8c72a90b0693dfba4258ef3787") return false;
  await regular(join(current,worker));
  await regular(join(original,worker));
  return await hash(join(current,worker))===await hash(join(original,worker));
}

export async function needsNativeMaintenance(current, original, engineVersion) {
  if(await needsApplicationShell(current,original))return true;
  const target=JSON.parse(await readFile(join(current,"tools/native-runtime.json"),"utf8"));
  const bytes=await readFile(join(original,"tools/native-runtime.json"),"utf8").catch(error=>{if(error.code!=="ENOENT")throw error;return null;});
  if(bytes===null)return true;
  const existing=JSON.parse(bytes);
  if(existing.schemaVersion!==1||existing.recipeSha256!==target.recipeSha256||existing.engine?.version!==engineVersion||!Array.isArray(existing.providers)||!existing.providers.length)return true;
  const builds=JSON.parse(await readFile(join(current,"tools/native-builds.json"),"utf8"));
  const engine=builds.builds.find(p=>p.name==="tofu"&&p.version===engineVersion);
  if(!engine||![undefined,"tofu-native"].includes(existing.engine.file)||await hash(join(original,"tools",existing.engine.file??"tofu"))!==engine.binarySha256)return true;
  if(await hash(join(original,"tools/native-runtime.mjs"))!==await hash(join(current,"tools/native-runtime.mjs")))return true;
  for(const path of ["runtime","node_modules/zod","providers"])if(await treeHash(join(original,path))!==await treeHash(join(current,path)))return true;
  for(const provider of existing.providers??[]){
    const expected=target.providers.find(p=>p.address===provider.address&&p.version===provider.version);
    if(!expected||JSON.stringify(expected.files)!==JSON.stringify(provider.files))return true;
    const directory=join(original,"providers",provider.address,provider.version,"linux_amd64");
    if(JSON.stringify((await readdir(directory)).sort())!==JSON.stringify(expected.files.map(f=>f.name).sort()))return true;
    for(const file of expected.files)if(await hash(join(directory,file.name))!==file.sha256)return true;
  }
  return false;
}
async function writable(directory) {
  const info=await lstat(directory);if(info.isSymbolicLink())return;
  if(info.isDirectory()){await chmod(directory,0o700);for(const name of await readdir(directory))await writable(join(directory,name));}
}
async function replace(source,target) {
  if(await lstat(target).then(()=>true,error=>{if(error.code!=="ENOENT")throw error;return false;}))await writable(target);
  await rm(target,{recursive:true,force:true});await cp(source,target,{recursive:true,mode:constants.COPYFILE_FICLONE,verbatimSymlinks:true});
}

export async function hardenRetainedRuntime(current, original, destination, engineVersion) {
  if(!["1.12.5","1.12.6"].includes(engineVersion))throw Error("Unreviewed retained engine");
  const native = JSON.parse(await readFile(join(current,"tools/native-runtime.json"),"utf8"));
  const builds = JSON.parse(await readFile(join(current,"tools/native-builds.json"),"utf8"));
  if(native.schemaVersion!==1 || builds.schemaVersion!==1 || native.recipeSha256!==builds.recipeSha256)
    throw Error("Corrected native provenance missing");
  const engine=builds.builds.find(value=>value.name==="tofu"&&value.version===engineVersion);
  const binary=join(current,"tools",`tofu-${engineVersion}`);
  await regular(binary);
  if(!engine || await hash(binary)!==engine.binarySha256)throw Error("Unreviewed retained native engine");
  const zod=JSON.parse(await readFile(join(current,"node_modules/zod/package.json"),"utf8"));
  const previousZod=JSON.parse(await readFile(join(original,"node_modules/zod/package.json"),"utf8"));
  if(!/^4\./.test(zod.version)||!/^4\./.test(previousZod.version))throw Error("Retained Zod major version requires qualification");
  await cp(original,destination,{recursive:true,mode:constants.COPYFILE_FICLONE,errorOnExist:true,force:false,verbatimSymlinks:true});
  if(await needsApplicationShell(current,original))
    await replace(join(current,"run-plan.sh"),join(destination,"run-plan.sh"));
  // Original HCL, source locks, Worker and source-contract constants remain exact.
  for(const path of ["runtime","providers","node_modules/zod"])
    await replace(join(current,path),join(destination,path));
  // This is a complete new upload. An old Dev transport marker must never
  // restore the pre-maintenance provider archive during CF staging.
  await rm(join(destination,"dev-provider-transport.json"),{force:true});
  for(const path of ["tools/python3","tools/native-runtime.mjs","tools/verify-native-runtime.mjs"])
    await replace(join(current,path),join(destination,path));
  await replace(binary,join(destination,"tools/tofu-native"));
  await replace(join(here,"../../deploy/runner/native/tofu-wrapper.sh"),join(destination,"tools/tofu"));
  await chmod(join(destination,"tools/tofu"),0o500);
  await cp(join(here,"../../deploy/runner/native/native-lock.mjs"),join(destination,"tools/native-lock.mjs"),{force:true});
  // A previously hardened Worker may already call this helper. Keep its narrow
  // security helper compatible with the new manifest, without changing contracts.
  for(const relative of ["packages/contracts","node_modules/@lzc/contracts"]){
    const recovery=join(destination,relative,"dist/recovery/native-runtime.js");
    if(await lstat(recovery).then(()=>true,error=>{if(error.code!=="ENOENT")throw error;return false;}))
      await replace(join(current,"tools/native-runtime.mjs"),recovery);
  }
  const next={...native,engine:{version:engineVersion,sha256:engine.binarySha256,file:"tofu-native"}};
  for(const [name,value] of [["native-runtime.json",next],["native-builds.json",builds]]){
    await rm(join(destination,"tools",name),{force:true});
    await writeFile(join(destination,"tools",name),JSON.stringify(value),{mode:0o400,flag:"wx"});
  }
  const currentLock=JSON.parse(await readFile(join(current,"package-lock.json"),"utf8"));
  for(const relative of ["package-lock.json","node_modules/.package-lock.json"]) {
    const path=join(destination,relative);
    const bytes=await readFile(path,"utf8").catch(error=>{if(error.code!=="ENOENT")throw error;return null;});
    if(bytes===null)continue;
    const lock=JSON.parse(bytes);
    if(!lock.packages?.["node_modules/zod"])throw Error("Retained Zod lock missing");
    lock.packages["node_modules/zod"]={...currentLock.packages["node_modules/zod"]};
    for(const entry of Object.values(lock.packages)) {
      if(entry.dependencies?.zod)entry.dependencies.zod=zod.version;
      if(entry.devDependencies?.zod)entry.devDependencies.zod=zod.version;
    }
    await writeFile(path,JSON.stringify(lock),{mode:0o600});
  }
  const contracts=join(destination,"packages/contracts/package.json");
  const metadata=JSON.parse(await readFile(contracts,"utf8"));
  if(metadata.dependencies?.zod)metadata.dependencies.zod=zod.version;
  await writeFile(contracts,JSON.stringify(metadata),{mode:0o600});
  // Public proof only: no State, plans, credentials or per-workspace data.
  const proof={schemaVersion:1,engineVersion,recipeSha256:native.recipeSha256,
    nodeSha256:await hash(join(current,"runtime/bin/node")),zodVersion:zod.version,
    sourceLockUnchanged:true,workerUnchanged:true};
  await rm(join(destination,"tools/native-maintenance.json"),{force:true});
  await writeFile(join(destination,"tools/native-maintenance.json"),JSON.stringify(proof),{mode:0o400});
  return proof;
}

/** Restore only the two known npm links when building the executable CF upload.
 * Inspection archives deliberately omit them; their real package files are sealed. */
export async function restoreRuntimeWorkspaceLinks(root) {
  await mkdir(join(root,"node_modules/@lzc"),{recursive:true});
  for(const [name,target] of [["contracts","../../packages/contracts"],["worker","../../apps/worker"]]){
    await rm(join(root,"node_modules/@lzc",name),{recursive:true,force:true});
    await symlink(target,join(root,"node_modules/@lzc",name));
  }
}
