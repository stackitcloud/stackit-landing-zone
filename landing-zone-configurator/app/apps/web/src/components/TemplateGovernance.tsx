import {
  type ApplicationGovernancePolicy,
  applicationGovernancePolicySchema,
} from "@lzc/contracts";
import { applicationBudgetEuroToCents } from "@lzc/domain";
import { useState } from "react";
import { t } from "../i18n";

export function TemplateGovernance({
  policy,
  onChange,
}: {
  policy: ApplicationGovernancePolicy | undefined;
  onChange: (policy: ApplicationGovernancePolicy | null) => void;
}) {
  const [error, setError] = useState("");
  return (
    <section aria-label={t("Budget und Laufzeit")}>
      <h4>{t("Budget und Laufzeit")}</h4>
      <p>
        {t(
          "Lege Grenzen für jedes neue Anwendungsprojekt fest. Leere Felder bedeuten keine Begrenzung. Bereits bestellte Projekte behalten ihre bisherigen Grenzen.",
        )}
      </p>
      <form
        key={JSON.stringify(policy)}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const budgets: ApplicationGovernancePolicy["budgets"] = {};
          for (const period of ["monthly", "yearly", "total"] as const) {
            const amount = data.get(period);
            if (typeof amount === "string" && amount !== "") {
              try {
                budgets[period] = {
                  limitCents: applicationBudgetEuroToCents(amount),
                  action:
                    data.get(`${period}-action`) === "restrict-growth"
                      ? "restrict-growth"
                      : "notify",
                };
              } catch {
                setError(
                  "Bitte gültige Euro-Beträge mit höchstens zwei Nachkommastellen eingeben.",
                );
                return;
              }
            }
          }
          const duration = data.get("duration");
          const durationHours =
            typeof duration === "string" && duration !== ""
              ? Number(duration) * (data.get("unit") === "days" ? 24 : 1)
              : null;
          if (!Object.keys(budgets).length && durationHours === null) {
            onChange(null);
            setError("");
            return;
          }
          const parsed = applicationGovernancePolicySchema.safeParse({
            schemaVersion: 1,
            currency: "EUR",
            budgets,
            ...(durationHours === null
              ? {}
              : {
                  lifetime: {
                    durationHours,
                    action: data.get("lifetime-action"),
                  },
                }),
          });
          if (!parsed.success) {
            setError(
              "Bitte gültige Budgets und eine Laufzeit in ganzen Stunden oder Tagen eingeben.",
            );
            return;
          }
          onChange(parsed.data);
          setError("");
        }}
      >
        <div className="form-grid">
          {(["monthly", "yearly", "total"] as const).map((period) => (
            <fieldset key={period} className="field">
              <legend>
                {t(
                  {
                    monthly: "Monatsbudget",
                    yearly: "Jahresbudget",
                    total: "Gesamtbudget",
                  }[period],
                )}
              </legend>
              <label>
                {t("Grenze in Euro")}
                <input
                  type="number"
                  name={period}
                  min="0.01"
                  max={10_000_000_000}
                  step="0.01"
                  defaultValue={
                    policy?.budgets[period]
                      ? policy.budgets[period].limitCents / 100
                      : ""
                  }
                />
              </label>
              <label>
                {t("Aktion bei Erreichen")}
                <select
                  name={`${period}-action`}
                  defaultValue={policy?.budgets[period]?.action ?? "notify"}
                >
                  <option value="notify">{t("Nur benachrichtigen")}</option>
                  <option value="restrict-growth">
                    {t("Erweiterungen sperren")}
                  </option>
                </select>
              </label>
            </fieldset>
          ))}
          <fieldset className="field">
            <legend>{t("Maximale Laufzeit")}</legend>
            <label>
              {t("Dauer")}
              <input
                type="number"
                name="duration"
                min="1"
                max="876000"
                step="1"
                defaultValue={policy?.lifetime?.durationHours ?? ""}
              />
            </label>
            <label>
              {t("Einheit")}
              <select name="unit">
                <option value="hours">{t("Stunden")}</option>
                <option value="days">{t("Tage")}</option>
              </select>
            </label>
            <label>
              {t("Aktion nach Ablauf")}
              <select
                name="lifetime-action"
                defaultValue={policy?.lifetime?.action ?? "notify"}
              >
                <option value="notify">{t("Nur benachrichtigen")}</option>
                <option value="retire-project">
                  {t("Projekt vollständig löschen")}
                </option>
              </select>
            </label>
          </fieldset>
        </div>
        <p className="field-hint">
          {t(
            "Kostendaten sind zeitverzögert. Die Budgetgrenze ist kein harter Kostenstopp; vorhandene Ressourcen können weitere Kosten verursachen.",
          )}
        </p>
        <p className="field-hint">
          {t(
            "Die Laufzeit beginnt mit der ersten Projektanlage. Automatische Löschung umfasst auch nachträglich im Projekt angelegte Ressourcen und Daten.",
          )}
        </p>
        {error && <p role="alert">{t(error)}</p>}
        <button type="submit">{t("Grenzen im Entwurf übernehmen")}</button>
      </form>
    </section>
  );
}
