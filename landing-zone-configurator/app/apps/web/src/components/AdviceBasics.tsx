import { type CommonConfiguration, editCommonInput } from "@lzc/domain";
import { t } from "../i18n";
import { labelFor } from "./feature-labels";

const keys = ["company_name", "company_code", "owner_email"] as const;
export type Basics = Partial<Record<(typeof keys)[number], string>>;
export function applyBasics(draft: CommonConfiguration, basics: Basics) {
  return keys.reduce((next, key) => {
    const value = basics[key];
    return typeof value === "string" && value.trim()
      ? editCommonInput(next, key, value)
      : next;
  }, draft);
}
export function AdviceBasics({ values }: { values: Basics }) {
  return (
    <div className="advice-basics">
      <strong>{t("Grundlagen aus deiner Beratung")}</strong>
      {keys.map(
        (key) =>
          values[key] && (
            <div key={key}>
              {labelFor(key)} · {values[key]}
            </div>
          ),
      )}
    </div>
  );
}
