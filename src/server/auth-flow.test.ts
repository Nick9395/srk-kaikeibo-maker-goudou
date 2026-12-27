import { and, eq, gte, inArray, ne } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import {
  authThrottle,
  company,
  invitation,
  ipBlock,
  loginFailure,
  monitorLog,
  operatorCode,
  operatorSession,
  passwordReset,
  session,
  user,
  verification,
} from "@/db/schema";
import { createId, createToken, hashToken } from "@/lib/crypto";
import { memberAuthEmail } from "@/lib/ids";
import {
  ACCOUNT_LOCK_MS,
  CODE_TTL_MS,
  INVITE_TTL_MS,
  IP_BLOCK_MS,
  OPERATOR_SESSION_MS,
  RESET_TTL_MS,
} from "@/lib/limits";
import {
  AUTH_FAILED,
  CODE_EXPIRED,
  INVITE_EMAIL_MISMATCH,
  INVITE_INVALID,
  LOGIN_FAILED,
} from "@/lib/messages";
import { createCredentialUser } from "@/lib/users";

const headerStore = vi.hoisted(() => new Map<string, string>());
const cookieStore = vi.hoisted(() => new Map<string, { value: string; options?: Record<string, unknown> }>());
const sentMails = vi.hoisted(() => [] as string[]);

