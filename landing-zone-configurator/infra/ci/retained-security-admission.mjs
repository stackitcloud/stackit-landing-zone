import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateEntry } from './retain-runtime.mjs';
import { validInspectionIds } from './manual-security-review.mjs';

export function assertRetainedSecurityAdmission(catalogue, metadata, now = Date.now()) {
  if (!Array.isArray(catalogue) || catalogue.length > 32) throw Error('Invalid historical runtime catalogue');
  catalogue.forEach(validateEntry);
  if (!catalogue.length) return;
  const admission = metadata?.manualSecurityReview;
  if (!admission || !validInspectionIds(admission.retainedInspectionIds) || !Number.isFinite(Date.parse(admission.expiresAt)) || Date.parse(admission.expiresAt) <= now)
    throw Error('Historical native packages require a current private security review');
  const allowed = new Set(admission.retainedInspectionIds);
  if (catalogue.some(entry => !allowed.has(entry.platformInspectionId) || entry.applicationInspectionId && !allowed.has(entry.applicationInspectionId)))
    throw Error('Historical native package is outside the reviewed release scope');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const root = resolve(process.argv[2] ?? '.local/release');
    let catalogue;
    try { catalogue = JSON.parse(readFileSync(resolve(root, 'retained-runners.json'), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; catalogue = []; }
    assertRetainedSecurityAdmission(catalogue, JSON.parse(readFileSync('.local/production-release.json', 'utf8')));
    console.log('Historical native packages match the reviewed release scope.');
  } catch {
    console.error('Historical runtime security scope is missing or changed; release activation stopped.');
    process.exitCode = 1;
  }
}
