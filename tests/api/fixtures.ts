import type { Analysis, ReviewInput } from "../../src/lib/models";
export const samples: ReviewInput[] = [
  { language: "python", code: "def add(a, b):\n    return a - b" },
  { language: "javascript", code: "function add(a, b) { return a - b; }" },
  {
    language: "java",
    code: "class Calc { int add(int a,int b) { return a - b; } }",
  },
  { language: "c", code: "int add(int a,int b) { return a - b; }" },
  { language: "cpp", code: "int add(int a,int b) { return a - b; }" },
  {
    language: "typescript",
    code: "function add(a:number, b:number) { return a - b; }",
  },
];
export function sampleAnalysis(code: string): Analysis {
  return {
    score: 62,
    summary: "The addition function performs subtraction.",
    improvedCode: code.replace(" - ", " + "),
    timeComplexity: "O(1)",
    spaceComplexity: "O(1)",
    findings: [
      {
        title: "Incorrect operator",
        severity: "High",
        line: code.includes("\n") ? 2 : 1,
        detail: "The function returns the difference.",
        fix: "Use the addition operator.",
      },
    ],
  };
}
