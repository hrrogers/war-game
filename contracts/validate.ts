// Checks messages against the subset of JSON Schema that this project uses.
import { readFileSync } from "node:fs";

export type Schema = {
  title?: string;
  type?: "object" | "array" | "string" | "integer" | "number" | "boolean";
  const?: string | number;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
};

export type MessageName = "BattleStart" | "WarEvent" | "BattleCheckpoint" | "BattleResult"
  | "PlayerOrder" | "PlayerAirStrike" | "PlayerAdvance";

export function loadSchema(name: MessageName): Schema {
  return JSON.parse(readFileSync(new URL(`./schemas/${name}.json`, import.meta.url), "utf8")) as Schema;
}

/** Returns a list of problems. An empty list means the value is valid. */
export function validate(schema: Schema, value: unknown, path = "message"): string[] {
  if (schema.const !== undefined && value !== schema.const) return [`${path} must be ${schema.const}`];
  if (schema.enum && !schema.enum.includes(value as string)) return [`${path} must be one of ${schema.enum.join(", ")}`];

  switch (schema.type) {
    case "string":
      if (typeof value !== "string") return [`${path} must be text`];
      return value.length < (schema.minLength ?? 0) ? [`${path} is too short`] : [];
    case "boolean":
      return typeof value === "boolean" ? [] : [`${path} must be true or false`];
    case "integer":
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return [`${path} must be a number`];
      if (schema.type === "integer" && !Number.isInteger(value)) return [`${path} must be a whole number`];
      if (schema.minimum !== undefined && value < schema.minimum) return [`${path} must be at least ${schema.minimum}`];
      if (schema.maximum !== undefined && value > schema.maximum) return [`${path} must be at most ${schema.maximum}`];
      return [];
    case "array": {
      const { items } = schema;
      if (!Array.isArray(value)) return [`${path} must be a list`];
      return items ? value.flatMap((item, i) => validate(items, item, `${path}[${i}]`)) : [];
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return [`${path} must be an object`];
      const record = value as Record<string, unknown>;
      const known = schema.properties ?? {};
      const problems = (schema.required ?? []).filter((k) => !Object.hasOwn(record, k)).map((k) => `${path}.${k} is missing`);
      for (const [key, item] of Object.entries(record)) {
        const child = Object.hasOwn(known, key) ? known[key] : undefined;
        if (child) problems.push(...validate(child, item, `${path}.${key}`));
        else if (schema.additionalProperties === false) problems.push(`${path}.${key} is not allowed`);
      }
      return problems;
    }
    default:
      return [`${path} uses an unsupported rule`];
  }
}
