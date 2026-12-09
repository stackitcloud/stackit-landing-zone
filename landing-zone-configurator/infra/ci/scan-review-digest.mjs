import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export function validateDatabase(report, now = Date.now()) {
  const status = report?.descriptor?.db?.status;
  const built = Date.parse(status?.built);
  if (status?.valid !== true || !Number.isFinite(built) || built > now || now - built > 48 * 60 * 60 * 1000)
    throw Error('Vulnerability database is missing, invalid or stale');
  return status.built;
}
export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

// Compare the complete high/critical findings, including advisory updates and
// every package location. No advisory exception or private rationale lives here.
export function findingsDigest(report) {
  if (!Array.isArray(report?.matches)) throw Error('Incomplete vulnerability report');
  const findings = report.matches.filter(match => ['High', 'Critical'].includes(match?.vulnerability?.severity)).map(match => {
    const artifact = match.artifact;
    if (!match.vulnerability.id || !artifact?.purl || !artifact.version || !artifact.type ||
        !Array.isArray(artifact.locations) || !artifact.locations.length || artifact.locations.some(location => !location.path))
      throw Error('Incomplete vulnerability identity');
    return JSON.stringify(canonical({ vulnerability: match.vulnerability,
      related: match.relatedVulnerabilities ?? [],
      package: { purl: artifact.purl, version: artifact.version, type: artifact.type,
        locations: [...new Set(artifact.locations.map(location => location.path))].sort() } }));
  });
  return sha256(JSON.stringify([...new Set(findings)].sort()));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [report, bundle, inventory, destination] = process.argv.slice(2);
  const parsed = JSON.parse(readFileSync(report, 'utf8'));
  const value = { schema_version: 1, artifact_sha256: sha256(readFileSync(bundle)),
    findings_sha256: findingsDigest(parsed), database_built_at: validateDatabase(parsed),
    inventory_sha256: sha256(readFileSync(inventory)), scanner: 'grype@0.122.1', cataloguer: 'syft@1.57.2' };
  writeFileSync(destination, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
}
