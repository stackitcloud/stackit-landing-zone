import { z } from "zod";

export async function readNamedAuditTokens(
  name: string,
  pageAt: (query: URLSearchParams) => Promise<unknown>,
) {
  const tokens: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  let cursor = "";
  let complete = false;
  for (let pageNumber = 0; pageNumber < 10; pageNumber++) {
    const query = new URLSearchParams({
      pageSize: "100",
      ...(cursor ? { pageToken: cursor } : {}),
    });
    const page = z
      .strictObject({
        accessTokens: z
          .array(
            z.object({ id: z.uuid(), displayName: z.string().min(1).max(256) }),
          )
          .max(100),
        nextPageToken: z.string().max(4096).optional(),
      })
      .parse(await pageAt(query));
    for (const t of page.accessTokens) {
      if (seen.has(t.id)) throw new Error("cloud-inventory-incomplete");
      seen.add(t.id);
      if (t.displayName === name)
        tokens.push({ id: t.id, name: t.displayName });
    }
    if (!page.nextPageToken) {
      complete = true;
      break;
    }
    if (page.nextPageToken === cursor)
      throw new Error("cloud-inventory-incomplete");
    cursor = page.nextPageToken;
  }
  if (!complete) throw new Error("cloud-inventory-incomplete");
  return tokens;
}
