import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertRetainedSecurityAdmission } from './retained-security-admission.mjs';
const platform = '11111111-1111-5111-a111-111111111111';
const application = '22222222-2222-5222-a222-222222222222';
const entry = {archiveSha256:'a'.repeat(64), templateId:platform, dropletId:application, platformInspectionId:platform, applicationInspectionId:application, engineVersion:'1.12.6'};
const now = Date.parse('2026-12-09T12:00:00Z');
const metadata = {manualSecurityReview:{retainedInspectionIds:[platform,application],expiresAt:'2026-12-10T12:00:00Z'}};
test('retention accepts only complete approved platform and application fingerprints', () => {
  assert.doesNotThrow(() => assertRetainedSecurityAdmission([entry], metadata, now));
  assert.doesNotThrow(() => assertRetainedSecurityAdmission([], {}, now));
  for (const ids of [[],[platform],[application],['*']])
    assert.throws(() => assertRetainedSecurityAdmission([entry], {manualSecurityReview:{...metadata.manualSecurityReview,retainedInspectionIds:ids}}, now));
});
test('missing, expired and malformed retained scope fails before staging', () => {
  assert.throws(() => assertRetainedSecurityAdmission([entry], {}, now));
  assert.throws(() => assertRetainedSecurityAdmission([entry], {...metadata,manualSecurityReview:{...metadata.manualSecurityReview,expiresAt:'2026-12-08T12:00:00Z'}}, now));
  assert.throws(() => assertRetainedSecurityAdmission([{...entry,engineVersion:'latest'}], metadata, now));
  assert.throws(() => assertRetainedSecurityAdmission(null, metadata, now));
});
test('production checks historical packages after capture and before staging', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/configurator-production.yml',import.meta.url),'utf8');
  const capture = workflow.indexOf('run: if [ -f infra/ci/retain-runtime.mjs ]');
  const guard = workflow.indexOf('run: node infra/ci/retained-security-admission.mjs');
  assert.ok(capture >= 0 && guard > capture && workflow.indexOf('- name: Stage runner',guard) > guard);
});
