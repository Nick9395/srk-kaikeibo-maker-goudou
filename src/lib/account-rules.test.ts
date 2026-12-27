import { describe, expect, it } from "vitest";
import { canManageMembers } from "./access";
import { normalizeId, validateLoginId } from "./ids";
import { ROLE_LIMITS, USER_LIMIT } from "./limits";
import { validatePassword } from "./password";

describe("パスワードの境界", () => {
  it("11字は拒否し、12字と24字は通す", () => {
    expect(validatePassword("abcdefghi12")).toBe("パスワードは12〜24字にしてください");
    expect(validatePassword("abcdefghijk1")).toBeNull();
    expect(validatePassword("abcdefghijabcdefghij1234")).toBeNull();
    expect(validatePassword("abcdefghijabcdefghij12345")).toBe("パスワードは12〜24字にしてください");
  });

  it("英字と数字、英字と記号、数字と記号の組み合わせを通す", () => {
    expect(validatePassword("abcdefghijk1")).toBeNull();
    expect(validatePassword("abcdefghijk!")).toBeNull();
    expect(validatePassword("12345678901!")).toBeNull();
  });

  it("空白と全角文字は拒否する", () => {
    expect(validatePassword("abcdefghi 12")).toBe("パスワードに使えない文字があります");
    expect(validatePassword("abcdefghi12あ")).toBe("パスワードに使えない文字があります");
  });
});

describe("企業IDとユーザーID", () => {
  it("8〜24字の小文字と数字だけ通す", () => {
    expect(validateLoginId("abcdefg")).toBe("半角小文字と半角数字で、8〜24字にしてください");
    expect(validateLoginId("abcdefgh")).toBeNull();
    expect(validateLoginId("abcd1234abcd1234abcd1234")).toBeNull();
    expect(validateLoginId("abcd1234abcd1234abcd12345")).toBe(
      "半角小文字と半角数字で、8〜24字にしてください",
    );
    expect(validateLoginId("Abcdefg1")).toBe("半角小文字と半角数字で、8〜24字にしてください");
    expect(validateLoginId("abcdefg-")).toBe("半角小文字と半角数字で、8〜24字にしてください");
  });

  it("前後の空白を除き、大文字を小文字にする", () => {
    expect(normalizeId("  AbCd1234  ")).toBe("abcd1234");
    expect(validateLoginId(normalizeId("  AbCd1234  "))).toBeNull();
  });
});

describe("ユーザー管理の権限と上限", () => {
  it("契約者だけがユーザー管理できる", () => {
    expect(canManageMembers("contractor")).toBe(true);
    expect(canManageMembers("tax_accountant")).toBe(false);
    expect(canManageMembers("staff")).toBe(false);
    expect(canManageMembers("viewer")).toBe(false);
  });

  it("アカウント上限と役割上限を固定する", () => {
    expect(USER_LIMIT).toBe(10);
    expect(ROLE_LIMITS).toEqual({
      contractor: 1,
      tax_accountant: 1,
      staff: 4,
      viewer: 4,
    });
  });
});
