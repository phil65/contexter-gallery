/** Extracts parameter and structure metadata from a formcad `.cad.json` recipe. */
import type { CadDetails, CadParam } from "./schema.ts";

interface RawRecipe {
  name?: string;
  params?: Record<string, unknown>;
  paramMeta?: Record<string, Record<string, unknown>>;
  components?: Record<string, unknown>;
  steps?: unknown[];
}

export function parseCadDetails(sourceText: string): CadDetails {
  const recipe = JSON.parse(sourceText) as RawRecipe;
  const values = recipe.params ?? {};
  const metaMap = recipe.paramMeta ?? {};

  const params: CadParam[] = Object.entries(metaMap).map(([name, meta]) => {
    const value = values[name];
    const param: CadParam = { name };
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
      param.default = value;
    }
    for (const key of ["min", "max", "step"] as const) {
      if (typeof meta[key] === "number") param[key] = meta[key];
    }
    if (meta.integer === true) param.integer = true;
    if (typeof meta.label === "string") param.label = meta.label;
    if (typeof meta.group === "string") param.group = meta.group;
    return param;
  });

  // Include plain params without paramMeta if none had meta
  if (params.length === 0) {
    for (const [name, value] of Object.entries(values)) {
      if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
        params.push({ name, default: value });
      }
    }
  }

  return {
    params,
    components: Object.keys(recipe.components ?? {}).length,
    steps: Array.isArray(recipe.steps) ? recipe.steps.length : 0,
    hasMotion: Object.hasOwn(values, "motion") || Object.hasOwn(metaMap, "motion"),
  };
}
