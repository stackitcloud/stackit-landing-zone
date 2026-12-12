import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, readFile, rm, cp, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {digest} from './image.mjs';

test('standalone selection, pinned Apply and rejection of substituted bytes',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'lza-verify-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const dest=join(dir,'bin/opnsense');
  const src=join(dir,'src');
  await mkdir(dest,{recursive:true});
  for (const name of ['connectivity','firewall-config']) await mkdir(join(src,'modules',name),{recursive:true});
  await cp(new URL('./image.mjs',import.meta.url),join(dest,'image.mjs'));
  await cp(new URL('../opnsense-image.mjs',import.meta.url),join(dir,'bin/opnsense-image.mjs'));
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  await writeFile(join(dest,'release-key.pem'),publicKey.export({type:'spki',format:'pem'}));
  await writeFile(join(src,'_firewall-bootstrap.tf'),'# test');
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
  git('init','-q');
  git('add','src');
  git('-c','user.name=Test','-c','user.email=test@example.com','-c','commit.gpgsign=false','commit','-qm','fixture');
  const lock=join(dir,'lock');
  const image=join(src,'firewall-image.qcow2');
  const local=join(dir,'fixture');
  const bytes=Buffer.alloc(104);
  bytes.writeUInt32BE(0x514649fb);
  bytes.writeUInt32BE(3,4);
  bytes.writeBigUInt64BE(16n<<30n,24);
  await writeFile(local,bytes);
  const versions='provider "registry.opentofu.org/stackitcloud/stackit" { version = "0.124.0" }\n'+
    'provider "registry.opentofu.org/browningluke/opnsense" { version = "0.26.0" }';
  await writeFile(join(src,'.terraform.lock.hcl'),versions);
  const manifest={schema:1,contract:1,architecture:'amd64',format:'qcow2',uefi:false,diskGiB:16,
    version:'1.2.3',release:'1.2.3-1',bytes:104,sha256:digest(bytes),accelerator:git('rev-parse','HEAD'),
    stackitProvider:'0.124.0',opnsenseProvider:'0.26.0',provenance:'fixture',
    source:'https://opnsense.object.storage.eu01.onstackit.cloud/opnsense-1.2.3-amd64-20261201.qcow2'};
  const run=(...args)=>execFileSync(process.execPath,['bin/opnsense-image.mjs',...args],{cwd:dir,stdio:'pipe'});
  const releases=[];
  async function publish(release){
    releases.push({manifest:{...manifest,release},evidenceSha256:digest('evidence')});
    const data=Buffer.from(JSON.stringify({schema:1,stable:release,releases}));
    await writeFile(join(dir,'catalogue.json'),data);
    await writeFile(join(dir,'catalogue.sig'),sign(null,data,privateKey));
    run('install',dir);
  }
  await publish('1.2.3-1');
  run('select',lock);
  assert.throws(()=>run('select',lock),/EEXIST/);
  run('prepare',lock,local);
  await publish('1.2.3-2');
  assert.match(run('verify',lock).toString(),/1.2.3-1/);
  await unlink(image);
  await writeFile(image,Buffer.alloc(104));
  assert.throws(()=>run('prepare',lock,local),/wrong_image/);
  assert.deepEqual(await readFile(image),Buffer.alloc(104));
  await writeFile(join(src,'.terraform.lock.hcl'),versions.replace('0.124','0.125'));
  assert.throws(()=>run('verify',lock),/incompatible_runtime/);
  await writeFile(join(src,'_firewall-bootstrap.tf'),'# modified');
  assert.throws(()=>run('verify',lock),/module_changed/);
  await writeFile(join(dir,'catalogue.sig'),Buffer.alloc(64));
  assert.throws(()=>run('install',dir),/invalid_signature/);
});
