// Dev transport only. Release artifacts retain their complete, qualified provider mirror.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, lstat, mkdtemp, readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const pathPattern = /^registry\.opentofu\.org\/([a-z0-9-]+)\/([a-z0-9-]+)\/(\d+\.\d+\.\d+)\/linux_amd64\/(terraform-provider-[a-zA-Z0-9._-]+)$/;
const manifest = "dev-provider-transport.json";

async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

export async function pack(root) {
  const mirror = join(root, "providers");
  const entries = [];
  for (const path of await readdir(mirror, {recursive: true})) {
    if (!pathPattern.test(path)) continue;
    const file = join(mirror, path);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.nlink < 1) throw Error("Invalid provider executable");
    entries.push({path, sha256: await digest(file), mode: stat.mode & 0o777});
  }
  if (!entries.length) throw Error("Expected qualified Linux providers");
  await writeFile(join(root, manifest), JSON.stringify(entries), {flag: "wx"});
  for (const entry of entries) {
    const file = join(mirror, entry.path);
    await chmod(join(file,".."), 0o755);
    await unlink(file);
  }
  console.log(`Prepared compact Dev transport for ${entries.length} provider executables`);
}

const curl = ["--fail","--silent","--show-error","--location","--proto","=https","--proto-redir","=https","--retry","2","--connect-timeout","10","--max-time","150"];
export async function restore(root) {
  const entries = await readFile(join(root, manifest), "utf8").catch(e => {
    if (e.code !== "ENOENT") throw e;
    return null;
  });
  if (entries === null) return;
  const temp = await mkdtemp(join(tmpdir(),"lzc-providers-"));
  try {
    for (const entry of JSON.parse(entries)) {
      const match = pathPattern.exec(entry.path);
      if (!match || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isInteger(entry.mode) || entry.mode < 0 || entry.mode > 0o777) throw Error("Invalid provider transport descriptor");
      const [,namespace,name,version] = match;
      const metadata = JSON.parse(execFileSync("curl",[...curl,`https://registry.opentofu.org/v1/providers/${namespace}/${name}/${version}/download/linux/amd64`],{encoding:"utf8"}));
      const archive = join(temp,"provider.zip");
      execFileSync("curl",[...curl,"--output",archive,metadata.download_url]);
      if (await digest(archive) !== metadata.shasum) throw Error("Provider archive digest mismatch");
      const file = join(root,"providers",entry.path);
      const child = spawn("unzip",["-p",archive,basename(file)],{stdio:["ignore","pipe","inherit"]});
      const completed = new Promise((ok,fail) => {child.once("error",fail);child.once("close",code=>code===0?ok():fail(Error("Provider extraction failed")));});
      await Promise.all([completed,pipeline(child.stdout,createWriteStream(file,{flags:"wx",mode:0o600}))]);
      if (await digest(file) !== entry.sha256) throw Error("Restored executable differs from the qualified release");
      await chmod(file,entry.mode);
      await chmod(join(file,".."),0o555);
    }
    await unlink(join(root,manifest));
    console.log("Restored and verified all Dev provider executables");
  } finally { await rm(temp,{recursive:true,force:true}); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await ({pack,restore})[process.argv[2]](process.argv[3]);
