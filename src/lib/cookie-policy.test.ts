import { describe, expect, it } from "vitest";
import { operatorCookieName, sessionCookiePolicy } from "./cookie-policy";

describe("セッション cookie", () => {
  it("開発では HttpOnly、SameSite=Lax、Path=/、Domain なしにする", () => {
    const policy = sessionCookiePolicy(false);
    expect(policy).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      prefix: "kaikeibo",
    });
    expect(policy).not.toHaveProperty("domain");
    expect(operatorCookieName(false)).toBe("kaikeibo.operator_session");
  });

  it("本番では Secure と __Host- 付きの名前にする", () => {
    const policy = sessionCookiePolicy(true);
    expect(policy.secure).toBe(true);
    expect(policy.prefix.startsWith("__Host-")).toBe(true);
    expect(policy.httpOnly).toBe(true);
    expect(policy.sameSite).toBe("lax");
    expect(policy.path).toBe("/");
    expect(policy).not.toHaveProperty("domain");
    expect(operatorCookieName(true)).toBe("__Host-kaikeibo.operator_session");
  });

  it("開発の認証設定が cookie 条件を使う", async () => {
    const { auth } = await import("./auth");
    const policy = sessionCookiePolicy(false);
    expect(auth.options.advanced?.cookiePrefix).toBe(policy.prefix);
    expect(auth.options.advanced?.defaultCookieAttributes).toMatchObject({
      httpOnly: policy.httpOnly,
      sameSite: policy.sameSite,
      path: policy.path,
      secure: policy.secure,
    });
    expect(auth.options.advanced?.defaultCookieAttributes).not.toHaveProperty("domain");
    expect(auth.options.advanced).not.toHaveProperty("crossSubDomainCookies");
  });
});
