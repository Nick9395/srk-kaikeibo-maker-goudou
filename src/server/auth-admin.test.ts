import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import {
  authThrottle,
  company,
  invitation,
  operatorCode,
  operatorSession,
  passwordReset,
  user,
} from "@/db/schema";
import { createId, hashToken } from "@/lib/crypto";
import { memberAuthEmail } from "@/lib/ids";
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
const companyIds: string[] = [];
const invitationIds: string[] = [];
const operatorCodeIds: string[] = [];
const operatorSessionIds: string[] = [];

function origin() {
  return process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
}

function prepareRequest() {
  headerStore.clear();
  cookieStore.clear();
  headerStore.set("origin", origin());
  headerStore.set("x-forwarded-for", "203.0.113.51");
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

async function createCompany() {
  const id = createId();
  await db.insert(company).values({
    id,
    code: `vt${id.slice(0, 10)}`,
    name: "",
  });
  companyIds.push(id);
  return id;
}

async function createContractor() {
  const companyId = await createCompany();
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
  return { companyId, email, userId };
}

async function createMember(input: {
  companyId: string;
  loginId: string;
  role: "tax_accountant" | "staff" | "viewer";
}) {
  return createCredentialUser({
    name: input.loginId,
    email: memberAuthEmail(input.companyId, input.loginId),
    password: PASSWORD,
    role: input.role,
    companyId: input.companyId,
    loginId: input.loginId,
    mustChangePassword: false,
    emailVerified: false,
  });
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
  return sessionCookie;
}

async function readyContractor() {
  const contractor = await createContractor();
  const sessionCookie = await signInCookie(contractor.email, PASSWORD);
  await db
    .update(user)
    .set({ twoFactorEnabled: true, twoFactorMethod: "email" })
    .where(eq(user.id, contractor.userId));
  headerStore.set("cookie", sessionCookie);
  return contractor;
}

function issueForm(input: {
  role: string;
  loginId: string;
  contractorPassword?: string;
}) {
  const form = new FormData();
  form.set("role", input.role);
  form.set("loginId", input.loginId);
  form.set("name", input.loginId);
  form.set("password", PASSWORD);
  form.set("contractorPassword", input.contractorPassword ?? PASSWORD);
  return form;
}

beforeEach(() => {
  sentMails.length = 0;
  prepareRequest();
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
  await closeDb();
});

describe("ユーザー管理の権限", () => {
  it("税理士、担当者、閲覧者はユーザー管理できない", async () => {
    const contractor = await createContractor();
    const roles = [
      { loginId: "taxuser11", role: "tax_accountant" as const },
      { loginId: "staffuser11", role: "staff" as const },
      { loginId: "viewuser11", role: "viewer" as const },
    ];
    const { issueMemberAction } = await import("@/server/actions");

    for (const item of roles) {
      await createMember({
        companyId: contractor.companyId,
        loginId: item.loginId,
        role: item.role,
      });
      await signInCookie(memberAuthEmail(contractor.companyId, item.loginId), PASSWORD);
      expect(await redirectOf(() => issueMemberAction(issueForm({ role: "staff", loginId: "staffnew01" })))).toBe(
        "/",
      );
    }
  });
});

describe("人数上限", () => {
  it("役割上限を超える発行を拒否する", async () => {
    const { issueMemberAction } = await import("@/server/actions");

    const taxCompany = await readyContractor();
    await createMember({ companyId: taxCompany.companyId, loginId: "taxuser12", role: "tax_accountant" });
    expect(
      errorOf(await redirectOf(() => issueMemberAction(issueForm({ role: "tax_accountant", loginId: "taxuser13" })))),
    ).toBe("この役割の人数上限に達しています");

    const staffCompany = await readyContractor();
    for (let index = 1; index <= 4; index += 1) {
      await createMember({
        companyId: staffCompany.companyId,
        loginId: `stafflim0${index}`,
        role: "staff",
      });
    }
    expect(
      errorOf(await redirectOf(() => issueMemberAction(issueForm({ role: "staff", loginId: "stafflim05" })))),
    ).toBe("この役割の人数上限に達しています");

    const viewerCompany = await readyContractor();
    for (let index = 1; index <= 4; index += 1) {
      await createMember({
        companyId: viewerCompany.companyId,
        loginId: `viewlim0${index}`,
        role: "viewer",
      });
    }
    expect(
      errorOf(await redirectOf(() => issueMemberAction(issueForm({ role: "viewer", loginId: "viewlim05" })))),
    ).toBe("この役割の人数上限に達しています");
  });

  it("アカウント上限を超える発行を拒否する", async () => {
    const contractor = await readyContractor();
    for (let index = 1; index <= 9; index += 1) {
      await createMember({
        companyId: contractor.companyId,
        loginId: `staffmax0${index}`,
        role: "staff",
      });
    }

    const { issueMemberAction } = await import("@/server/actions");
    expect(
      errorOf(await redirectOf(() => issueMemberAction(issueForm({ role: "viewer", loginId: "viewmax01" })))),
    ).toBe("アカウント上限に達しています");
  });
});

describe("重要操作のパスワード再確認", () => {
  it("メンバー発行、無効化、権限変更は契約者パスワードがないと拒否する", async () => {
    const contractor = await readyContractor();
    const memberId = await createMember({
      companyId: contractor.companyId,
      loginId: "staffuser12",
      role: "staff",
    });
    const { issueMemberAction, disableMemberAction, changeMemberRoleAction } = await import("@/server/actions");

    expect(
      errorOf(
        await redirectOf(() =>
          issueMemberAction(issueForm({ role: "viewer", loginId: "viewuser12", contractorPassword: "wrong-password1" })),
        ),
      ),
    ).toBe("パスワードが違います");

    const disableForm = new FormData();
    disableForm.set("memberId", memberId);
    disableForm.set("contractorPassword", "wrong-password1");
    expect(errorOf(await redirectOf(() => disableMemberAction(disableForm)))).toBe("パスワードが違います");

    const roleForm = new FormData();
    roleForm.set("memberId", memberId);
    roleForm.set("role", "viewer");
    roleForm.set("contractorPassword", "wrong-password1");
    expect(errorOf(await redirectOf(() => changeMemberRoleAction(roleForm)))).toBe("パスワードが違います");
  });

  it("契約者のメール変更はパスワードがないと拒否する", async () => {
    const contractor = await readyContractor();
    const { updateContactEmailAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", `changed-${createId()}@example.com`);
    form.set("password", "wrong-password1");
    expect(errorOf(await redirectOf(() => updateContactEmailAction(form)))).toBe("パスワードが違います");

    const [row] = await db.select().from(user).where(eq(user.id, contractor.userId)).limit(1);
    expect(row?.email).toBe(contractor.email);
  });
});

describe("トークンの保存", () => {
  it("招待トークンは平文で保存しない", async () => {
    const { createOperatorSession } = await import("@/lib/operator");
    await createOperatorSession();
    const token = cookieStore.get("kaikeibo.operator_session")?.value ?? "";
    const [sessionRow] = await db
      .select()
      .from(operatorSession)
      .where(eq(operatorSession.tokenHash, hashToken(token)))
      .limit(1);
    expect(sessionRow).toBeTruthy();
    expect(sessionRow?.tokenHash).not.toBe(token);
    if (sessionRow) {
      operatorSessionIds.push(sessionRow.id);
    }
    headerStore.set("cookie", `kaikeibo.operator_session=${token}`);

    const email = `invite-${createId()}@example.com`;
    const { inviteContractorAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", email);
    await redirectOf(() => inviteContractorAction(form));

    const rawToken = sentMails.at(-1)?.match(/token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
    const [invite] = await db.select().from(invitation).where(eq(invitation.email, email)).limit(1);
    expect(rawToken).toBeTruthy();
    expect(invite?.tokenHash).toBe(hashToken(rawToken));
    expect(invite?.tokenHash).not.toBe(rawToken);
    if (invite) {
      invitationIds.push(invite.id);
    }
  });

  it("再設定トークンは平文で保存しない", async () => {
    const contractor = await createContractor();
    const { requestPasswordResetAction } = await import("@/server/actions");
    const form = new FormData();
    form.set("email", contractor.email);
    expect(await redirectOf(() => requestPasswordResetAction(form))).toBe("/password/forgot?sent=1");

    const rawToken = sentMails.at(-1)?.match(/token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
    const [reset] = await db
      .select()
      .from(passwordReset)
      .where(eq(passwordReset.userId, contractor.userId))
      .limit(1);
    expect(rawToken).toBeTruthy();
    expect(reset?.tokenHash).toBe(hashToken(rawToken));
    expect(reset?.tokenHash).not.toBe(rawToken);
  });

  it("運営コードは平文で保存しない", async () => {
    const [previous] = await db
      .select()
      .from(authThrottle)
      .where(eq(authThrottle.subject, "operator"))
      .limit(1);

    try {
      const { sendOperatorCodeAction } = await import("@/server/actions");
      expect(await redirectOf(() => sendOperatorCodeAction())).toMatch(/\?sent=1$/);
      const rawCode = sentMails.at(-1)?.match(/(\d{6})/)?.[1] ?? "";
      const rows = await db.select().from(operatorCode);
      const matched = rows.find((row) => row.codeHash === hashToken(rawCode));
      expect(rawCode).toBeTruthy();
      expect(matched).toBeTruthy();
      expect(matched?.codeHash).not.toBe(rawCode);
      if (matched) {
        operatorCodeIds.push(matched.id);
      }
    } finally {
      await db.delete(authThrottle).where(eq(authThrottle.subject, "operator"));
      if (previous) {
        await db.insert(authThrottle).values(previous);
      }
    }
  });
});
