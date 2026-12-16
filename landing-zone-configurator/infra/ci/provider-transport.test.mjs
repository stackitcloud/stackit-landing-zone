import {portableProviderTransport} from './portable-provider-transport.mjs';
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmod, cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pack, restore } from "../../deploy/cloud-foundry/provider-transport.mjs";

const path = "registry.opentofu.org/stackitcloud/stackit/0.114.0/linux_amd64/terraform-provider-stackit";
async function fixture(run) {
 const root=await mkdtemp(join(tmpdir(),"lzc-provider-transport-"));
 try {
  const file=join(root,"providers",path);await mkdir(join(file,".."),{recursive:true});
  const data=Buffer.from("qualified locally rebuilt executable; not a registry archive".repeat(4000));
  await writeFile(file,data,{mode:0o555});
  await run({root,file,data});
 } finally {
  for(const name of await readdir(root,{recursive:true}).catch(()=>[])) {
   const p=join(root,name);if((await lstat(p)).isDirectory())await chmod(p,0o755);
  }
  await rm(root,{recursive:true,force:true});
 }
}
test("roundtrips an unversioned locally rebuilt provider without registry access",()=>fixture(async({root,file,data})=>{
 await pack(root);await assert.rejects(lstat(file),{code:"ENOENT"});
 const d=JSON.parse(await readFile(join(root,"dev-provider-transport.json"),"utf8"));
 assert.equal(d.version,2);assert.equal(d.entries[0].path,path);assert.equal(d.entries[0].sha256,createHash("sha256").update(data).digest("hex"));
 assert((await lstat(join(root,"dev-provider-payloads",d.entries[0].sha256+".gz"))).size<data.length);
 await restore(root);assert.deepEqual(await readFile(file),data);assert.equal((await lstat(file)).mode&0o777,0o555);
 await assert.rejects(lstat(join(root,"dev-provider-transport.json")),{code:"ENOENT"});
 await assert.rejects(lstat(join(root,"dev-provider-payloads")),{code:"ENOENT"});
}));
test("packing produces stable payload bytes for CF resource matching",()=>fixture(async({root})=>{
 const copy=root+"-copy";try{
  await cp(root,copy,{recursive:true});await pack(root);await pack(copy);
  assert.deepEqual(await readFile(join(root,"dev-provider-transport.json")),await readFile(join(copy,"dev-provider-transport.json")));
 }finally{await rm(copy,{recursive:true,force:true});}
}));
test("restores a file-only ZIP upload which omits empty provider directories",()=>fixture(async({root,data})=>{
 await pack(root);
 const extracted=root+"-uploaded";
 try {
  execFileSync("python3",["-c",`
import pathlib,sys,zipfile
source,destination=map(pathlib.Path,sys.argv[1:])
with zipfile.ZipFile(source/'upload.zip','w') as archive:
 for path in source.rglob('*'):
  if path.is_file() and path.name!='upload.zip':archive.write(path,path.relative_to(source))
with zipfile.ZipFile(source/'upload.zip') as archive:archive.extractall(destination)
`,root,extracted]);
  await assert.rejects(lstat(join(extracted,"providers")),{code:"ENOENT"});
  await restore(extracted);
  const file=join(extracted,"providers",path);
  assert.deepEqual(await readFile(file),data);assert.equal((await lstat(file)).mode&0o777,0o555);
 } finally {
  for(const name of await readdir(extracted,{recursive:true}).catch(()=>[])) {
   const p=join(extracted,name);if((await lstat(p)).isDirectory())await chmod(p,0o755);
  }
  await rm(extracted,{recursive:true,force:true});
 }
}));
for(const kind of ["payload","raw-digest","size","path","version","duplicate","unknown-field","symlink"]) test(`rejects ${kind} corruption before publishing an invalid executable`,()=>fixture(async({root,file})=>{
 await pack(root);const manifest=join(root,"dev-provider-transport.json"),d=JSON.parse(await readFile(manifest,"utf8")),e=d.entries[0];
 const blob=join(root,"dev-provider-payloads",e.sha256+".gz");
 if(kind==="payload")await writeFile(blob,"changed");
 if(kind==="raw-digest") {const target="f".repeat(64);await cp(blob,join(root,"dev-provider-payloads",target+".gz"));e.sha256=target;}
 if(kind==="size")e.size=1;
 if(kind==="path")e.path="../../outside";
 if(kind==="version")d.version=1;
 if(kind==="duplicate")d.entries.push({...e});
 if(kind==="unknown-field")e.url="https://untrusted.invalid/provider";
 if(kind==="symlink") {await rm(blob);await symlink(file,blob);}
 await writeFile(manifest,JSON.stringify(d));await assert.rejects(restore(root));await assert.rejects(lstat(file),{code:"ENOENT"});
 assert(!(await readdir(join(file,".."))).some(n=>n.includes(".restore-")));
}));
test("never overwrites a pre-existing executable",()=>fixture(async({root,file})=>{
 await pack(root);await writeFile(file,"existing",{mode:0o555});
 await assert.rejects(restore(root),{code:"EEXIST"});assert.equal(await readFile(file,"utf8"),"existing");
}));
test("complete release packages do not need transport manifests",()=>fixture(async({root,file,data})=>{
 await restore(root);assert.deepEqual(await readFile(file),data);
}));
test("deduplicated payloads restore every qualified destination",()=>fixture(async({root,file,data})=>{
 const second=join(root,"providers",path.replace("terraform-provider-stackit","terraform-provider-stackit_v0.114.0"));await writeFile(second,data,{mode:0o555});
 await pack(root);assert.equal((await readdir(join(root,"dev-provider-payloads"))).length,1);
 await restore(root);assert.deepEqual(await readFile(file),data);assert.deepEqual(await readFile(second),data);
}));
test("rejects a provider-directory symlink before writing outside the mirror",()=>fixture(async({root,file})=>{
 await pack(root);const parent=join(file,".."),outside=join(root,"outside");
 await mkdir(outside);await rm(parent,{recursive:true});await symlink(outside,parent);
 await assert.rejects(restore(root),/Unsafe provider directory/);assert.deepEqual(await readdir(outside),[]);
}));