vi.mock("next/headers", () => ({
  headers: async () => {
    const headers = new Headers();
    for (const [key, value] of headerStore) {
      headers.set(key, value);
    }
    return headers;
  },
  cookies: async () => ({
    get: (name: string) => {
      const found = cookieStore.get(name);
      return found?.value ? { name, value: found.value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      cookieStore.set(name, { value, options });
    },
    delete: (name: string) => {
      cookieStore.delete(name);
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

vi.mock("@/lib/mail", () => ({
  sendMail: async (_to: string, _subject: string, text: string) => {
    sentMails.push(text);
  },
}));

const PASSWORD = "abcdefghijk1";
const OTHER_PASSWORD = "bbbbbbbbbbb2";
const startedAt = new Date();
const companyIds: string[] = [];
const invitationIds: string[] = [];
const operatorCodeIds: string[] = [];
const operatorSessionIds: string[] = [];
const testIps: string[] = [];

function origin() {
  return process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
}

function prepareRequest(ip: string) {
  headerStore.clear();
  cookieStore.clear();
  headerStore.set("origin", origin());
  headerStore.set("x-forwarded-for", ip);
  if (!testIps.includes(ip)) {
    testIps.push(ip);
  }
}

async function redirectOf(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("REDIRECT:")) {
      return error.message.slice("REDIRECT:".length);
    }
    throw error;
  }
  throw new Error("redirect されませんでした");
}

function errorOf(url: string) {
  return new URL(url, "http://localhost").searchParams.get("error");
}

function cookiePairs(setCookie: string | null) {
  return (setCookie ?? "")
    .split(/,(?=\s*[^;=]+=)/)
    .map((part) => part.trim())
    .filter(Boolean);
}

async function createCompany(code: string) {
  const id = createId();
  await db.insert(company).values({ id, code, name: "" });
  companyIds.push(id);
  return id;
}

async function createContractor(input?: {
  twoFactorEnabled?: boolean;
  isActive?: boolean;
}) {
  const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
  const email = `vitest-${createId()}@example.com`;
  const userId = await createCredentialUser({
    name: "試験契約者",
    email,
    password: PASSWORD,
    role: "contractor",
    companyId,
    contactEmail: email,
    mustChangePassword: false,
    emailVerified: true,
  });
  if (input?.twoFactorEnabled || input?.isActive === false) {
    await db
      .update(user)
      .set({
        twoFactorEnabled: input.twoFactorEnabled ?? false,
        twoFactorMethod: input.twoFactorEnabled ? "email" : null,
        isActive: input.isActive ?? true,
      })
      .where(eq(user.id, userId));
  }
  return { companyId, email, userId };
}

async function createMember(input: {
  companyId: string;
  loginId: string;
  role: "tax_accountant" | "staff" | "viewer";
  password?: string;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  contactEmail?: string | null;
}) {
  const userId = await createCredentialUser({
    name: input.loginId,
    email: memberAuthEmail(input.companyId, input.loginId),
    password: input.password ?? PASSWORD,
    role: input.role,
    companyId: input.companyId,
    loginId: input.loginId,
    contactEmail: input.contactEmail ?? null,
    mustChangePassword: input.mustChangePassword ?? false,
    emailVerified: false,
  });
  if (input.twoFactorEnabled) {
    await db
      .update(user)
      .set({ twoFactorEnabled: true, twoFactorMethod: "email" })
      .where(eq(user.id, userId));
  }
  return userId;
}

async function signInCookie(email: string, password: string) {
  const { auth } = await import("@/lib/auth");
  const result = await auth.api.signInEmail({
    body: { email, password },
    headers: new Headers({ origin: origin() }),
    returnHeaders: true,
  });
  const sessionCookie = cookiePairs(result.headers.get("set-cookie")).find((part) =>
    part.startsWith("kaikeibo.session_token="),
  );
  if (!sessionCookie || sessionCookie.endsWith("=")) {
    throw new Error("セッション cookie がありません");
  }
  headerStore.set("cookie", sessionCookie);
  return { result, sessionCookie, setCookie: result.headers.get("set-cookie") ?? "" };
}

async function sessionCount(userId: string) {
  const rows = await db.select().from(session).where(eq(session.userId, userId));
  return rows.length;
}

beforeEach(() => {
  sentMails.length = 0;
});

afterAll(async () => {
  if (companyIds.length > 0) {
    const users = await db.select({ id: user.id }).from(user).where(inArray(user.companyId, companyIds));
    const userIds = users.map((row) => row.id);
    if (userIds.length > 0) {
      await db.delete(passwordReset).where(inArray(passwordReset.userId, userIds));
      await db.delete(user).where(inArray(user.id, userIds));
    }
    await db.delete(company).where(inArray(company.id, companyIds));
  }
  if (invitationIds.length > 0) {
    await db.delete(invitation).where(inArray(invitation.id, invitationIds));
  }
  if (operatorCodeIds.length > 0) {
    await db.delete(operatorCode).where(inArray(operatorCode.id, operatorCodeIds));
  }
  if (operatorSessionIds.length > 0) {
    await db.delete(operatorSession).where(inArray(operatorSession.id, operatorSessionIds));
  }
  if (testIps.length > 0) {
    await db.delete(loginFailure).where(inArray(loginFailure.ip, testIps));
    await db.delete(ipBlock).where(inArray(ipBlock.ip, testIps));
    await db.delete(monitorLog).where(inArray(monitorLog.ip, testIps));
  }
  await db
    .delete(authThrottle)
    .where(and(gte(authThrottle.updatedAt, startedAt), ne(authThrottle.subject, "operator")));
  await db.delete(verification).where(gte(verification.createdAt, startedAt));
  await closeDb();
});

describe("セッション cookie の発行", () => {
  it("開発の cookie は HttpOnly、SameSite=Lax、Path=/、Domain なし", async () => {
    prepareRequest("203.0.113.21");
    const contractor = await createContractor();
    const { setCookie } = await signInCookie(contractor.email, PASSWORD);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).not.toContain("Domain=");
    expect(setCookie).not.toContain("Secure");
    expect(setCookie.startsWith("kaikeibo.session_token=")).toBe(true);
  });
});

describe("ログイン後の遷移と業務の門", () => {
  it("二段階認証が未設定でもユーザーページへ進む", async () => {
    prepareRequest("203.0.113.22");
    const contractor = await createContractor();
    const { contractorLoginAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", contractor.email);
    form.set("password", PASSWORD);
    expect(await redirectOf(() => contractorLoginAction(form))).toBe("/");
  });

  it("契約者は二段階認証前に業務処理へ入れない", async () => {
    prepareRequest("203.0.113.23");
    const contractor = await createContractor();
    await signInCookie(contractor.email, PASSWORD);
    const { requireReadyUser } = await import("@/lib/current");
    expect(await redirectOf(() => requireReadyUser())).toBe("/");
  });

  it("税理士は二段階認証前に業務処理へ入れない", async () => {
    prepareRequest("203.0.113.24");
    const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
    await createMember({
      companyId,
      loginId: "taxuser01",
      role: "tax_accountant",
      contactEmail: "tax-vitest@example.com",
    });
    await signInCookie(memberAuthEmail(companyId, "taxuser01"), PASSWORD);
    const { requireReadyUser } = await import("@/lib/current");
    expect(await redirectOf(() => requireReadyUser())).toBe("/");
  });

  it("担当者と閲覧者は二段階認証なしで業務処理へ入れる", async () => {
    prepareRequest("203.0.113.25");
    const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
    await createMember({ companyId, loginId: "staffuser1", role: "staff" });
    await createMember({ companyId, loginId: "viewuser01", role: "viewer" });
    const { requireReadyUser } = await import("@/lib/current");

    await signInCookie(memberAuthEmail(companyId, "staffuser1"), PASSWORD);
    await expect(requireReadyUser()).resolves.toMatchObject({ role: "staff" });

    await signInCookie(memberAuthEmail(companyId, "viewuser01"), PASSWORD);
    await expect(requireReadyUser()).resolves.toMatchObject({ role: "viewer" });
  });

  it("初回パスワード未変更のメンバーは業務処理へ入れない", async () => {
    prepareRequest("203.0.113.26");
    const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
    await createMember({
      companyId,
      loginId: "staffuser2",
      role: "staff",
      mustChangePassword: true,
    });
    await signInCookie(memberAuthEmail(companyId, "staffuser2"), PASSWORD);
    const { requireReadyUser } = await import("@/lib/current");
    expect(await redirectOf(() => requireReadyUser())).toBe("/password/change");
  });

  it("無効なユーザーはログイン状態を保てない", async () => {
    prepareRequest("203.0.113.27");
    const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
    const userId = await createMember({ companyId, loginId: "staffuser3", role: "staff" });
    await signInCookie(memberAuthEmail(companyId, "staffuser3"), PASSWORD);
    await db.update(user).set({ isActive: false }).where(eq(user.id, userId));
    const { getCurrentUser } = await import("@/lib/current");
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("二段階認証済みでもメール未登録なら業務処理へ入れない", async () => {
    prepareRequest("203.0.113.28");
    const companyId = await createCompany(`vt${createId().slice(0, 10)}`);
    const userId = await createMember({
      companyId,
      loginId: "taxuser02",
      role: "tax_accountant",
      contactEmail: "tax-vitest@example.com",
    });
    await signInCookie(memberAuthEmail(companyId, "taxuser02"), PASSWORD);
    await db
      .update(user)
      .set({ twoFactorEnabled: true, twoFactorMethod: "email", contactEmail: null })
      .where(eq(user.id, userId));
    const { requireReadyUser } = await import("@/lib/current");
    expect(await redirectOf(() => requireReadyUser())).toBe("/");
  });
});

describe("ログイン失敗", () => {
  it("存在しない利用者、パスワード違い、ロック中、無効化で表示を分けない", async () => {
    prepareRequest("203.0.113.29");
    const contractor = await createContractor();
    const { contractorLoginAction } = await import("@/server/actions");

    const unknown = new FormData();
    unknown.set("email", `missing-${createId()}@example.com`);
    unknown.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => contractorLoginAction(unknown)))).toBe(LOGIN_FAILED);

    const wrong = new FormData();
    wrong.set("email", contractor.email);
    wrong.set("password", "wrong-password1");
    expect(errorOf(await redirectOf(() => contractorLoginAction(wrong)))).toBe(LOGIN_FAILED);

    await db
      .update(user)
      .set({ lockedUntil: new Date(Date.now() + ACCOUNT_LOCK_MS), failedLoginCount: 7 })
      .where(eq(user.id, contractor.userId));
    const locked = new FormData();
    locked.set("email", contractor.email);
    locked.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => contractorLoginAction(locked)))).toBe(LOGIN_FAILED);

    await db
      .update(user)
      .set({ lockedUntil: null, failedLoginCount: 0, isActive: false })
      .where(eq(user.id, contractor.userId));
    const inactive = new FormData();
    inactive.set("email", contractor.email);
    inactive.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => contractorLoginAction(inactive)))).toBe(LOGIN_FAILED);
  });

  it("7回失敗で15分ロックし、ロック中は正しいパスワードでも入れない", async () => {
    prepareRequest("203.0.113.30");
    const contractor = await createContractor();
    const { contractorLoginAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", contractor.email);
    form.set("password", "wrong-password1");

    for (let index = 0; index < 7; index += 1) {
      expect(errorOf(await redirectOf(() => contractorLoginAction(form)))).toBe(LOGIN_FAILED);
    }

    const [locked] = await db.select().from(user).where(eq(user.id, contractor.userId)).limit(1);
    expect(locked?.failedLoginCount).toBe(7);
    expect(locked?.lockedUntil).toBeTruthy();
    const remain = (locked?.lockedUntil?.getTime() ?? 0) - Date.now();
    expect(remain).toBeGreaterThan(ACCOUNT_LOCK_MS - 10_000);
    expect(remain).toBeLessThanOrEqual(ACCOUNT_LOCK_MS);

    const ok = new FormData();
    ok.set("email", contractor.email);
    ok.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => contractorLoginAction(ok)))).toBe(LOGIN_FAILED);
  });

  it("同じ接続元の20回失敗で15分止め、表示は分けない", async () => {
    prepareRequest("203.0.113.31");
    const contractor = await createContractor();
    const { contractorLoginAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", `missing-${createId()}@example.com`);
    form.set("password", PASSWORD);

    for (let index = 0; index < 20; index += 1) {
      expect(errorOf(await redirectOf(() => contractorLoginAction(form)))).toBe(LOGIN_FAILED);
    }

    const [blocked] = await db.select().from(ipBlock).where(eq(ipBlock.ip, "203.0.113.31")).limit(1);
    expect(blocked).toBeTruthy();
    const remain = (blocked?.blockedUntil.getTime() ?? 0) - Date.now();
    expect(remain).toBeGreaterThan(IP_BLOCK_MS - 10_000);
    expect(remain).toBeLessThanOrEqual(IP_BLOCK_MS);

    const ok = new FormData();
    ok.set("email", contractor.email);
    ok.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => contractorLoginAction(ok)))).toBe(LOGIN_FAILED);
  });
});

