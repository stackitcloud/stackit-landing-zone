import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { applicationSourcePayloadSha256 } from "./application-execution.js";
import {
  retirementAdapterCommit,
  retirementProviderLockSha256,
} from "./retirement.js";
export const retirementSourceSchema = z.strictObject({
  schemaVersion: z.literal(1),
  revision: z.literal(retirementAdapterCommit),
  providerLockSha256: z.literal(retirementProviderLockSha256),
  payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
});
// A retained execution profile can contain the previously published adapter.
// This exact source/lock/payload triple is inspection metadata, not permission
// to execute it as the current retirement adapter.
const readableRetirementSourceSchema = z.union([
  retirementSourceSchema,
  z.strictObject({
    schemaVersion: z.literal(1),
    revision: z.literal("5f78fe54f5f3adae8593c75edaac9213fd6c42e6"),
    providerLockSha256: z.literal(
      "626f9eb77987fadd7dcddb7d2121b724ab62e5311769296ac495451413e6edb6",
    ),
    payloadSha256: z.literal(
      "fb35e181f670821cbac90371d7711986ad6f5760d08b96e98d775b1ffea1ef8d",
    ),
  }),
]);
export async function readRetirementSource(root: string) {
  const path = join(root, "retirement-source.json");
  const metadata = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!metadata) return null;
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > 65536)
    throw Error("retirement_package_invalid");
  const source = readableRetirementSourceSchema.parse(
    JSON.parse(await readFile(path, "utf8")),
  );
  if (
    (await applicationSourcePayloadSha256(join(root, "retirement-src"))) !==
    source.payloadSha256
  )
    throw Error("retirement_package_changed");
  return source;
}
