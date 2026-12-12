#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {createHash, randomUUID, verify} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, readFile, writeFile, readdir, rename} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {digest, prepare, resolveRelease} from './opnsense/image.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const metadata = join(root, 'bin/opnsense');
const key = await readFile(join(metadata, 'release-key.pem'));
const target = join(src, 'firewall-image.qcow2');

async function runtime(revision) {
  const lock = await readFile(join(src, '.terraform.lock.hcl'), 'utf8');
  function version(name) {
    const block = lock.split('provider "registry.opentofu.org/' + name + '" {')[1]?.split('}')[0];
    return block?.match(/version\s*=\s*"([^"]+)"/)?.[1];
  }
  return {contract:1, accelerator:revision, stackitProvider:version('stackitcloud/stackit'),
          opnsenseProvider:version('browningluke/opnsense')};
}

async function sources() {
  const files = ['_firewall-bootstrap.tf'];
  for (const dir of ['modules/connectivity', 'modules/firewall-config']) {
    for (const path of await readdir(join(src,dir), {recursive:true}))
      if (/\.(tf|sh|py)$/.test(path)) files.push(dir+'/'+path);
  }
  return Promise.all(files.sort().map(async path => [path,digest(await readFile(join(src,path)))]));
}

async function install(directory) {
  const catalogue = await readFile(join(directory,'catalogue.json'));
  const sig = await readFile(join(directory,'catalogue.sig'));
  if (!verify(null,catalogue,key,sig)) throw Error('invalid_signature');
  const data = JSON.parse(catalogue);
  const manifest = data.releases.find(r=>r.manifest.release===data.stable)?.manifest;
  const selection = resolveRelease(catalogue,sig,key,await runtime(manifest?.accelerator));
  const git = (...args) => execFileSync('git',args,{cwd:root});
  const entries = await sources();
  for (const [path,hash] of entries) {
    if (digest(git('cat-file','blob',selection.manifest.accelerator+':src/'+path)) !== hash)
      throw Error('unqualified_module');
  }
  const expected = git('ls-tree','-r','--name-only',manifest.accelerator,'src/_firewall-bootstrap.tf',
                       'src/modules/connectivity','src/modules/firewall-config').toString().trim().split('\n')
                       .filter(p=>/\.(tf|sh|py)$/.test(p));
  if (expected.length !== entries.length) throw Error('missing_module_file');
  const destination = join(metadata,'snapshot.json');
  const previous = await readFile(destination,'utf8').catch(e=>{ if(e.code!=='ENOENT') throw e; });
  if (previous) {
    const old = JSON.parse(previous);
    const bytes = Buffer.from(old.catalogue,'base64');
    if (!verify(null,bytes,key,Buffer.from(old.signature,'base64'))) throw Error('invalid_previous_signature');
    const history = JSON.parse(bytes).releases;
    if (history.some((r,i)=>JSON.stringify(data.releases[i])!==JSON.stringify(r)))
      throw Error('catalogue_history_changed');
  }
  const snapshot = {catalogue:catalogue.toString('base64'),signature:sig.toString('base64'),
                    accelerator:manifest.accelerator, sourcesSha256:digest(JSON.stringify(entries))};
  const temp = destination+'.'+randomUUID();
  await writeFile(temp,JSON.stringify(snapshot,null,2)+'\n',{flag:'wx'});
  await rename(temp,destination);
  console.log('Verified snapshot',selection.lock.release,selection.lock.sha256);
}

async function run([mode, file, local, ...rest]) {
  if (mode==='install' && file && !local) return install(file);
  if (!['select','prepare','verify'].includes(mode) || !file || rest.length ||
      (local && mode!=='prepare')) throw Error('usage_select_prepare_verify_with_lock_path');
  const snapshot = JSON.parse(await readFile(join(metadata,'snapshot.json')));
  if (digest(JSON.stringify(await sources())) !== snapshot.sourcesSha256) throw Error('module_changed');
  const pin = mode==='select' ? undefined : JSON.parse(await readFile(file));
  const {manifest,lock} = resolveRelease(Buffer.from(snapshot.catalogue,'base64'),
    Buffer.from(snapshot.signature,'base64'),key,await runtime(snapshot.accelerator),pin);
  if (mode==='select') {
    await writeFile(file,JSON.stringify(lock,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(lock.sha256);
    return;
  }
  const stat = await lstat(target).catch(e=>{if(e.code!=='ENOENT') throw e;});
  if (!stat && mode==='prepare') await prepare(manifest,src,local);
  else {
    if (!stat?.isFile() || stat.size !== manifest.bytes) throw Error('missing_or_wrong_image');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(target)) hash.update(chunk);
    if (hash.digest('hex') !== manifest.sha256) throw Error('wrong_image');
  }
  console.log('Verified OPNsense',manifest.release,manifest.sha256);
}

run(process.argv.slice(2)).catch(error=>{
  console.error('OPNsense verification failed', error.code ?? (/^[a-z_]+$/.test(error.message) ? error.message : 'invalid_input'));
  process.exitCode = 1;
});
