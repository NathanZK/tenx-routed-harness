// Decision record v2 (#105): the schema file, and a validator for the JSON-Schema subset the schema uses
// (type, required, properties, enum, items). scripts/collect_run.py has the same subset in Python.
import { readFileSync } from "node:fs";

export const SCHEMA = JSON.parse(readFileSync(new URL("../traces/schema/decision.v2.json", import.meta.url), "utf8"));

const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);

/** Errors, empty when valid. A missing required key and a wrong type are both errors. */
export function validate(value: any, schema: any = SCHEMA, path = "$"): string[] {
  const errors: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: not one of ${schema.enum}`);
  if (schema.type) {
    const k = kind(value), types: string[] = [].concat(schema.type);
    if (!types.includes(k) && !(k === "integer" && types.includes("number"))) { errors.push(`${path}: expected ${types}, got ${k}`); return errors; }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}.${key}: missing`);
    for (const [key, sub] of Object.entries(schema.properties ?? {})) if (key in value) errors.push(...validate(value[key], sub, `${path}.${key}`));
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errors.push(...validate(v, schema.items, `${path}[${i}]`)));
  if (schema === SCHEMA && path === "$" && value && typeof value === "object") { // cross-field rules the subset keywords cannot say
    if (value.usage === null && !(typeof value.usage_missing_reason === "string" && value.usage_missing_reason)) errors.push("$.usage_missing_reason: required when usage is null");
    if (value.outcome === null && value.infra_failure !== true) errors.push("$.infra_failure: must be true when outcome is null");
  }
  return errors;
}
