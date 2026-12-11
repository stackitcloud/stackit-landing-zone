import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const target = resolve(root, '../.github/workflows/configurator-production.yml');
const start = '          # BEGIN GENERATED PUBLICATION MAINTENANCE';
const end = '          # END GENERATED PUBLICATION MAINTENANCE';
const source = readFileSync(new URL('./publication-maintenance.mjs', import.meta.url), 'utf8')
  .replace("import('./publication-source.mjs')", "import('./infra/ci/publication-source.mjs')");
const invoke = `\nimport {readFileSync} from 'node:fs';\nconst count = await applyPublicationMaintenance({directory:resolve('..'), release:JSON.parse(readFileSync('.local/production-release.json','utf8')), source:process.env.LZC_RELEASE_REVISION, publisher:process.env.LZC_PUBLISHER_REVISION});\nconsole.log(JSON.stringify({event:'reviewed_publication_maintenance', files:count}));\n`;
const code = start + '\n          node --input-type=module - <<\'LZC_PUBLICATION_MAINTENANCE\'\n' +
  (source + invoke).trimEnd().split('\n').map(line => line ? '          ' + line : '').join('\n') +
  '\n          LZC_PUBLICATION_MAINTENANCE\n' + end;
const original = readFileSync(target, 'utf8');
let updated;
if (original.includes(start)) updated = original.slice(0, original.indexOf(start)) + code + original.slice(original.indexOf(end) + end.length);
else {
  const anchor = '          mkdir -p .local/release .local/runner\n';
  if (original.split(anchor).length !== 2) throw Error('Unique verified download insertion point required');
  updated = original.replace(anchor, code + '\n' + anchor);
}
if (process.argv.includes('--check')) {
  if (updated !== original) throw Error('Embedded publication maintenance is stale');
} else writeFileSync(target, updated);
