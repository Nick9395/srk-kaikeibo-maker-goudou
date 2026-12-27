import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "..");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

describe("更新処理の方法", () => {
  it("アプリ本体の更新は GET で行わない", () => {
    const files = walk(path.join(srcRoot, "app")).filter((file) => file.endsWith(".tsx") || file.endsWith(".ts"));
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/method=["']get["']/i);
    }

    const actions = readFileSync(path.join(srcRoot, "server/actions.ts"), "utf8");
    expect(actions.startsWith('"use server"')).toBe(true);

    const apiFiles = walk(path.join(srcRoot, "app/api")).filter((file) => file.endsWith("route.ts"));
    const getRoutes = apiFiles.filter((file) => /export (async )?function GET|export const \{[^}]*GET/.test(readFileSync(file, "utf8")));
    expect(getRoutes.map((file) => path.relative(srcRoot, file)).sort()).toEqual([
      "app/api/auth/[...all]/route.ts",
      "app/api/health/route.ts",
    ]);
  });
});
