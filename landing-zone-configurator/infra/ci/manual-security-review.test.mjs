import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { canonical, findingsDigest, sha256, validateDatabase } from './scan-review-digest.mjs';
import { validateManualReview, verifyProtectedAdmission } from './manual-security-review.mjs';

const now = Date.parse('2026-12-09T12:00:00Z');
const expected = { policy: 'a'.repeat(40), source: 'b'.repeat(40), tag: 'v2.6.0', build: '123',
  artifact: 'c'.repeat(64), findings: 'd'.repeat(64), inventory: sha256('{}') };
const review = () => ({ schema_version: 1, result: 'approved', repository: 'stackitcloud/stackit-landing-zone',
  source_revision: expected.source, build_run_id: expected.build, release_tag: expected.tag,
  artifact_sha256: expected.artifact, findings_sha256: expected.findings, inventory_sha256: expected.inventory,
  policy_revision: expected.policy, issued_at: '2026-12-09T11:00:00Z', expires_at: '2026-12-09T13:00:00Z', assessment_expires_at: '2026-12-23T00:00:00Z', retained_inspection_ids: [] });
const finding = () => ({ vulnerability: { id: 'CVE-2099-12345', severity: 'High', description: 'synthetic', fix: { state: 'not-fixed' } },
  artifact: { purl: 'pkg:generic/example@1', version: '1', type: 'binary', locations: [{ path: '/runner/example' }] }, relatedVulnerabilities: [] });

test('a failed, missing, future or stale vulnerability database cannot produce review metadata', () => {
  const database = (built, valid = true) => ({ descriptor: { db: { status: { built, valid } } } });
  assert.equal(validateDatabase(database('2026-12-09T00:00:00Z'), now), '2026-12-09T00:00:00Z');
  for (const value of [{}, database('invalid'), database('2026-12-09T13:00:00Z'), database('2026-12-07T11:00:00Z'), database('2026-12-09T00:00:00Z', false)])
    assert.throws(() => validateDatabase(value, now));
});

test('only an exact unexpired artifact/source/build/policy/scan/inventory review is accepted', () => {
  assert.equal(validateManualReview(review(), expected, now).result, 'approved');
  for (const [field, value] of Object.entries({ schema_version: 2, result: 'pending', repository: 'other/repository',
    source_revision: 'f'.repeat(40), build_run_id: '124', release_tag: 'v2.6.1', artifact_sha256: 'f'.repeat(64),
    findings_sha256: 'f'.repeat(64), inventory_sha256: 'f'.repeat(64), policy_revision: 'f'.repeat(40) }))
    assert.throws(() => validateManualReview({ ...review(), [field]: value }, expected, now));
  assert.throws(() => validateManualReview({ ...review(), private_details: 'must not be public' }, expected, now));
  assert.throws(() => validateManualReview(review(), { ...expected, policy: '' }, now));
  for (const ids of [undefined, ['*'], ['11111111-2222-5333-a444-555555555555','11111111-2222-5333-a444-555555555555']])
    assert.throws(() => validateManualReview({ ...review(), retained_inspection_ids: ids }, expected, now));
});

test('expired, future, malformed and excessively long review windows fail closed', () => {
  for (const changes of [{ expires_at: '2026-12-09T12:00:00Z' }, { issued_at: '2026-12-09T12:01:00Z' },
    { expires_at: 'invalid' }, { issued_at: 'invalid' }, { expires_at: '2026-12-10T00:00:00Z' },
    { expires_at: '2026-12-09T10:00:00Z' }, { assessment_expires_at: 'invalid' },
    { assessment_expires_at: '2026-12-09T12:00:00Z' }, { assessment_expires_at: '2027-12-09T12:00:00Z' }])
    assert.throws(() => validateManualReview({ ...review(), ...changes }, expected, now));
});

test('advisory updates, severity, package, related advisory and location changes invalidate the reviewed scan', () => {
  const original = findingsDigest({ matches: [finding()] });
  for (const mutate of [m => m.vulnerability.description += ' updated', m => m.vulnerability.severity = 'Critical',
    m => m.vulnerability.fix.state = 'fixed', m => m.artifact.purl += '2', m => m.artifact.version = '2',
    m => m.artifact.locations.push({ path: '/release/example' }), m => m.relatedVulnerabilities.push({ id: 'CVE-2099-54321' })]) {
    const match = finding(); mutate(match);
    assert.notEqual(findingsDigest({ matches: [match] }), original);
  }
  assert.equal(findingsDigest({ matches: [finding(), finding()] }), original);
  assert.equal(findingsDigest({ matches: [canonical(finding())] }), original);
  assert.throws(() => findingsDigest({}));
  for (const mutate of [m => delete m.artifact.purl, m => m.artifact.locations = []]) {
    const match = finding(); mutate(match);
    assert.throws(() => findingsDigest({ matches: [match] }));
  }
});

test('only protected main workflow dispatches consume the operator admission', () => {
  const context = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'stackitcloud/stackit-landing-zone',
    GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_RUN_ATTEMPT: '1' };
  const current = review();
  current.issued_at = new Date(Date.now() - 60000).toISOString();
  current.expires_at = new Date(Date.now() + 60000).toISOString();
  current.assessment_expires_at = new Date(Date.now() + 86400000).toISOString();
  assert.equal(verifyProtectedAdmission(JSON.stringify(current), expected, context).result, 'approved');
  for (const changes of [{ GITHUB_ACTIONS: 'false' }, { GITHUB_REPOSITORY: 'fork/repo' },
    { GITHUB_REF: 'refs/pull/1/merge' }, { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_RUN_ATTEMPT: '2' }])
    assert.throws(() => verifyProtectedAdmission(JSON.stringify(current), expected, { ...context, ...changes }));
  for (const value of ['', undefined, '{}', 'x'.repeat(8193)])
    assert.throws(() => verifyProtectedAdmission(value, expected, context));
  assert.throws(() => verifyProtectedAdmission(JSON.stringify({ ...current, artifact_sha256: 'f'.repeat(64) }), expected, context));
});

test('the publication workflow takes admission only from its protected Environment secret', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/configurator-production.yml', import.meta.url), 'utf8');
  const scan = workflow.split('\n  scan:\n')[1].split('\n  publish:\n')[0];
  assert.match(scan, /environment: lzc-prod-security-review/);
  assert.match(scan, /LZC_SECURITY_ADMISSION: \$\{\{ secrets\.LZC_SECURITY_ADMISSION \}\}/);
  assert.doesNotMatch(scan, /LZC_SECURITY_ADMISSION: \$\{\{ inputs\./);
  assert.match(scan, /if \[\[ \$result != 0 && \$result != 2 \]\]; then exit/);
  assert.match(scan, /elif \[\[ \$result != 0 \]\]; then\s+exit/);
});
