import type {
  Language,
  PullRequest,
  Repo,
  Report,
  Snippet,
} from "@/lib/models";
import { checkSnippet } from "./checks";
export const sample: Snippet = {
  repo: "acme/platform",
  file: "auth.ts",
  language: "typescript",
  code: `import { sign } from 'jsonwebtoken'
import { db } from './database'

const secret = 'demo-secret'

export async function login(user: any) {
  const account = await db.find(user.id)
  if (!account) return null

  console.log('Authenticated', account.id)
  return sign({ id: account.id }, secret)
}`,
};
export const examples: Record<Language, string> = {
  c: '#include <stdio.h>\n\nint main(void) {\n  // TODO check the result\n  printf("Hello");\n  return 0;\n}',
  cpp: '#include <iostream>\n\nint main() {\n  // TODO read a name\n  std::cout << "Hello";\n}',
  typescript: sample.code,
  javascript:
    "export function total(items) {\n  var sum = 0\n  for (const item of items) sum += item.price\n  console.log(sum)\n  return sum\n}",
  python:
    'def load_orders(client):\n    api_key = "demo-key"\n    orders = client.fetch(api_key)\n    print(orders)\n    return orders',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello")\n}',
  java: 'class App {\n  public static void main(String[] args) {\n    System.out.println("Ready");\n  }\n}',
  rust: 'fn main() {\n    // TODO handle arguments\n    println!("Ready");\n}',
};
export const repos: Repo[] = [
  { name: sample.repo, language: "typescript", enabled: true },
  { name: "acme/payments", language: "python", enabled: true },
  { name: "acme/web", language: "javascript", enabled: true },
  { name: "acme/cli", language: "go", enabled: true },
];
const sources: Snippet[] = [
  sample,
  ...repos.slice(1).map(({ name, language }, i) => ({
    repo: name,
    file: ["orders.py", "cart.js", "main.go"][i],
    language,
    code: examples[language],
  })),
];
export const pulls: PullRequest[] = sources.map((source, i) => ({
  source,
  repo: source.repo,
  id: 248 - i * 7,
  title: [
    "Add token-based authentication",
    "Fetch orders from the billing API",
    "Calculate shopping cart totals",
    "Bootstrap the command line tool",
  ][i],
  author: ["Maya Chen", "Sam Rivera", "Alex Morgan", "Jamie Lee"][i],
  branch: ["feat/auth", "feat/orders", "fix/totals", "feat/init"][i],
  status: i < 3 ? "Open" : "Merged",
}));
export function seedHistory(now: number): Report[] {
  return [
    0, 0, 1, 2, 2, 2, 4, 5, 5, 6, 7, 8, 8, 9, 12, 14, 14, 16, 18, 19, 21, 23,
    25, 25, 28,
  ].map((days, i) => {
    const source = sources[i % 4];
    const clean = i > 3 && i % 3 === 0;
    const input = clean
      ? {
          ...source,
          code: [
            "export function userId(user: { id: string }) {\n  return user.id\n}",
            "def load_orders(client, key):\n    return client.fetch(key)",
            "export function total(items) {\n  return items.reduce((sum, item) => sum + item.price, 0)\n}",
            "package main\n\nfunc main() {}",
          ][i % 4],
        }
      : source;
    return {
      ...input,
      id: "demo-" + i,
      source: "demo",
      created: now - 86400000 * days - ((i % 4) + 1) * 900000,
      ...checkSnippet(input),
    };
  });
}