describe("portable provider transport", () => {
const path = 'registry.opentofu.org/stackitcloud/stackit/0.114.0/linux_amd64/terraform-provider-stackit';
const bytes = Buffer.from('qualified rebuilt provider\0'.repeat(65536));
const sha = value => createHash('sha256').update(value).digest('hex');
async function cleanup(root) {
  await chmod(join(root, 'providers', path, '..'), 0o755);
  await rm(root, {recursive:true, force:true});
}
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'lzc-portable-provider-'));
  await mkdir(join(root, 'providers', path, '..'), {recursive:true});
  await writeFile(join(root, 'providers', path), bytes, {mode:0o555});
  await mkdir(join(root, 'tools'));
  await writeFile(join(root, 'tools/python3'), '#!/bin/sh\nexec /usr/bin/python3 "$@"\n', {mode:0o755});
  return root;
}

test('portable transport normalizes different valid gzip representations and restores exact qualified bytes/modes', async () => {
  const roots = await Promise.all([fixture(), fixture()]);
  try {
    await pack(roots[0]); await pack(roots[1]);
    const manifestPath = join(roots[1], 'dev-provider-transport.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    const payload = join(roots[1], 'dev-provider-payloads', `${manifest.entries[0].sha256}.gz`);
    const representation = await readFile(payload);
    representation.writeUInt32LE(12345, 4); representation[9] = 255;
    await writeFile(payload, representation);
    manifest.entries[0].compressedSha256 = sha(representation);
    await writeFile(manifestPath, JSON.stringify(manifest));
    await portableProviderTransport(roots[0], {alreadyPacked:true});
    await portableProviderTransport(roots[1], {alreadyPacked:true});
    assert.deepEqual(await readFile(join(roots[0], 'dev-provider-transport.json')), await readFile(manifestPath));
    const normal = JSON.parse(await readFile(manifestPath, 'utf8'));
    assert.equal(normal.entries[0].sha256, sha(bytes));
    assert.equal(normal.entries[0].mode, 0o555);
    for (const root of roots) {
      await restore(root);
      assert.deepEqual(await readFile(join(root, 'providers', path)), bytes);
      assert.equal((await stat(join(root, 'providers', path))).mode & 0o777, 0o555);
      await assert.rejects(lstat(join(root, 'dev-provider-transport.json')), {code:'ENOENT'});
    }
  } finally {for (const root of roots) await cleanup(root);}
});

test('portable packing uses the packaged executable and fails on changed compressed payloads', async () => {
  const root = await fixture();
  try {
    await portableProviderTransport(root);
    const manifestPath = join(root, 'dev-provider-transport.json');
    const original = await readFile(manifestPath);
    const entry = JSON.parse(original).entries[0];
    await writeFile(join(root, 'dev-provider-payloads', `${entry.sha256}.gz`), 'corrupt');
    await assert.rejects(portableProviderTransport(root, {alreadyPacked:true}));
    assert.deepEqual(await readFile(manifestPath), original);
  } finally {await cleanup(root);}
});

test('portable transport rejects a linked package Python before packing any providers', async () => {
  const root = await fixture();
  try {
    await rm(join(root, 'tools/python3'));
    await symlink('/usr/bin/python3', join(root, 'tools/python3'));
    await assert.rejects(portableProviderTransport(root), /verified package Python/);
    assert.deepEqual(await readFile(join(root, 'providers', path)), bytes);
  } finally {await cleanup(root);}
});

});