describe("メンバーログイン", () => {
  it("企業IDとその会社のユーザーIDの組でだけ入れる", async () => {
    prepareRequest("203.0.113.32");
    const companyA = await createCompany(`vta${createId().slice(0, 9)}`);
    const companyB = await createCompany(`vtb${createId().slice(0, 9)}`);
    const [companyARow] = await db.select().from(company).where(eq(company.id, companyA)).limit(1);
    const [companyBRow] = await db.select().from(company).where(eq(company.id, companyB)).limit(1);
    await createMember({
      companyId: companyA,
      loginId: "staffsame1",
      role: "staff",
      password: PASSWORD,
      mustChangePassword: true,
    });
    await createMember({
      companyId: companyB,
      loginId: "staffsame1",
      role: "staff",
      password: OTHER_PASSWORD,
      mustChangePassword: true,
    });

    const { memberLoginAction } = await import("@/server/actions");
    const wrongCompany = new FormData();
    wrongCompany.set("companyCode", companyBRow?.code ?? "");
    wrongCompany.set("loginId", "staffsame1");
    wrongCompany.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => memberLoginAction(wrongCompany)))).toBe(LOGIN_FAILED);

    const ok = new FormData();
    ok.set("companyCode", companyARow?.code ?? "");
    ok.set("loginId", "staffsame1");
    ok.set("password", PASSWORD);
    expect(await redirectOf(() => memberLoginAction(ok))).toBe("/password/change");
  });
});

