import { describe, expect, it } from "vitest";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AnalysisOutputSchema, AskOutputSchema } from "../src/ai/schemas.js";

/** Walk a JSON schema and collect every keyword used. */
function keywords(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => keywords(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      out.add(k);
      if (k === "properties" && v && typeof v === "object") Object.values(v).forEach((p) => keywords(p, out));
      else keywords(v, out);
    }
  }
  return out;
}

describe("structured output schemas", () => {
  for (const [name, schema] of [
    ["analysis", AnalysisOutputSchema],
    ["ask", AskOutputSchema],
  ] as const) {
    it(`${name}: closed objects, every field required, no numeric range keywords`, () => {
      const fmt = betaZodOutputFormat(schema) as unknown as { type: string; schema: Record<string, unknown> };
      expect(fmt.type).toBe("json_schema");
      const s = fmt.schema;
      expect(s.additionalProperties).toBe(false);
      expect((s.required as string[]).sort()).toEqual(Object.keys(s.properties as object).sort());
      const used = keywords(s);
      for (const bad of ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength"]) expect(used.has(bad)).toBe(false);
    });
  }
});
