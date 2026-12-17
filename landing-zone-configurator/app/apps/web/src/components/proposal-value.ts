import { t } from "../i18n";
import { labelFor } from "./feature-labels";
export function proposalValue(value: unknown): string {
  if (value == null) return t("Nicht gesetzt");
  if (Array.isArray(value))
    return value.length ? value.map(proposalValue).join(", ") : "[]";
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length
      ? `{ ${entries.map(([key, entry]) => `${labelFor(key)}: ${proposalValue(entry)}`).join("; ")} }`
      : "{}";
  }
  if (typeof value === "boolean") return t(value ? "Ja" : "Nein");
  return String(value);
}
