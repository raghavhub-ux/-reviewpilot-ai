import { z } from "zod";
import { languages, severities, type Analysis, type Language } from "./models";
export const MAX_CHARS = 50_000;
export const MAX_LINES = 2_000;
export function lineCount(code: string) {
  return code.split(/\r\n?|\n/).length;
}
export function exceedsLimit(code: string) {
  return code.length > MAX_CHARS || lineCount(code) > MAX_LINES;
}

export const requestSchema = z.strictObject({
  file: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\p{Cc}]+$/u),
  language: z.enum(Object.keys(languages) as [Language, ...Language[]]),
  code: z
    .string()
    .refine(
      (code) =>
        !!code.trim() &&
        !code.includes("\0") &&
        code.isWellFormed() &&
        !exceedsLimit(code),
    ),
});
const text = (limit: number) =>
  z
    .string()
    .max(limit)
    .refine((value) => !!value.trim());
export function analysisSchema(lines: number) {
  return z.strictObject({
    score: z.number().int().min(0).max(100),
    summary: text(3000),
    findings: z
      .array(
        z.strictObject({
          severity: z.enum(severities),
          line: z.number().int().min(1).max(lines).nullable(),
          title: text(180),
          detail: text(2500),
          fix: text(2500),
        }),
      )
      .max(30),
    timeComplexity: text(800).nullable(),
    spaceComplexity: text(800).nullable(),
    improvedCode: text(80000),
  }) satisfies z.ZodType<Analysis>;
}
export function responseSchema(lines: number) {
  return analysisSchema(lines).extend({
    contextStatus: z
      .enum(["used", "unavailable", "empty", "outdated"])
      .optional(),
    id: z.uuid(),
    created: z.number().int().positive(),
    source: z.literal("gemini"),
    model: z.string().min(1).max(100),
  });
}