const nativeTransport = new URL("../../deploy/cloud-foundry/native-transport.sh", import.meta.url).pathname;
const detectBuildpack = new URL("../../../bin/detect", import.meta.url).pathname;
for (const api of [false, true]) {
 test(`Dev ${api ? "API" : "Runner"} restores identical Node and OpenTofu bytes and modes before startup`, async t => {
  const root = await mkdtemp(join(tmpdir(), "lzc-native-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const base = api ? "inspection/" : "";
  const node = Buffer.alloc(8 * 1024 * 1024 + 128, 42);
  const files = [
   ["runtime/bin/node", node, 0o755],
   ...(api ? [["inspection/runtime/bin/node", node, 0o755]] : []),
   [base+"tools/tofu", "current", 0o500],
   [base+"tools/tofu-1.12.5", "previous", 0o700],
   [base+"tools/tofu-1.12.6", "current", 0o500],
  ];
  for (const [name, bytes, mode] of files) {
   await mkdir(join(root,name,".."), {recursive:true});
   await writeFile(join(root,name), bytes, {mode});
  }
  await writeFile(join(root,base+"platform-source.json"), "{}");
  execFileSync("bash", [nativeTransport, "pack", root]);
  const payload = join(root,"dev-native-payloads");
  assert.equal((await readdir(payload)).filter(name=>name.includes(".")).length,4);
  await rm(join(root,"runtime"),{recursive:true});
  execFileSync("bash", [detectBuildpack, root]);
  const restore = () => execFileSync("bash", [nativeTransport, "restore", root], {stdio:"pipe"});
  const part = join(payload,(await readdir(payload)).find(name=>name.endsWith(".01")));
  const original = await readFile(part);
  await writeFile(part,"bad");
  assert.throws(restore);
  await assert.rejects(stat(join(root,"runtime/bin/node")),{code:"ENOENT"});
  await writeFile(part,original);
  await rm(join(root,"runtime"),{recursive:true});
  await symlink(root,join(root,"runtime"));
  assert.throws(restore);
  await rm(join(root,"runtime"));
  restore();
  for (const [name, bytes, mode] of files) {
   assert.deepEqual(await readFile(join(root,name)),Buffer.from(bytes));
   assert.equal((await stat(join(root,name))).mode & 0o777,mode);
  }
  await assert.rejects(stat(payload),{code:"ENOENT"});
 });
}
