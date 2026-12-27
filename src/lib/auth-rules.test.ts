import { describe, expect, it } from "vitest";
import { canAccessBusiness, assertSameCompany, nextPathAfterLogin } from "./access";
import { emailsMatch } from "./ids";
import {
  ACCOUNT_FAIL_LIMIT,
  ACCOUNT_LOCK_MS,
  CODE_FAIL_LIMIT,
  CODE_LOCK_MS,
  CODE_TTL_MS,
  INVITE_TTL_MS,
  IP_FAIL_LIMIT,
  OPERATOR_SESSION_MS,
  RESET_TTL_MS,
  isExpired,
  isLocked,
  nextLockUntil,
  operatorSessionExpired,
  sessionExpired,
  shouldBlockIp,
} from "./limits";
import { LOGIN_FAILED } from "./messages";
import { validatePassword } from "./password";

describe("パスワード規則", () => {
  it("12〜24字で、英字と数字を含めば通る", () => {
    expect(validatePassword("abcdefghijk1")).toBeNull();
  });

  it("許可した記号を使える", () => {
    expect(validatePassword("abcdefghi12!")).toBeNull();
  });

  it("許可していない記号は拒否する", () => {
    expect(validatePassword("abcdefghi12~")).toBe("パスワードに使えない文字があります");
  });

  it("1種類だけでは拒否する", () => {
    expect(validatePassword("abcdefghijkl")).toBe(
      "英字、数字、記号のうち2種類以上を使ってください",
    );
  });
});

describe("招待", () => {
  it("招待メールと登録メールの不一致を検出する", () => {
    expect(emailsMatch("Owner@Example.com", "other@example.com")).toBe(false);
    expect(emailsMatch("Owner@Example.com", "owner@example.com")).toBe(true);
  });
});

describe("ログイン失敗", () => {
  it("失敗理由を分けない", () => {
    expect(LOGIN_FAILED).toBe("ログインできません");
  });
});

describe("認証コード", () => {
  it("期限切れを拒否する", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(isExpired(new Date("2026-12-26T23:59:59Z"), now)).toBe(true);
    expect(isExpired(new Date("2026-12-27T00:10:00Z"), now)).toBe(false);
  });
});

