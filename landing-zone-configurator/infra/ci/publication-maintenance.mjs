import {execFileSync} from 'node:child_process';
import {lstatSync, writeFileSync, chmodSync, rmSync} from 'node:fs';
import {resolve, basename} from 'node:path';

const repository = 'stackitcloud/stackit-landing-zone';
const prefix = 'landing-zone-configurator/infra/ci/';
const revision = /^[a-f0-9]{40}$/;

export async function applyPublicationMaintenance({directory = process.cwd(), release, source, publisher,
  git = args => execFileSync('git', args, {cwd:directory, maxBuffer:1024 * 1024, stdio:['ignore','pipe','pipe']}),
  comparison = () => JSON.parse(execFileSync('gh', ['api', `repos/${repository}/compare/${source}...${publisher}`], {encoding:'utf8', maxBuffer:4 * 1024 * 1024, stdio:['ignore','pipe','pipe']})),
} = {}) {
  if (!revision.test(source ?? '') || !revision.test(publisher ?? '') || release?.repository !== repository ||
      release.revision !== source || (release.publisherRevision ?? source) !== publisher ||
      git(['rev-parse', 'HEAD']).toString().trim() !== source)
    throw Error('Deployment maintenance source binding is invalid');
  if (source === publisher) return 0;
  // This import still comes from the immutable artifact-source checkout. Its
  // unchanged allowlist verifies the pinned publisher before any file is copied.
  const {verifyPublicationSource} = await import('./publication-source.mjs');
  const changes = comparison();
  verifyPublicationSource(source, publisher, changes, !!release.manualSecurityReview);
  const ci = resolve(directory, 'landing-zone-configurator/infra/ci');
  const info = lstatSync(ci);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Unsafe deployment maintenance directory');
  const planned = [];
  let total = 0;
  for (const file of changes.files.filter(file => file.filename.startsWith(prefix))) {
    const name = file.filename.slice(prefix.length);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) || basename(name) !== name || file.previous_filename !== undefined)
      throw Error('Unsupported deployment maintenance path');
    const target = resolve(ci, name);
    let existing;
    try {existing = lstatSync(target);} catch (error) {if (error.code !== 'ENOENT') throw error;}
    if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw Error('Unsafe deployment maintenance file');
    if (file.status === 'removed') {planned.push({target, remove:true}); continue;}
    if (!['added', 'modified'].includes(file.status)) throw Error('Unsupported deployment maintenance action');
    const tree = git(['ls-tree', publisher, '--', file.filename]).toString().trim();
    const match = /^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(tree);
    if (!match || match[3] !== file.filename || match[2] !== file.sha) throw Error('Deployment maintenance blob binding is invalid');
    const bytes = git(['show', `${publisher}:${file.filename}`]);
    total += bytes.length;
    if (total > 5 * 1024 * 1024) throw Error('Deployment maintenance exceeds budget');
    planned.push({target, bytes, mode:match[1] === '100755' ? 0o755 : 0o644});
  }
  for (const file of planned) {
    if (file.remove) rmSync(file.target, {force:true});
    else {writeFileSync(file.target, file.bytes); chmodSync(file.target, file.mode);}
  }
  return planned.length;
}
