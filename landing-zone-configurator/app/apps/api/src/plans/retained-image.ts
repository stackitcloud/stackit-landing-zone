import { join } from "node:path";
import { materializeFirewallImage } from "@lzc/contracts/recovery";

export { retainedImageUrl } from "@lzc/contracts/recovery";

export function restoreRetainedImage(
  root: string,
  image: { sha256: string; url?: string | undefined },
  request: typeof fetch = fetch,
  shared?: { path: string; sha256: string },
) {
  return materializeFirewallImage(
    join(root, "accelerator"),
    image,
    request,
    shared,
  );
}
