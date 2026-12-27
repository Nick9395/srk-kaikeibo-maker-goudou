import { beforeEach, describe, expect, it, vi } from "vitest";
import { GENERIC_ERROR } from "./messages";

const headerStore = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  headers: async () => {
    const headers = new Headers();
    for (const [key, value] of headerStore) {
      headers.set(key, value);
    }
    return headers;
  },
}));

describe("更新処理の Origin 確認", () => {
  beforeEach(() => {
    headerStore.clear();
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
  });

  it("同じ Origin は通す", async () => {
    headerStore.set("origin", "http://localhost:3000");
    const { assertSameOrigin } = await import("./request");
    await expect(assertSameOrigin()).resolves.toBeUndefined();
  });

  it("別 Origin は拒否する", async () => {
    headerStore.set("origin", "http://evil.example");
    const { assertSameOrigin } = await import("./request");
    await expect(assertSameOrigin()).rejects.toThrow(GENERIC_ERROR);
  });
});