describe("招待", () => {
  it("招待メールと登録メールが違うと登録できない", async () => {
    prepareRequest("203.0.113.33");
    const token = createToken();
    const id = createId();
    invitationIds.push(id);
    await db.insert(invitation).values({
      id,
      email: `invite-${createId()}@example.com`,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    });
    const { signupAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("token", token);
    form.set("name", "試験契約者");
    form.set("companyCode", `vt${createId().slice(0, 10)}`);
    form.set("email", `other-${createId()}@example.com`);
    form.set("password", PASSWORD);
    expect(errorOf(await redirectOf(() => signupAction(form)))).toBe(INVITE_EMAIL_MISMATCH);
  });

  it("期限切れと使用済みの招待は使えない", async () => {
    prepareRequest("203.0.113.34");
    const expiredToken = createToken();
    const usedToken = createToken();
    const expiredId = createId();
    const usedId = createId();
    invitationIds.push(expiredId, usedId);
    await db.insert(invitation).values([
      {
        id: expiredId,
        email: `expired-${createId()}@example.com`,
        tokenHash: hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        id: usedId,
        email: `used-${createId()}@example.com`,
        tokenHash: hashToken(usedToken),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        usedAt: new Date(),
      },
    ]);

    const { signupAction } = await import("@/server/actions");
    for (const token of [expiredToken, usedToken]) {
      const form = new FormData();
      form.set("token", token);
      form.set("name", "試験契約者");
      form.set("companyCode", `vt${createId().slice(0, 10)}`);
      form.set("email", `signup-${createId()}@example.com`);
      form.set("password", PASSWORD);
      expect(errorOf(await redirectOf(() => signupAction(form)))).toBe(INVITE_INVALID);
    }
  });

  it("招待は1回使うと無効になる", async () => {
    prepareRequest("203.0.113.35");
    const token = createToken();
    const email = `signup-${createId()}@example.com`;
    const companyCode = `vt${createId().slice(0, 10)}`;
    const id = createId();
    invitationIds.push(id);
    await db.insert(invitation).values({
      id,
      email,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    });

    const { signupAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("token", token);
    form.set("name", "試験契約者");
    form.set("companyCode", companyCode);
    form.set("email", email);
    form.set("password", PASSWORD);
    expect(await redirectOf(() => signupAction(form))).toBe("/");

    const [created] = await db.select().from(company).where(eq(company.code, companyCode)).limit(1);
    if (created) {
      companyIds.push(created.id);
    }
    const [invite] = await db.select().from(invitation).where(eq(invitation.id, id)).limit(1);
    expect(invite?.usedAt).toBeTruthy();

    expect(errorOf(await redirectOf(() => signupAction(form)))).toBe(INVITE_INVALID);
  });
});

describe("パスワード再設定", () => {
  it("期限切れは拒否し、1回使うと無効になる", async () => {
    prepareRequest("203.0.113.36");
    const contractor = await createContractor();
    const expiredToken = createToken();
    const validToken = createToken();
    await db.insert(passwordReset).values([
      {
        id: createId(),
        userId: contractor.userId,
        tokenHash: hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        id: createId(),
        userId: contractor.userId,
        tokenHash: hashToken(validToken),
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    ]);
    await signInCookie(contractor.email, PASSWORD);
    expect(await sessionCount(contractor.userId)).toBeGreaterThan(0);

    const { resetPasswordAction } = await import("@/server/actions");
    const expired = new FormData();
    expired.set("token", expiredToken);
    expired.set("password", OTHER_PASSWORD);
    expect(errorOf(await redirectOf(() => resetPasswordAction(expired)))).toBe(CODE_EXPIRED);

    const valid = new FormData();
    valid.set("token", validToken);
    valid.set("password", OTHER_PASSWORD);
    expect(await redirectOf(() => resetPasswordAction(valid))).toBe("/login?reset=1");
    expect(await sessionCount(contractor.userId)).toBe(0);

    expect(errorOf(await redirectOf(() => resetPasswordAction(valid)))).toBe(CODE_EXPIRED);
  });
});

describe("セッション削除", () => {
  it("ログアウトで対象セッションを消す", async () => {
    prepareRequest("203.0.113.37");
    const contractor = await createContractor();
    await signInCookie(contractor.email, PASSWORD);
    expect(await sessionCount(contractor.userId)).toBe(1);
    const { logoutAction } = await import("@/server/actions");
    expect(await redirectOf(() => logoutAction())).toBe("/login");
    expect(await sessionCount(contractor.userId)).toBe(0);
  });

  it("パスワード変更で対象セッションを消す", async () => {
    prepareRequest("203.0.113.38");
    const contractor = await createContractor();
    await signInCookie(contractor.email, PASSWORD);
    const { changePasswordAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("currentPassword", PASSWORD);
    form.set("password", OTHER_PASSWORD);
    expect(await redirectOf(() => changePasswordAction(form))).toBe("/login?changed=1");
    expect(await sessionCount(contractor.userId)).toBe(0);
  });

  it("権限変更と無効化で対象セッションを消す", async () => {
    prepareRequest("203.0.113.39");
    const contractor = await createContractor();
    const contractorSession = await signInCookie(contractor.email, PASSWORD);
    await db
      .update(user)
      .set({ twoFactorEnabled: true, twoFactorMethod: "email" })
      .where(eq(user.id, contractor.userId));

    const staffId = await createMember({
      companyId: contractor.companyId,
      loginId: "staffuser4",
      role: "staff",
    });
    const viewerId = await createMember({
      companyId: contractor.companyId,
      loginId: "viewuser02",
      role: "viewer",
    });
    await signInCookie(memberAuthEmail(contractor.companyId, "staffuser4"), PASSWORD);
    await signInCookie(memberAuthEmail(contractor.companyId, "viewuser02"), PASSWORD);
    expect(await sessionCount(staffId)).toBe(1);
    expect(await sessionCount(viewerId)).toBe(1);

    headerStore.set("cookie", contractorSession.sessionCookie);
    const { changeMemberRoleAction, disableMemberAction } = await import("@/server/actions");
    const roleForm = new FormData();
    roleForm.set("contractorPassword", PASSWORD);
    roleForm.set("memberId", staffId);
    roleForm.set("role", "viewer");
    expect(await redirectOf(() => changeMemberRoleAction(roleForm))).toBe("/members?saved=1");
    expect(await sessionCount(staffId)).toBe(0);

    const disableForm = new FormData();
    disableForm.set("contractorPassword", PASSWORD);
    disableForm.set("memberId", viewerId);
    expect(await redirectOf(() => disableMemberAction(disableForm))).toBe("/members?saved=1");
    expect(await sessionCount(viewerId)).toBe(0);
  });
});

describe("認証コードと運営コード", () => {
  it("運営コードは10分で失効し、1回限り", async () => {
    prepareRequest("203.0.113.40");
    const expired = "123456";
    const valid = "654321";
    const expiredId = createId();
    const validId = createId();
    operatorCodeIds.push(expiredId, validId);
    await db.insert(operatorCode).values([
      {
        id: expiredId,
        codeHash: hashToken(expired),
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        id: validId,
        codeHash: hashToken(valid),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    ]);

    const { verifyOperatorCodeAction } = await import("@/server/actions");
    const expiredForm = new FormData();
    expiredForm.set("code", expired);
    expect(errorOf(await redirectOf(() => verifyOperatorCodeAction(expiredForm)))).toBe(CODE_EXPIRED);

    const validForm = new FormData();
    validForm.set("code", valid);
    const operatorPath = process.env.OPERATOR_PATH ?? "/";
    expect(await redirectOf(() => verifyOperatorCodeAction(validForm))).toBe(operatorPath);
    const [sessionRow] = await db
      .select()
      .from(operatorSession)
      .where(eq(operatorSession.tokenHash, hashToken(cookieStore.get("kaikeibo.operator_session")?.value ?? "")))
      .limit(1);
    if (sessionRow) {
      operatorSessionIds.push(sessionRow.id);
      const remain = sessionRow.expiresAt.getTime() - Date.now();
      expect(remain).toBeGreaterThan(OPERATOR_SESSION_MS - 10_000);
      expect(remain).toBeLessThanOrEqual(OPERATOR_SESSION_MS);
    } else {
      throw new Error("運営セッションがありません");
    }

    expect(errorOf(await redirectOf(() => verifyOperatorCodeAction(validForm)))).toBe(AUTH_FAILED);
  });

  it("運営コードの失敗は連続7回で15分禁止する", async () => {
    prepareRequest("203.0.113.41");
    const [previous] = await db
      .select()
      .from(authThrottle)
      .where(eq(authThrottle.subject, "operator"))
      .limit(1);
    await db.delete(authThrottle).where(eq(authThrottle.subject, "operator"));

    try {
      const { verifyOperatorCodeAction } = await import("@/server/actions");
      const form = new FormData();
      form.set("code", "000000");
      for (let index = 0; index < 7; index += 1) {
        expect(errorOf(await redirectOf(() => verifyOperatorCodeAction(form)))).toBe(AUTH_FAILED);
      }
      const [throttle] = await db
        .select()
        .from(authThrottle)
        .where(eq(authThrottle.subject, "operator"))
        .limit(1);
      expect(throttle?.failCount).toBe(7);
      expect(throttle?.lockedUntil).toBeTruthy();
    } finally {
      await db.delete(authThrottle).where(eq(authThrottle.subject, "operator"));
      if (previous) {
        await db.insert(authThrottle).values(previous);
      }
    }
  });

  it("二段階認証のメールコードは1回限り", async () => {
    prepareRequest("203.0.113.42");
    const contractor = await createContractor();
    const { auth } = await import("@/lib/auth");
    const first = await auth.api.signInEmail({
      body: { email: contractor.email, password: PASSWORD },
      headers: new Headers({ origin: origin() }),
      returnHeaders: true,
    });
    const sessionCookie = cookiePairs(first.headers.get("set-cookie")).find((part) =>
      part.startsWith("kaikeibo.session_token="),
    );
    await auth.api.enableTwoFactor({
      body: { password: PASSWORD, method: "otp" },
      headers: new Headers({ origin: origin(), cookie: sessionCookie ?? "" }),
    });
    await db
      .update(user)
      .set({ twoFactorEnabled: true, twoFactorMethod: "email" })
      .where(eq(user.id, contractor.userId));

    const second = await auth.api.signInEmail({
      body: { email: contractor.email, password: PASSWORD },
      headers: new Headers({ origin: origin() }),
      returnHeaders: true,
    });
    const twoFactorCookie = cookiePairs(second.headers.get("set-cookie")).find((part) =>
      part.startsWith("kaikeibo.two_factor="),
    );
    headerStore.set("cookie", twoFactorCookie ?? "");

    const { sendTwoFactorEmailAction, verifyTwoFactorAction } = await import("@/server/actions");
    expect(await redirectOf(() => sendTwoFactorEmailAction())).toBe("/two-factor?sent=1");
    const code = sentMails.at(-1)?.match(/(\d{6})/)?.[1] ?? "";
    const form = new FormData();
    form.set("method", "otp");
    form.set("code", code);
    expect(await redirectOf(() => verifyTwoFactorAction(form))).toBe("/");
    expect(errorOf(await redirectOf(() => verifyTwoFactorAction(form)))).toBe(AUTH_FAILED);
  });

  it("二段階認証のメールコードは10分で失効する", async () => {
    prepareRequest("203.0.113.43");
    const contractor = await createContractor();
    const { auth } = await import("@/lib/auth");
    const first = await auth.api.signInEmail({
      body: { email: contractor.email, password: PASSWORD },
      headers: new Headers({ origin: origin() }),
      returnHeaders: true,
    });
    const sessionCookie = cookiePairs(first.headers.get("set-cookie")).find((part) =>
      part.startsWith("kaikeibo.session_token="),
    );
    await auth.api.enableTwoFactor({
      body: { password: PASSWORD, method: "otp" },
      headers: new Headers({ origin: origin(), cookie: sessionCookie ?? "" }),
    });
    await db
      .update(user)
      .set({ twoFactorEnabled: true, twoFactorMethod: "email" })
      .where(eq(user.id, contractor.userId));

    const second = await auth.api.signInEmail({
      body: { email: contractor.email, password: PASSWORD },
      headers: new Headers({ origin: origin() }),
      returnHeaders: true,
    });
    const twoFactorCookie = cookiePairs(second.headers.get("set-cookie")).find((part) =>
      part.startsWith("kaikeibo.two_factor="),
    );
    headerStore.set("cookie", twoFactorCookie ?? "");

    const { sendTwoFactorEmailAction, verifyTwoFactorAction } = await import("@/server/actions");
    expect(await redirectOf(() => sendTwoFactorEmailAction())).toBe("/two-factor?sent=1");
    const code = sentMails.at(-1)?.match(/(\d{6})/)?.[1] ?? "";
    await db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(and(gte(verification.createdAt, startedAt)));

    const form = new FormData();
    form.set("method", "otp");
    form.set("code", code);
    expect(errorOf(await redirectOf(() => verifyTwoFactorAction(form)))).toBe(AUTH_FAILED);
  });
});

describe("別 Origin の更新", () => {
  it("別 Origin のログインは拒否する", async () => {
    prepareRequest("203.0.113.44");
    headerStore.set("origin", "http://evil.example");
    const { contractorLoginAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", "nobody@example.com");
    form.set("password", PASSWORD);
    await expect(contractorLoginAction(form)).rejects.toThrow("操作を受け付けませんでした");
  });
});
