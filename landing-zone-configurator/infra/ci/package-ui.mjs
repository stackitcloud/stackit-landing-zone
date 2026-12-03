import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function packageUi(source, target) {
  mkdirSync(target);
  cpSync(join(source, "public"), join(target, "public"), { recursive: true });
  for (const file of ["runtime/bin/node", "runtime/LICENSE"]) {
    cpSync(join(source, file), join(target, file));
  }
  cpSync(
    new URL("../../deploy/cloud-foundry/ui-server.mjs", import.meta.url),
    join(target, "server.mjs"),
  );
  const domain = new URL("../../app/packages/domain/src/", import.meta.url);
  const routes = JSON.parse(readFileSync(new URL("web-routes.json", domain)));
  const catalogue = JSON.parse(readFileSync(new URL("catalogue.json", domain)));
  writeFileSync(
    join(target, "routes.json"),
    JSON.stringify([
      ...routes,
      ...catalogue.templates.map((t) => "/templates/" + t.id),
    ]),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  packageUi(process.argv[2], process.argv[3]);
