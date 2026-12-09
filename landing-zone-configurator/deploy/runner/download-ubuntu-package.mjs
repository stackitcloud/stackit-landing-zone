import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ubuntuPackageMirrors = Object.freeze([
  'https://security.ubuntu.com/ubuntu',
  'https://archive.ubuntu.com/ubuntu',
  'https://ftp.osuosl.org/pub/ubuntu',
]);
const packageDirectories = Object.freeze({
  'python3.10-minimal': 'pool/main/p/python3.10',
  'libpython3.10-minimal': 'pool/main/p/python3.10',
  'libpython3.10-stdlib': 'pool/main/p/python3.10',
  libexpat1: 'pool/main/e/expat',
});
const unavailable = new Set([6, 7, 18, 22, 28, 52, 56]);
export function fetchPackage(url, run = execFileSync) {
  const directory = mkdtempSync(join(tmpdir(), 'lzc-ubuntu-package-'));
  const output = join(directory, 'package.deb');
  try {
    writeFileSync(output, '', { mode: 0o600, flag: 'wx' });
    // curl can rewind its own output file on retry. Capturing stdout instead
    // concatenates an interrupted response and the successful retry's bytes.
    run('curl', ['--disable', '--ipv4', '--fail', '--silent', '--show-error',
      '--proto', '=https', '--tlsv1.2', '--retry', '2', '--connect-timeout', '8', '--max-time', '30',
      '--max-filesize', String(16 * 1024 * 1024), '--output', output, url],
      { maxBuffer: 16 * 1024 * 1024, timeout: 100000 });
    if (statSync(output).size > 16 * 1024 * 1024) throw Error('Ubuntu package exceeds download limit');
    return readFileSync(output);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function downloadUbuntuPackage(filename, sha256, fetch = fetchPackage) {
  const name = filename.split('_')[0];
  const directory = Object.hasOwn(packageDirectories, name) ? packageDirectories[name] : undefined;
  if (!directory || !/^[a-z0-9][a-z0-9.+-]*_[a-zA-Z0-9.+~:-]+_amd64\.deb$/.test(filename) || !/^[a-f0-9]{64}$/.test(sha256))
    throw Error('Invalid pinned Ubuntu package');
  for (const mirror of ubuntuPackageMirrors) {
    let bytes;
    try {
      bytes = fetch(`${mirror}/${directory}/${filename}`);
    } catch (error) {
      if (!unavailable.has(error.status)) throw Error(`Ubuntu package transport failed: ${filename}`, { cause: error });
      continue;
    }
    // A reachable source with different bytes is an integrity failure, not a
    // reason to hide the result by trying another mirror.
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw Error(`Python package checksum mismatch: ${filename}`);
    return bytes;
  }
  throw Error(`All approved Ubuntu package mirrors unavailable: ${filename}`);
}