describe("ログイン後の遷移", () => {
  it("二段階認証が未設定でもユーザーページへ進む", () => {
    expect(
      nextPathAfterLogin({
        role: "contractor",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: "aaaa@aaaa.aaaa",
        email: "aaaa@aaaa.aaaa",
      }),
    ).toBe("/");
  });

  it("初回のパスワード変更が必要なときだけ、変更画面へ進む", () => {
    expect(
      nextPathAfterLogin({
        role: "staff",
        isActive: true,
        mustChangePassword: true,
        twoFactorEnabled: false,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe("/password/change");
  });
});

describe("二段階認証の門", () => {
  it("契約者は二段階認証前に業務へ入れない", () => {
    expect(
      canAccessBusiness({
        role: "contractor",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: "owner@example.com",
        email: "owner@example.com",
      }),
    ).toBe(false);
  });

  it("税理士は二段階認証前に業務へ入れない", () => {
    expect(
      canAccessBusiness({
        role: "tax_accountant",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: "tax@example.com",
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(false);
  });

  it("担当者は任意のため、未設定でも業務へ入れる", () => {
    expect(
      canAccessBusiness({
        role: "staff",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(true);
  });

  it("閲覧者は任意のため、未設定でも業務へ入れる", () => {
    expect(
      canAccessBusiness({
        role: "viewer",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(true);
  });

  it("無効なユーザーは業務へ入れない", () => {
    expect(
      canAccessBusiness({
        role: "staff",
        isActive: false,
        mustChangePassword: false,
        twoFactorEnabled: false,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(false);
  });

  it("初回パスワード未変更のメンバーは業務へ入れない", () => {
    expect(
      canAccessBusiness({
        role: "staff",
        isActive: true,
        mustChangePassword: true,
        twoFactorEnabled: false,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(false);
  });

  it("二段階認証を使う人は、メール未登録なら業務へ入れない", () => {
    expect(
      canAccessBusiness({
        role: "tax_accountant",
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: true,
        contactEmail: null,
        email: "member.x.y@kaikeibo.invalid",
      }),
    ).toBe(false);
  });
});

describe("ロック", () => {
  it("7回失敗でアカウントをロックする", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(nextLockUntil(ACCOUNT_FAIL_LIMIT - 1, ACCOUNT_FAIL_LIMIT, 15 * 60 * 1000, now)).toBeNull();
    expect(nextLockUntil(ACCOUNT_FAIL_LIMIT, ACCOUNT_FAIL_LIMIT, 15 * 60 * 1000, now)?.toISOString()).toBe(
      "2026-12-27T00:15:00.000Z",
    );
  });

  it("同じ接続元の20回失敗で止める", () => {
    expect(shouldBlockIp(IP_FAIL_LIMIT - 1)).toBe(false);
    expect(shouldBlockIp(IP_FAIL_LIMIT)).toBe(true);
  });

  it("ロック中だけ拒否し、15分後は解除する", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(isLocked(new Date("2026-12-27T00:15:00Z"), now)).toBe(true);
    expect(isLocked(new Date("2026-12-27T00:00:00Z"), now)).toBe(false);
    expect(ACCOUNT_LOCK_MS).toBe(15 * 60 * 1000);
  });

  it("認証コードは7回失敗で15分禁止する", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(nextLockUntil(CODE_FAIL_LIMIT - 1, CODE_FAIL_LIMIT, CODE_LOCK_MS, now)).toBeNull();
    expect(nextLockUntil(CODE_FAIL_LIMIT, CODE_FAIL_LIMIT, CODE_LOCK_MS, now)?.toISOString()).toBe(
      "2026-12-27T00:15:00.000Z",
    );
  });
});

describe("会社分離", () => {
  it("他社の company_id を拒否する", () => {
    expect(assertSameCompany("company-a", "company-b")).toBe(false);
    expect(assertSameCompany("company-a", "company-a")).toBe(true);
  });
});

describe("セッション期限", () => {
  it("無操作8時間と最長12時間で切る", () => {
    const createdAt = new Date("2026-12-27T00:00:00Z");
    expect(
      sessionExpired({
        createdAt,
        lastActiveAt: new Date("2026-12-27T07:59:00Z"),
        now: new Date("2026-12-27T08:00:00Z"),
      }),
    ).toBe(false);
    expect(
      sessionExpired({
        createdAt,
        lastActiveAt: new Date("2026-12-27T00:00:00Z"),
        now: new Date("2026-12-27T08:00:00Z"),
      }),
    ).toBe(true);
    expect(
      sessionExpired({
        createdAt,
        lastActiveAt: new Date("2026-12-27T11:00:00Z"),
        now: new Date("2026-12-27T12:00:00Z"),
      }),
    ).toBe(true);
  });

  it("運営セッションは4時間で切る", () => {
    const expiresAt = new Date("2026-12-27T04:00:00Z");
    expect(OPERATOR_SESSION_MS).toBe(4 * 60 * 60 * 1000);
    expect(operatorSessionExpired(expiresAt, new Date("2026-12-27T03:59:59Z"))).toBe(false);
    expect(operatorSessionExpired(expiresAt, new Date("2026-12-27T04:00:00Z"))).toBe(true);
  });
});

describe("招待と再設定と認証コードの期限", () => {
  it("招待は2週間、再設定は1時間、認証コードは10分で切れる", () => {
    const issuedAt = new Date("2026-12-27T00:00:00Z");
    expect(INVITE_TTL_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(RESET_TTL_MS).toBe(60 * 60 * 1000);
    expect(CODE_TTL_MS).toBe(10 * 60 * 1000);
    expect(isExpired(new Date(issuedAt.getTime() + INVITE_TTL_MS), new Date(issuedAt.getTime() + INVITE_TTL_MS))).toBe(
      true,
    );
    expect(isExpired(new Date(issuedAt.getTime() + RESET_TTL_MS), new Date(issuedAt.getTime() + RESET_TTL_MS - 1))).toBe(
      false,
    );
    expect(isExpired(new Date(issuedAt.getTime() + CODE_TTL_MS), new Date(issuedAt.getTime() + CODE_TTL_MS))).toBe(true);
  });
});
