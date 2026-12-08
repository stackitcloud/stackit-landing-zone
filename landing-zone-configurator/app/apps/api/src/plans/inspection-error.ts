export type InspectionFailure =
  | "busy"
  | "integrity"
  | "prepare"
  | "initialize"
  | "render"
  | "disk"
  | "permission"
  | "providers"
  | "schema"
  | "engine"
  | "timeout"
  | "output"
  | "json"
  | "terminated";

/** Fixed diagnostics only. Native exceptions can contain State and credentials. */
export class PlanInspectionError extends Error {
  constructor(readonly reason: InspectionFailure) {
    super(reason === "busy" ? "Plan output busy" : "Plan output unavailable");
  }
}

export function inspectionFailure(
  phase: InspectionFailure,
  error: unknown,
  initializationLog = "",
): PlanInspectionError {
  const native = error as {
    code?: unknown;
    stderr?: unknown;
    killed?: unknown;
    signal?: unknown;
  } | null;
  if (native?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
    return new PlanInspectionError("output");
  if (native?.killed === true && native.signal === "SIGTERM")
    return new PlanInspectionError("timeout");
  if (native?.signal === "SIGKILL")
    return new PlanInspectionError("terminated");
  if (native?.code === "ENOSPC") return new PlanInspectionError("disk");
  if (native?.code === "EACCES") return new PlanInspectionError("permission");
  const text = `${typeof native?.stderr === "string" ? native.stderr : ""}\n${initializationLog}`;
  const reason = /no space left on device/i.test(text)
    ? "disk"
    : /permission denied/i.test(text)
      ? "permission"
      : /failed to load plugin schemas|failed to obtain provider schema|required plugins are not installed|inconsistent dependency lock|failed to install provider/i.test(
            text,
          )
        ? "providers"
        : /unsupported attribute|unsupported checkable object kind|failed to decode resource|failed to marshal plan to json/i.test(
              text,
            )
          ? "schema"
          : /plan file was created by|different version of (?:OpenTofu|Terraform)/i.test(
                text,
              )
            ? "engine"
            : phase;
  return new PlanInspectionError(reason);
}
