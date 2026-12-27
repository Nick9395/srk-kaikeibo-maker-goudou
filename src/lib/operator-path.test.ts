import { afterEach, describe, expect, it } from "vitest";
import { operatorPath, operatorUrl } from "./operator-path";

const original = process.env.OPERATOR_PATH;

afterEach(() => {
  if (original === undefined) {
    delete process.env.OPERATOR_PATH;
  } else {
    process.env.OPERATOR_PATH = original;
  }
});

describe("運営パス", () => {
  it("先頭が / のパスを使う", () => {
    process.env.OPERATOR_PATH = "/op";
    expect(operatorPath()).toBe("/op");
    expect(operatorUrl("sent=1")).toBe("/op?sent=1");
  });

  it("古い /operator は使わない", () => {
    process.env.OPERATOR_PATH = "/operator";
    expect(operatorPath()).toBeNull();
  });

  it("未設定ならパスを返さない", () => {
    delete process.env.OPERATOR_PATH;
    expect(operatorPath()).toBeNull();
    expect(operatorUrl()).toBe("/");
  });
});
