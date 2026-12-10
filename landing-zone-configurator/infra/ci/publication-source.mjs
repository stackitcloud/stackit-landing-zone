import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const revision = /^[a-f0-9]{40}$/;
const maintenance = path => typeof path === 'string' && (
  ['.github/workflows/configurator-production.yml','.github/workflows/configurator-release.yml'].includes(path) ||
  /^landing-zone-configurator\/infra\/ci\/[a-zA-Z0-9._-]+$/.test(path) ||
  /^landing-zone-configurator\/deploy\/cloud-foundry\/README(?:\.de)?\.md$/.test(path)
);

// Reuse reviewed bytes after release-pipeline maintenance, never after product changes.
export function verifyPublicationSource(source, publisher, comparison, controlled) {
  if (!revision.test(source ?? '') || !revision.test(publisher ?? '')) throw Error('Invalid publication source');
  if (source === publisher) return source;
  if (!controlled || comparison?.status !== 'ahead' || comparison.behind_by !== 0 ||
      comparison.base_commit?.sha !== source || comparison.merge_base_commit?.sha !== source ||
      !Number.isSafeInteger(comparison.total_commits) || comparison.total_commits < 1 || comparison.total_commits > 100 ||
      !Array.isArray(comparison.commits) || comparison.commits.length !== comparison.total_commits ||
      comparison.commits.at(-1)?.sha !== publisher || !Array.isArray(comparison.files) ||
      !comparison.files.length || comparison.files.length > 100 ||
      comparison.files.some(file => !maintenance(file.filename) || file.previous_filename !== undefined && !maintenance(file.previous_filename)))
    throw Error('Reviewed build differs from main beyond controlled pipeline maintenance');
  return source;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source=process.env.LZC_RELEASE_REVISION, publisher=process.env.GITHUB_SHA;
  if (process.env.GITHUB_REPOSITORY !== 'stackitcloud/stackit-landing-zone' || process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Publication requires trusted main');
  const comparison=source===publisher ? undefined : JSON.parse(execFileSync('gh',['api',`repos/stackitcloud/stackit-landing-zone/compare/${source}...${publisher}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
  verifyPublicationSource(source,publisher,comparison,process.env.LZC_MANUAL_SECURITY_REVIEW==='true');
}
