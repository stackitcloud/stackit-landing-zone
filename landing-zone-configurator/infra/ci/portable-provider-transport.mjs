import {execFileSync} from 'node:child_process';
import {lstat} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {pack} from '../../deploy/cloud-foundry/provider-transport.mjs';

export async function portableProviderTransport(directory, {alreadyPacked = false} = {}) {
  const root = resolve(directory);
  const python = join(root, 'tools/python3');
  const info = await lstat(python);
  if (!info.isFile() || info.isSymbolicLink() || !(info.mode & 0o111))
    throw Error('Expected the verified package Python runtime');
  if (!alreadyPacked) await pack(root);
  // Host Node builds can encode equivalent gzip streams differently. Re-encode
  // with the exact Python/zlib already sealed in the qualified package.
  execFileSync(python, [fileURLToPath(new URL('./portable-provider-transport.py', import.meta.url)), root], {
    env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'},
    stdio: 'inherit', timeout: 300000,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!['pack', 'normalize'].includes(process.argv[2]) || process.argv.length !== 4)
    throw Error('Expected pack or normalize and one verified package directory');
  await portableProviderTransport(process.argv[3], {alreadyPacked: process.argv[2] === 'normalize'});
}
