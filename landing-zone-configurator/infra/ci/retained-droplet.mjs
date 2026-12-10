// Download immutable CF code only. Never log the bearer or signed blob URL.
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { link, rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";

export const retentionTransferPolicy = Object.freeze({
  totalMilliseconds: 30 * 60 * 1000,
  idleMilliseconds: 60 * 1000,
  maxBytes: 8 * 1024 ** 3,
  attempts: 3,
});
export function retentionFailureReason(error) {
  if (["AbortError", "TimeoutError"].includes(error?.name)) return "transfer_timeout";
  if (error?.code === "ETIMEDOUT") return "process_timeout";
  if (["UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "ECONNRESET", "ETIMEDOUT"].includes(error?.cause?.code)) return "network_failure";
  return "verification_failed";
}
export async function downloadRetainedDroplet({ dropletId, token, archive, sha256,
  verifyLocation, request = fetch, report = () => {}, policy = retentionTransferPolicy,
}) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(dropletId) || !/^[a-f0-9]{64}$/.test(sha256)) throw Error("Invalid CF droplet identity");
  const total = AbortSignal.timeout(policy.totalMilliseconds);
  for (let attempt = 1; attempt <= policy.attempts; attempt++) {
    const part = `${archive}.${randomUUID()}.part`;
    const idle = new AbortController();
    let timer, bytes = 0, announced = 0;
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(new DOMException("Download stalled", "TimeoutError")), policy.idleMilliseconds);
    };
    try {
      report({ stage: "download", attempt, bytes: 0 });
      const response = await request(`https://api.system.01.cf.eu01.stackit.cloud/v3/droplets/${dropletId}/download`, {
        headers: { Authorization: token }, redirect: "manual",
        signal: AbortSignal.any([total, AbortSignal.timeout(30000)]),
      });
      if (![302, 303, 307].includes(response.status)) throw Error("CF droplet redirect unavailable");
      const location = verifyLocation(response.headers.get("location"));
      touch();
      const signal = AbortSignal.any([total, idle.signal]);
      const blob = await request(location, { redirect: "error", signal });
      if (!blob.ok || !blob.body) throw Error("CF droplet download failed");
      const hash = createHash("sha256");
      await pipeline(Readable.fromWeb(blob.body, { signal }), new Transform({ transform(chunk, encoding, done) {
        bytes += chunk.length;
        if (bytes > policy.maxBytes) return done(Error("CF droplet exceeds download budget"));
        hash.update(chunk); touch();
        if (bytes - announced >= 32 * 1024 ** 2) { announced = bytes; report({ stage: "download", attempt, bytes }); }
        done(null, chunk);
      }}), createWriteStream(part, { flags: "wx", mode: 0o600 }), { signal });
      if (hash.digest("hex") !== sha256) throw Error("CF droplet checksum mismatch");
      await link(part, archive); // Exclusive publication; an existing file is never overwritten.
      report({ stage: "download_verified", attempt, bytes });
      return;
    } catch (error) {
      const retryable = ["transfer_timeout", "network_failure"].includes(retentionFailureReason(error));
      if (!retryable || total.aborted || attempt === policy.attempts) throw error;
      report({ stage: "download_retry", attempt, bytes, reason: retentionFailureReason(error) });
      await delay(attempt * 1000, undefined, { signal: total });
    } finally {
      clearTimeout(timer);
      await rm(part, { force: true });
    }
  }
}
