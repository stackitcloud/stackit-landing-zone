import type { Template } from "./configuration.js";

// Reviewed catalogue before #367 (50addb7^). Its firewall instance name changed,
// but existing configurations retain their values and original provenance.
const retainedOrigins = [
  {
    templateId: "hub-and-spoke-firewall",
    source: "src/config/hub-and-spoke-firewall.tfvars",
    sha256: "79352e9384ddf09a38c6742a3be08c4030d57b047daafd62c883361cb3bf91f5",
  },
] as const;

export function supportsTemplateOrigin(
  template: Pick<Template, "id" | "source" | "sha256">,
  origin: { templateId: string; source: string; sha256: string },
) {
  return (
    origin.templateId === template.id &&
    origin.source === template.source &&
    (origin.sha256 === template.sha256 ||
      retainedOrigins.some(
        (known) =>
          known.templateId === origin.templateId &&
          known.source === origin.source &&
          known.sha256 === origin.sha256,
      ))
  );
}
