import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {applyPublicationMaintenance} from './publication-maintenance.mjs';

const source = 'a'.repeat(40), publisher = 'b'.repeat(40), blob = 'c'.repeat(40);
const prefix = 'landing-zone-configurator/infra/ci/';
const file = {filename:prefix+'portable-provider-transport.mjs', status:'added', sha:blob};
const comparison = files => ({status:'ahead',behind_by:0,total_commits:1,base_commit:{sha:source},merge_base_commit:{sha:source},commits:[{sha:publisher}],files});
const release = {repository:'stackitcloud/stackit-landing-zone',revision:source,publisherRevision:publisher,manualSecurityReview:{}};
async function fixture(run) {
  const directory = mkdtempSync(join(tmpdir(), 'lzc-publication-maintenance-'));
  mkdirSync(join(directory, prefix), {recursive:true});
  writeFileSync(join(directory, 'product.js'), 'immutable qualified application');
  const git = args => {
    if (args.join(' ') === 'rev-parse HEAD') return Buffer.from(source+'\n');
    assert.equal(args[1], args[0] === 'show' ? publisher+':'+file.filename : publisher);
    if (args[0] === 'ls-tree') return Buffer.from(`100755 blob ${blob}\t${file.filename}\n`);
    assert.equal(args[0], 'show'); return Buffer.from('reviewed publisher helper');
  };
  try {await run({directory, git});} finally {rmSync(directory, {recursive:true,force:true});}
}

test('reviewed publication supplies a newly added CI helper while leaving product bytes unchanged', async () => {
  await fixture(async ({directory, git}) => {
    assert.equal(await applyPublicationMaintenance({directory,git,release,source,publisher,comparison:()=>comparison([file])}), 1);
    assert.equal(readFileSync(join(directory,file.filename),'utf8'),'reviewed publisher helper');
    assert.equal(statSync(join(directory,file.filename)).mode & 0o777, 0o755);
    assert.equal(readFileSync(join(directory,'product.js'),'utf8'),'immutable qualified application');
  });
});

test('product drift, missing controlled review and wrong metadata reject before any CI file is copied', async () => {
  for (const [metadata,files] of [[release,[file,{filename:'product.js',status:'modified',sha:blob}]],
    [{...release,manualSecurityReview:undefined},[file]], [{...release,publisherRevision:source},[file]]])
    await fixture(async ({directory,git}) => {
      await assert.rejects(applyPublicationMaintenance({directory,git,release:metadata,source,publisher,comparison:()=>comparison(files)}));
      assert.equal(existsSync(join(directory,file.filename)),false);
      assert.equal(readFileSync(join(directory,'product.js'),'utf8'),'immutable qualified application');
    });
});

test('wrong publisher blob and linked publisher files reject without materialization', async () => {
  for (const tree of [`100644 blob ${'d'.repeat(40)}\t${file.filename}\n`,`120000 blob ${blob}\t${file.filename}\n`])
    await fixture(async ({directory,git}) => {
      await assert.rejects(applyPublicationMaintenance({directory,release,source,publisher,comparison:()=>comparison([file]),git:args=>args[0]==='ls-tree'?Buffer.from(tree):git(args)}));
      assert.equal(existsSync(join(directory,file.filename)),false);
    });
});

test('same-source releases remain unchanged and do not request publisher comparison', async () => {
  await fixture(async ({directory,git}) => {
    assert.equal(await applyPublicationMaintenance({directory,git,source,publisher:source,release:{...release,publisherRevision:source},comparison:()=>{throw Error('must not fetch');}}),0);
    assert.equal(existsSync(join(directory,file.filename)),false);
  });
});

test('deployment maintenance remains generated, after artifact verification and before privileged bindings', () => {
  execFileSync(process.execPath,[new URL('./embed-publication-maintenance.mjs',import.meta.url).pathname,'--check']);
  const workflow = readFileSync(resolve(import.meta.dirname,'../../../.github/workflows/configurator-production.yml'),'utf8');
  const start = workflow.indexOf('# BEGIN GENERATED PUBLICATION MAINTENANCE');
  const deploy = workflow.slice(workflow.indexOf('  deploy:'));
  assert.ok(start > workflow.indexOf('gh attestation verify .local/configurator-release.tar.gz'));
  assert.ok(start < workflow.indexOf('- name: Prepare only scoped published bindings'));
  assert.match(deploy, /ref: \$\{\{ needs\.source\.outputs\.revision \}\}/);
});
