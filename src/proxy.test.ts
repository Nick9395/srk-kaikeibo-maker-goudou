import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const original = process.env.OPERATOR_PATH;

afterEach(() => {
  if (original === undefined) {
    delete process.env.OPERATOR_PATH;
  } else {
    process.env.OPERATOR_PATH = original;
  }
});

function request(path: string) {
  return new NextRequest(`http://localhost:3000${path}`);
}

describe("古い運営パス", () => {
  it("/operator と配下は 404 にする", () => {
    process.env.OPERATOR_PATH = "/op";
    expect(proxy(request("/operator")).status).toBe(404);
    expect(proxy(request("/operator/invite")).status).toBe(404);
  });
});
