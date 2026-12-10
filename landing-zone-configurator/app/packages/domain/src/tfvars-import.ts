import catalogue from "./catalogue.json" with { type: "json" };
import { commonConfigurationFromValues } from "./common-document.js";
import type { Template, Values } from "./configuration.js";
import {
  assertBoundedJson,
  featureGroups,
  inputGroup,
  publicFeatureGroups,
  validatePublicInputs,
} from "./features.js";

export type TfvarsImportIssue = {
  code: string;
  path?: string;
  line?: number;
  column?: number;
};
export function importTfvarsValues(input: unknown, id: string, name: string) {
  try {
    assertBoundedJson(input);
  } catch {
    return { issues: [{ code: "too-complex" }] as TfvarsImportIssue[] };
  }
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !Object.keys(input).length
  )
    return { issues: [{ code: "empty" }] as TfvarsImportIssue[] };
  const values = input as Values;
  const issues = validatePublicInputs(values).map((issue) => ({
    code: issue.code,
    path: issue.path,
  }));
  if (issues.length) return { issues: issues.slice(0, 20) };
  const template = catalogue.templates.find(
    (item) => item.id === "standalone",
  ) as Template;
  const draft = commonConfigurationFromValues(template, id, name, values);
  return {
    issues: [] as TfvarsImportIssue[],
    draft,
    groups: publicFeatureGroups.flatMap((group) => {
      const inputs = Object.keys(values).filter(
        (key) => inputGroup(key) === group,
      );
      return inputs.length
        ? [{ key: group, title: featureGroups[group].title, inputs }]
        : [];
    }),
  };
}
