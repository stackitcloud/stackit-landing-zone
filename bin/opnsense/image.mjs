import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const validDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const version = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);

export function candidate(raw) {
  const m = JSON.parse(raw);
  if (m?.schema !== 1 || m.contract !== 1 || m.architecture !== 'amd64' ||
      m.format !== 'qcow2' || m.uefi !== false || m.diskGiB !== 16 ||
      !version(m.version) || typeof m.release !== 'string' ||
      !m.release.startsWith(m.version + '-') || !/^[1-9]\d*$/.test(m.release.slice(m.version.length + 1)) ||
      typeof m.source !== 'string' ||
      /^https:\/\/opnsense\.object\.storage\.eu01\.onstackit\.cloud\/opnsense-(\d+\.\d+\.\d+)-amd64-\d{8}\.qcow2$/.exec(m.source)?.[1] !== m.version ||
      !Number.isSafeInteger(m.bytes) || m.bytes < 104 || m.bytes > 2 ** 31 ||
      !validDigest(m.sha256) || typeof m.accelerator !== 'string' || !/^[a-f0-9]{40}$/.test(m.accelerator) ||
      !version(m.stackitProvider) || !version(m.opnsenseProvider) ||
      typeof m.provenance !== 'string' || !m.provenance.trim())
    throw Error('invalid_candidate');
  return m;
}

// The public key comes from the operator, never from downloaded metadata.
export function resolveRelease(bytes, signature, publicKey, runtime, pin) {
  if (pin !== undefined && (!pin || typeof pin.release !== 'string')) throw Error('invalid_pin');
  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, bytes, key, signature))
    throw Error('invalid_signature');
  const catalogue = JSON.parse(bytes);
  if (catalogue.schema !== 1 || !Array.isArray(catalogue.releases)) throw Error('invalid_catalogue');
  const matches = catalogue.releases.filter(r => r.manifest.release === (pin ? pin.release : catalogue.stable));
  if (matches.length !== 1) throw Error('unknown_or_duplicate_release');
  const entry = matches[0];
  const manifest = candidate(JSON.stringify(entry.manifest));
  for (const field of ['accelerator', 'stackitProvider', 'opnsenseProvider', 'contract']) {
    if (runtime?.[field] !== manifest[field]) throw Error('incompatible_runtime');
  }
  const lock = {release: manifest.release, manifestSha256: digest(JSON.stringify(manifest)), sha256: manifest.sha256};
  if (!validDigest(entry.evidenceSha256) ||
      (pin && (pin.manifestSha256 !== lock.manifestSha256 || pin.sha256 !== lock.sha256)))
    throw Error('release_mismatch');
  return {manifest, lock};
}

export async function prepare(manifest, directory, local) {
  const m = candidate(JSON.stringify(manifest));
  const temp = await mkdtemp(join(directory, '.image-'));
  const part = join(temp, 'download');
  const target = join(directory, 'firewall-image.qcow2');
  try {
    let source;
    if (local) source = createReadStream(local);
    else {
      const response = await fetch(m.source, { redirect: 'error', signal: AbortSignal.timeout(300000) });
      if (response.status !== 200 || !response.body) throw Error('download_failed');
      source = response.body;
    }
    const hash = createHash('sha256');
    let count = 0;
    const header = Buffer.alloc(104);
    await pipeline(source, async function* (stream) {
      for await (const chunk of stream) {
        if (count < header.length) header.set(chunk.subarray(0, header.length - count), count);
        count += chunk.length;
        if (count > m.bytes) throw Error('image_too_large');
        hash.update(chunk);
        yield chunk;
      }
    }, createWriteStream(part, {flags: 'wx', mode: 0o400}));
    if (count !== m.bytes || hash.digest('hex') !== m.sha256) throw Error('image_mismatch');
    // Contract 1 requires a standalone QCOW2 v3 with no incompatible features.
    if (header.readUInt32BE(0) !== 0x514649fb || header.readUInt32BE(4) !== 3 ||
        header.readBigUInt64BE(8) || header.readUInt32BE(16) || header.readUInt32BE(32) ||
        header.readBigUInt64BE(72) || header.readBigUInt64BE(24) !== BigInt(m.diskGiB) << 30n)
      throw Error('invalid_qcow2_header');
    await link(part, target);
    return target;
  } finally {
    await rm(temp, {recursive: true, force: true});
  }
}
