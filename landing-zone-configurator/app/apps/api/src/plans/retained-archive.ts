import { execFile } from "node:child_process";
import { lstat, mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// Only operator catalogues supply this digest. No tenant paths or credentials
// enter extraction; the qualified Python receives a minimal environment.
export async function restoreRetainedArchive(
  root: string,
  sha256: string,
  currentInspection: string,
  encoding: "gzip" | "xz" = "gzip",
) {
  if (!/^[a-f0-9]{64}$/.test(sha256))
    throw new Error("Invalid retained archive digest");
  const existing = await lstat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (existing) {
    if (!existing.isDirectory() || existing.isSymbolicLink())
      throw new Error("Unsafe retained archive destination");
    return;
  }
  if (!["gzip", "xz"].includes(encoding))
    throw new Error("Unsupported retained archive encoding");
  const archive = `${root}.tar.${encoding === "xz" ? "xz" : "gz"}`;
  const info = await lstat(archive);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 4 * 1024 ** 3)
    throw new Error("Invalid retained archive");
  const python = resolve(currentInspection, "runtime/python/usr");
  const temp = await mkdtemp(join(dirname(root), ".restore-"));
  try {
    const output = join(temp, "package");
    await promisify(execFile)(
      join(python, "bin/python3.10"),
      [
        "-s",
        fileURLToPath(
          new URL("../../assets/retained-runtime.py", import.meta.url),
        ),
        "unpack",
        archive,
        sha256,
        output,
        currentInspection,
      ],
      {
        timeout: 180000,
        maxBuffer: 1024 * 1024,
        env: {
          PATH: "/usr/bin:/bin",
          PYTHONHOME: python,
          PYTHONPATH: "",
          PYTHONNOUSERSITE: "1",
          PYTHONDONTWRITEBYTECODE: "1",
          LD_LIBRARY_PATH: [
            resolve(python, "../lib/x86_64-linux-gnu"),
            join(python, "lib/x86_64-linux-gnu"),
          ].join(":"),
        },
      },
    );
    await rename(output, root);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
