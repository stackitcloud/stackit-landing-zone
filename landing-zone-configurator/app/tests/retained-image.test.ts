import { createHash } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  restoreRetainedImage,
  retainedImageUrl,
  StartupImages,
} from "../apps/api/src/plans/retained-image.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
const bytes = Buffer.from("verified historical image");
const image = {
  sha256: createHash("sha256").update(bytes).digest("hex"),
  url: "https://opnsense.object.storage.eu01.onstackit.cloud/old.qcow2",
};
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "lzc-runtime-image-"));
  roots.push(root);
  await mkdir(join(root, "accelerator"));
  return { root, target: join(root, "accelerator/firewall-image.qcow2") };
}
it("restores exact public image bytes before inspection and reuses a verified existing file", async () => {
  const { root, target } = await fixture(),
    request = vi.fn<typeof fetch>(async () => new Response(bytes));
  await restoreRetainedImage(root, image, request);
  expect(await readFile(target)).toEqual(bytes);
  expect((await lstat(target)).mode & 0o777).toBe(0o600);
  expect(request.mock.calls[0]?.[1]).toMatchObject({
    redirect: "error",
    credentials: "omit",
  });
  expect(request.mock.calls[0]?.[1]?.headers).toBeUndefined();
  await restoreRetainedImage(root, image, request);
  expect(request).toHaveBeenCalledTimes(1);
});
it("aborted or incorrect downloads leave no image or partial file and allow a fresh attempt", async () => {
  const { root, target } = await fixture();
  const bad = vi.fn<typeof fetch>(
    async () => new Response(Buffer.from("wrong image")),
  );
  await expect(restoreRetainedImage(root, image, bad)).rejects.toThrow(
    "checksum",
  );
  expect(await readdir(join(root, "accelerator"))).toEqual([]);
  const interrupted = vi.fn<typeof fetch>(
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.error(new Error("interrupted"));
          },
        }),
      ),
  );
  await expect(
    restoreRetainedImage(root, image, interrupted),
  ).rejects.toThrow();
  expect(await readdir(join(root, "accelerator"))).toEqual([]);
  await restoreRetainedImage(
    root,
    image,
    vi.fn<typeof fetch>(async () => new Response(bytes)),
  );
  expect(await readFile(target)).toEqual(bytes);
});
it("rejects off-platform, credential-bearing and redirect URLs, oversized responses and existing links", async () => {
  const { root, target } = await fixture(),
    request = vi.fn<typeof fetch>();
  for (const url of [
    "http://opnsense.object.storage.eu01.onstackit.cloud/x",
    "https://localhost/x",
    "https://opnsense.object.storage.eu01.onstackit.cloud.attacker.test/x",
    "https://user:pass@opnsense.object.storage.eu01.onstackit.cloud/x",
    "https://opnsense.object.storage.eu01.onstackit.cloud/x?token=signed",
  ]) {
    expect(retainedImageUrl(url)).toBe(false);
    await expect(
      restoreRetainedImage(root, { ...image, url }, request),
    ).rejects.toThrow("URL");
  }
  expect(request).not.toHaveBeenCalled();
  await expect(
    restoreRetainedImage(
      root,
      image,
      vi.fn<typeof fetch>(
        async () =>
          new Response(bytes, {
            headers: { "content-length": String(1024 ** 3 + 1) },
          }),
      ),
    ),
  ).rejects.toThrow("size limit");
  expect(await readdir(join(root, "accelerator"))).toEqual([]);
  const elsewhere = join(root, "outside");
  await writeFile(elsewhere, bytes);
  await symlink(elsewhere, target);
  await expect(restoreRetainedImage(root, image, request)).rejects.toThrow(
    "image file",
  );
  expect(request).not.toHaveBeenCalled();
});

it("shares a checksum-verified current image without downloading or allocating a second copy", async () => {
  const { root, target } = await fixture();
  const donor = join(root, "current-image");
  await writeFile(donor, bytes);
  await chmod(donor, 0o600);
  const request = vi.fn<typeof fetch>();
  await restoreRetainedImage(root, image, request, {
    path: donor,
    sha256: image.sha256,
  });
  expect(request).not.toHaveBeenCalled();
  expect((await lstat(target)).ino).toBe((await lstat(donor)).ino);
  expect(await readFile(target)).toEqual(bytes);
});
it("rejects corrupted or linked shared images before reuse and retains distinct image versions", async () => {
  const { root, target } = await fixture();
  const donor = join(root, "current-image");
  await writeFile(donor, "corrupted");
  await chmod(donor, 0o600);
  const request = vi.fn<typeof fetch>(async () => new Response(bytes));
  await expect(
    restoreRetainedImage(root, image, request, {
      path: donor,
      sha256: image.sha256,
    }),
  ).rejects.toThrow("checksum");
  expect(request).not.toHaveBeenCalled();
  await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
  const linked = join(root, "linked-image");
  await symlink(donor, linked);
  await expect(
    restoreRetainedImage(root, image, request, {
      path: linked,
      sha256: image.sha256,
    }),
  ).rejects.toThrow("image file");
  await restoreRetainedImage(root, image, request, {
    path: donor,
    sha256: "a".repeat(64),
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(await readFile(target)).toEqual(bytes);
});

it("shares only unchanged verified images during one catalogue load", async () => {
  const donor = await fixture(),
    a = await fixture(),
    b = await fixture(),
    startup = new StartupImages();
  await writeFile(donor.target, bytes, { mode: 0o600 });
  const share = (root: string) =>
    restoreRetainedImage(
      root,
      image,
      fetch,
      { path: donor.target, sha256: image.sha256 },
      startup,
    );
  await share(a.root);
  await startup.verify(a.target, image.sha256);
  expect((await lstat(a.target)).ino).toBe((await lstat(donor.target)).ino);
  await writeFile(donor.target, Buffer.alloc(bytes.length));
  await expect(share(b.root)).rejects.toThrow("checksum mismatch");
  await expect(startup.verify(a.target, image.sha256)).rejects.toThrow(
    "checksum mismatch",
  );
  expect(await readdir(join(b.root, "accelerator"))).toEqual([]);
});
it("checks existing destinations and refuses symlink substitutions", async () => {
  const donor = await fixture(),
    a = await fixture(),
    startup = new StartupImages();
  await writeFile(donor.target, bytes, { mode: 0o600 });
  await writeFile(a.target, Buffer.alloc(bytes.length), { mode: 0o600 });
  await expect(
    startup.link(donor.target, a.root, image.sha256),
  ).rejects.toThrow("checksum mismatch");
  await rm(a.target);
  await symlink(donor.target, a.target);
  await expect(
    startup.link(donor.target, a.root, image.sha256),
  ).rejects.toThrow("Invalid packaged");
});
