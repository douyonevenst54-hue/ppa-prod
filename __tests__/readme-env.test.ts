import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Keeps the README's table in step with every process.env.NAME in src/ and
// every env("NAME") in the Prisma schema.
const root = process.cwd();

const read = new Set<string>();
for (const path of readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })) {
  if (!/\.tsx?$/.test(path)) continue;
  // Comments mention variables that aren't real, such as process.env.X.
  const code = readFileSync(join(root, "src", path), "utf8").replace(/^\s*(\/\/|\/?\*).*$/gm, "");
  for (const [, name] of code.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) read.add(name);
}
const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
for (const [, name] of schema.matchAll(/\benv\("([A-Z0-9_]+)"\)/g)) read.add(name);
read.delete("NODE_ENV");

const listed = [...readFileSync(join(root, "README.md"), "utf8").matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gm)].map(
  ([, name]) => name,
);

describe("README environment variables", () => {
  it("lists exactly the variables the app reads", () => {
    expect(listed).toContain("DATABASE_URL");
    expect([...listed].sort()).toEqual([...read].sort());
  });
});
