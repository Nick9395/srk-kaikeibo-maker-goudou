import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("健康診断", () => {
  it("ok だけを返し、顧客データを出さない", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toEqual({ ok: true });
    expect(Object.keys(body)).toEqual(["ok"]);
  });
});
