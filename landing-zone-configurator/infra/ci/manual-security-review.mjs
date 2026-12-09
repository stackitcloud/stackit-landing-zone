import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256 } from './scan-review-digest.mjs';

const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const revision = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export function validInspectionIds(ids) {
  return Array.isArray(ids) && ids.length <= 128 && ids.every(id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) &&
    JSON.stringify(ids) === JSON.stringify([...new Set(ids)].sort());
}
const fields = ['schema_version', 'result', 'repository', 'source_revision', 'build_run_id',
  'release_tag', 'artifact_sha256', 'findings_sha256', 'inventory_sha256', 'policy_revision', 'issued_at', 'expires_at', 'assessment_expires_at', 'retained_inspection_ids'];

export function validateManualReview(review, expected, now = Date.now()) {
  if (!review || Object.keys(review).sort().join() !== fields.toSorted().join() || review.schema_version !== 1 ||
      review.result !== 'approved' || review.repository !== 'stackitcloud/stackit-landing-zone' ||
      !revision(expected.policy) || review.policy_revision !== expected.policy ||
      !revision(expected.source) || review.source_revision !== expected.source ||
      !/^v\d+\.\d+\.\d+$/.test(expected.tag) || review.release_tag !== expected.tag ||
      !/^[1-9]\d*$/.test(String(expected.build)) || String(review.build_run_id) !== String(expected.build))
    throw Error('Security review identity mismatch');
  if (!validInspectionIds(review.retained_inspection_ids)) throw Error('Invalid retained runtime admission scope');
  for (const [field, value] of Object.entries({ artifact_sha256: expected.artifact,
    findings_sha256: expected.findings, inventory_sha256: expected.inventory }))
    if (!digest(value) || review[field] !== value) throw Error('Security review artifact or scan mismatch');
  const issued = Date.parse(review.issued_at), expires = Date.parse(review.expires_at);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || issued > now || expires <= now ||
      issued >= expires || expires - issued > 6 * 60 * 60 * 1000)
    throw Error('Security review expired or invalid');
  const assessmentExpires = Date.parse(review.assessment_expires_at);
  if (!Number.isFinite(assessmentExpires) || assessmentExpires < expires || assessmentExpires - issued > 31 * 86400000)
    throw Error('Invalid security assessment expiry');
  return review;
}

export function verifyProtectedAdmission(serialized, expected, context = process.env) {
  // The trusted channel is the main-only, reviewer-protected GitHub Environment.
  // Workflow inputs and release assets are never an admission authority.
  if (context.GITHUB_ACTIONS !== 'true' || context.GITHUB_REPOSITORY !== 'stackitcloud/stackit-landing-zone' ||
      context.GITHUB_REF !== 'refs/heads/main' || context.GITHUB_EVENT_NAME !== 'workflow_dispatch' || context.GITHUB_RUN_ATTEMPT !== '1')
    throw Error('Protected release execution context required');
  if (typeof serialized !== 'string' || !serialized || Buffer.byteLength(serialized) > 8192)
    throw Error('Protected security admission is missing or oversized');
  const review = JSON.parse(serialized);
  return validateManualReview(review, { ...expected, policy: review.policy_revision });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const meta = JSON.parse(readFileSync(process.env.LZC_SCAN_METADATA, 'utf8'));
    const expected = { source: process.env.LZC_RELEASE_REVISION, build: process.env.LZC_RELEASE_RUN_ID,
      tag: process.env.LZC_RELEASE_TAG, artifact: meta.artifact_sha256,
      findings: meta.findings_sha256, inventory: meta.inventory_sha256 };
    if (meta.schema_version !== 1 || meta.scanner !== 'grype@0.122.1' || meta.cataloguer !== 'syft@1.57.2') throw Error('Unexpected scanner');
    const review = verifyProtectedAdmission(process.env.LZC_SECURITY_ADMISSION, expected);
    if (sha256(readFileSync(resolve('inventory.json'))) !== expected.inventory) throw Error('Inventory changed');
    writeFileSync('security-review.json', JSON.stringify(review), { flag: 'wx', mode: 0o600 });
    console.log('Protected artifact-bound security review verified.');
  } catch {
    console.error('Security review is missing, invalid, expired or does not match this scan.');
    process.exitCode = 1;
  }
}
