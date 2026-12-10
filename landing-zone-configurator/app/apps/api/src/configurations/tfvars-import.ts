import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ConfigurationError } from "./service.js";

const resultSchema = z.strictObject({
  values: z.record(z.string(), z.unknown()).optional(),
  issues: z
    .array(
      z.strictObject({
        code: z.enum([
          "too-large",
          "too-complex",
          "format",
          "syntax",
          "attributes-only",
          "constant-values-only",
          "invalid-value",
        ]),
        line: z.number().int().positive().optional(),
        column: z.number().int().positive().optional(),
      }),
    )
    .max(20)
    .optional(),
});
let running = 0;
export async function parseTfvarsImport(
  content: string,
  format: "hcl" | "json",
) {
  if (Buffer.byteLength(content, "utf8") > 256 * 1024)
    throw new ConfigurationError(413, "configuration_import_too_large");
  if (running >= 2)
    throw new ConfigurationError(429, "configuration_import_busy");
  running++;
  try {
    const output = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        fileURLToPath(new URL("../../assets/hcl-import", import.meta.url)),
        ["-import-stdin", "-format", format],
        {
          encoding: "utf8",
          timeout: 5000,
          maxBuffer: 2 * 1024 * 1024,
          env: { GOMAXPROCS: "1", GOMEMLIMIT: "64MiB" },
        },
        (error, stdout) =>
          error
            ? reject(
                new ConfigurationError(503, "configuration_import_unavailable"),
              )
            : resolve(stdout),
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(content);
    });
    return resultSchema.parse(JSON.parse(output));
  } catch (error) {
    if (error instanceof ConfigurationError) throw error;
    throw new ConfigurationError(503, "configuration_import_unavailable");
  } finally {
    running--;
  }
}
