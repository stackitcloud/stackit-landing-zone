import { deploymentStage } from "./stages.mjs";

export function scalingBounds(component, env = process.env) {
  if (!["api", "ui"].includes(component)) throw new Error("Unknown component");
  const stage = deploymentStage(env.LZC_ENVIRONMENT ?? "lzc-dev");
  const prod = stage.name === "lzc-prod";
  function count(key, fallback) {
    const value =
      env[`LZC_${component.toUpperCase()}_${key}_INSTANCES`] ||
      String(fallback);
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
      throw new Error(`Invalid ${component} ${key}`);
    return Number(value);
  }
  const min = count("MIN", prod && component === "ui" ? 2 : stage.appInstances);
  const max = count("MAX", prod ? 6 : 4);
  if (max < min || (prod && min < 2))
    throw new Error(`Invalid ${component} autoscaling limits`);
  return { min, max };
}

export function scalingPolicy({ min, max }) {
  return {
    default_policy: {
      instance_min_count: min,
      instance_max_count: max,
      scaling_rules: [
        {
          metric_type: "cpu",
          threshold: 70,
          operator: ">=",
          adjustment: "+1",
          breach_duration_secs: 120,
          cool_down_secs: 120,
        },
        {
          metric_type: "cpu",
          threshold: 25,
          operator: "<",
          adjustment: "-1",
          breach_duration_secs: 300,
          cool_down_secs: 300,
        },
      ],
    },
  };
}
