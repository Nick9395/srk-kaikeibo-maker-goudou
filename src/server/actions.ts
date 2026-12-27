"use server";

import { hashPassword, verifyPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  company,
  invitation,
  operatorCode,
  passwordReset,
  session,
  user,
  verification,
} from "@/db/schema";
import { nextPathAfterLogin, registeredEmail, requiresTwoFactor } from "@/lib/access";
import { auth } from "@/lib/auth";
import { requireContractor, requireUser } from "@/lib/current";
import {
  createId,
  createNumericCode,
  createToken,
  hashToken,
  safeEqual,
} from "@/lib/crypto";
import { emailsMatch, normalizeEmail, normalizeId, validateLoginId } from "@/lib/ids";
import {
  CODE_TTL_MS,
  INVITE_TTL_MS,
  RESET_TTL_MS,
  ROLE_LIMITS,
  USER_LIMIT,
  isExpired,
  isLocked,
  type Role,
} from "@/lib/limits";
import {
  clearCodeFailures,
  clearLoginFailures,
  isCodeLocked,
  isIpBlocked,
  recordCodeFailure,
  recordLoginFailure,
} from "@/lib/locks";
import { sendMail } from "@/lib/mail";
import {
  AUTH_FAILED,
  CODE_EXPIRED,
  GENERIC_ERROR,
  INVITE_EMAIL_MISMATCH,
  INVITE_INVALID,
  LOGIN_FAILED,
} from "@/lib/messages";
import { writeMonitorLog } from "@/lib/monitor";
import {
  clearOperatorSession,
  createOperatorSession,
  requireOperator,
} from "@/lib/operator";
import { operatorUrl } from "@/lib/operator-path";
import { validatePassword } from "@/lib/password";
import { appUrl, assertSameOrigin, clientIp } from "@/lib/request";
import {
  authEmailForMember,
  createCredentialUser,
  findCompanyByCode,
  findCredentialHash,
  findMember,
  findUserByEmail,
  findUserById,
  setCredentialPassword,
} from "@/lib/users";

const BACKUP_COOKIE = "kaikeibo.backup_codes";
const TOTP_COOKIE = "kaikeibo.totp_uri";

let dummyHashPromise: Promise<string> | undefined;

function dummyHash() {
  dummyHashPromise ??= hashPassword("dummy-password-not-used");
  return dummyHashPromise;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function fail(path: string, message: string): never {
  const join = path.includes("?") ? "&" : "?";
  redirect(`${path}${join}error=${encodeURIComponent(message)}`);
}

async function verifyStoredPassword(userId: string, password: string) {
  const hash = (await findCredentialHash(userId)) ?? (await dummyHash());
  return verifyPassword({ hash, password });
}

async function signInWithEmail(email: string, password: string) {
  try {
    return await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    });
  } catch {
    return null;
  }
}

function twoFactorRedirect(result: unknown) {
  return Boolean(
    result &&
      typeof result === "object" &&
      "twoFactorRedirect" in result &&
      (result as { twoFactorRedirect?: boolean }).twoFactorRedirect,
  );
}

async function afterPasswordLogin(userId: string) {
  const row = await findUserById(userId);
  if (!row) {
    redirect("/login");
  }
  if (row.twoFactorEnabled) {
    redirect("/two-factor");
  }
  redirect(nextPathAfterLogin({
    role: row.role as Role,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    twoFactorEnabled: row.twoFactorEnabled,
    contactEmail: row.contactEmail,
    email: row.email,
  }));
}

export async function contractorLoginAction(formData: FormData) {
  await assertSameOrigin();
  const ip = await clientIp();
  const email = normalizeEmail(text(formData, "email"));
  const password = text(formData, "password");

  if (await isIpBlocked(ip)) {
    await writeMonitorLog({ event: "login_blocked", ip, detail: "接続元停止中" });
    fail("/login", LOGIN_FAILED);
  }

  const found = await findUserByEmail(email);
  const contractor = found?.role === "contractor" ? found : null;
  const hash = contractor
    ? ((await findCredentialHash(contractor.id)) ?? (await dummyHash()))
    : await dummyHash();
  const passwordOk = await verifyPassword({ hash, password });

  if (
    !contractor ||
    !passwordOk ||
    !contractor.isActive ||
    isLocked(contractor.lockedUntil)
  ) {
    await recordLoginFailure(ip, contractor?.id);
    fail("/login", LOGIN_FAILED);
  }

  const result = await signInWithEmail(contractor.email, password);
  if (!result) {
    await recordLoginFailure(ip, contractor.id);
    fail("/login", LOGIN_FAILED);
  }

  await clearLoginFailures(contractor.id);
  if (twoFactorRedirect(result)) {
    redirect("/two-factor");
  }
  await afterPasswordLogin(contractor.id);
}

export async function memberLoginAction(formData: FormData) {
  await assertSameOrigin();
  const ip = await clientIp();
  const companyCode = normalizeId(text(formData, "companyCode"));
  const loginId = normalizeId(text(formData, "loginId"));
  const password = text(formData, "password");

  if (await isIpBlocked(ip)) {
    await writeMonitorLog({ event: "login_blocked", ip, detail: "接続元停止中" });
    fail("/login/member", LOGIN_FAILED);
  }

  const companyRow = validateLoginId(companyCode) ? null : await findCompanyByCode(companyCode);
  const member =
    companyRow && !validateLoginId(loginId)
      ? await findMember(companyRow.id, loginId)
      : null;
  const hash = member
    ? ((await findCredentialHash(member.id)) ?? (await dummyHash()))
    : await dummyHash();
  const passwordOk = await verifyPassword({ hash, password });

  if (!member || !passwordOk || !member.isActive || isLocked(member.lockedUntil)) {
    await recordLoginFailure(ip, member?.id);
    fail("/login/member", LOGIN_FAILED);
  }

  const result = await signInWithEmail(member.email, password);
  if (!result) {
    await recordLoginFailure(ip, member.id);
    fail("/login/member", LOGIN_FAILED);
  }

  await clearLoginFailures(member.id);
  if (twoFactorRedirect(result)) {
    redirect("/two-factor");
  }
  await afterPasswordLogin(member.id);
}

export async function signupAction(formData: FormData) {
  await assertSameOrigin();
  const token = text(formData, "token");
  const name = text(formData, "name").trim();
  const companyCode = normalizeId(text(formData, "companyCode"));
  const email = normalizeEmail(text(formData, "email"));
  const password = text(formData, "password");
  const signupPath = `/signup?token=${encodeURIComponent(token)}`;

  const [invite] = await db
    .select()
    .from(invitation)
    .where(eq(invitation.tokenHash, hashToken(token)))
    .limit(1);

  if (!invite || invite.usedAt || isExpired(invite.expiresAt)) {
    fail(signupPath, INVITE_INVALID);
  }
  if (!emailsMatch(invite.email, email)) {
    fail(signupPath, INVITE_EMAIL_MISMATCH);
  }
  if (!name) {
    fail(signupPath, "名前を入力してください");
  }
  const idError = validateLoginId(companyCode);
  if (idError) {
    fail(signupPath, idError);
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    fail(signupPath, passwordError);
  }
  if (await findCompanyByCode(companyCode)) {
    fail(signupPath, "この企業IDは使えません");
  }
  if (await findUserByEmail(email)) {
    fail(signupPath, INVITE_INVALID);
  }

  const companyId = createId();
  await db.insert(company).values({
    id: companyId,
    code: companyCode,
    name: "",
  });
  const userId = await createCredentialUser({
    name,
    email,
    password,
    role: "contractor",
    companyId,
    contactEmail: email,
    mustChangePassword: false,
    emailVerified: true,
  });
  await db
    .update(invitation)
    .set({ usedAt: new Date() })
    .where(eq(invitation.id, invite.id));

  const result = await signInWithEmail(email, password);
  if (!result) {
    fail("/login", LOGIN_FAILED);
  }
  void userId;
  redirect("/");
}

export async function requestPasswordResetAction(formData: FormData) {
  await assertSameOrigin();
  const email = normalizeEmail(text(formData, "email"));
  const found = await findUserByEmail(email);
  if (found?.role === "contractor" && found.isActive) {
    const token = createToken();
    await db.insert(passwordReset).values({
      id: createId(),
      userId: found.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    });
    await sendMail(
      found.email,
      "パスワード再設定",
      `次のURLから1時間以内に再設定してください。\n${appUrl(`/password/reset?token=${token}`)}`,
    );
  }
  redirect("/password/forgot?sent=1");
}

export async function resetPasswordAction(formData: FormData) {
  await assertSameOrigin();
  const token = text(formData, "token");
  const password = text(formData, "password");
  const path = `/password/reset?token=${encodeURIComponent(token)}`;
  const passwordError = validatePassword(password);
  if (passwordError) {
    fail(path, passwordError);
  }

  const [row] = await db
    .select()
    .from(passwordReset)
    .where(eq(passwordReset.tokenHash, hashToken(token)))
    .limit(1);
  if (!row || row.usedAt || isExpired(row.expiresAt)) {
    fail(path, CODE_EXPIRED);
  }

  await setCredentialPassword(row.userId, password);
  await db
    .update(passwordReset)
    .set({ usedAt: new Date() })
    .where(eq(passwordReset.id, row.id));
  await db.delete(session).where(eq(session.userId, row.userId));
  redirect("/login?reset=1");
}

export async function changePasswordAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const currentPassword = text(formData, "currentPassword");
  const password = text(formData, "password");
  const passwordError = validatePassword(password);
  if (passwordError) {
    fail("/password/change", passwordError);
  }
  if (!(await verifyStoredPassword(current.id, currentPassword))) {
    fail("/password/change", "現在のパスワードが違います");
  }

  await setCredentialPassword(current.id, password);
  await db
    .update(user)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(user.id, current.id));
  await db.delete(session).where(eq(session.userId, current.id));
  await auth.api.signOut({ headers: await headers() });
  redirect(current.role === "contractor" ? "/login?changed=1" : "/login/member?changed=1");
}

export async function logoutAction() {
  await assertSameOrigin();
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function sendTwoFactorEmailAction() {
  await assertSameOrigin();
  const ip = await clientIp();
  const pending = await pendingTwoFactorUserId();
  if (!pending || (await isCodeLocked(`2fa:${pending}`))) {
    fail("/two-factor", AUTH_FAILED);
  }
  if (await recordCodeFailure(`2fa:${pending}`, ip, "two_factor_resend")) {
    fail("/two-factor", AUTH_FAILED);
  }
  try {
    await auth.api.sendTwoFactorOTP({
      body: {},
      headers: await headers(),
    });
  } catch {
    fail("/two-factor", AUTH_FAILED);
  }
  redirect("/two-factor?sent=1");
}

export async function verifyTwoFactorAction(formData: FormData) {
  await assertSameOrigin();
  const ip = await clientIp();
  const method = text(formData, "method");
  const code = text(formData, "code").trim();
  const headerList = await headers();
  let verifiedUserId: string | undefined;

  try {
    const result =
      method === "backup"
        ? await auth.api.verifyBackupCode({ body: { code }, headers: headerList })
        : method === "totp"
          ? await auth.api.verifyTOTP({ body: { code }, headers: headerList })
          : await auth.api.verifyTwoFactorOTP({ body: { code }, headers: headerList });
    verifiedUserId = result.user.id;
  } catch {
    const pending = await pendingTwoFactorUserId();
    if (pending) {
      await recordCodeFailure(`2fa:${pending}`, ip, "two_factor_failure");
    } else {
      await writeMonitorLog({ event: "two_factor_failure", ip, detail: "二段階認証失敗" });
    }
    fail("/two-factor", AUTH_FAILED);
  }

  const row = verifiedUserId ? await findUserById(verifiedUserId) : null;
  if (!row) {
    fail("/two-factor", AUTH_FAILED);
  }
  await clearCodeFailures(`2fa:${row.id}`);
  redirect(
    nextPathAfterLogin({
      role: row.role as Role,
      isActive: row.isActive,
      mustChangePassword: row.mustChangePassword,
      twoFactorEnabled: row.twoFactorEnabled,
      contactEmail: row.contactEmail,
      email: row.email,
    }),
  );
}

export async function enableEmailTwoFactorAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const password = text(formData, "password");
  if (!registeredEmail(current)) {
    fail("/account", "先にメールアドレスを登録してください");
  }
  if (!(await verifyStoredPassword(current.id, password))) {
    fail("/account", "パスワードが違います");
  }

  const headerList = await headers();
  const totp = await auth.api.enableTwoFactor({
    body: { password, method: "totp" },
    headers: headerList,
  });
  await auth.api.enableTwoFactor({
    body: { password, method: "otp" },
    headers: headerList,
  });
  await db
    .update(user)
    .set({
      twoFactorEnabled: true,
      twoFactorMethod: current.twoFactorMethod === "totp" ? "both" : "email",
      updatedAt: new Date(),
    })
    .where(eq(user.id, current.id));

  const cookieStore = await cookies();
  const backupCodes = "backupCodes" in totp ? totp.backupCodes : [];
  cookieStore.set(BACKUP_COOKIE, JSON.stringify(backupCodes), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });
  redirect("/account/backup-codes");
}

export async function startTotpAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const password = text(formData, "password");
  if (!registeredEmail(current)) {
    fail("/account", "先にメールアドレスを登録してください");
  }
  if (!(await verifyStoredPassword(current.id, password))) {
    fail("/account", "パスワードが違います");
  }

  const totp = await auth.api.enableTwoFactor({
    body: { password, method: "totp" },
    headers: await headers(),
  });
  const cookieStore = await cookies();
  cookieStore.set(TOTP_COOKIE, "totpURI" in totp ? totp.totpURI : "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  cookieStore.set(BACKUP_COOKIE, JSON.stringify("backupCodes" in totp ? totp.backupCodes : []), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  redirect("/account/totp");
}

export async function confirmTotpAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const code = text(formData, "code").trim();
  try {
    await auth.api.verifyTOTP({
      body: { code },
      headers: await headers(),
    });
  } catch {
    fail("/account/totp", AUTH_FAILED);
  }

  await db
    .update(user)
    .set({
      twoFactorEnabled: true,
      twoFactorMethod: current.twoFactorMethod === "email" ? "both" : "totp",
      updatedAt: new Date(),
    })
    .where(eq(user.id, current.id));

  const cookieStore = await cookies();
  cookieStore.delete(TOTP_COOKIE);
  redirect("/account/backup-codes");
}

export async function updateDisplayNameAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const name = text(formData, "name").trim();
  if (!name) {
    fail("/account", "表示名を入力してください");
  }
  await db.update(user).set({ name, updatedAt: new Date() }).where(eq(user.id, current.id));
  revalidatePath("/account");
  redirect("/account?saved=1");
}

export async function updateContactEmailAction(formData: FormData) {
  await assertSameOrigin();
  const current = await requireUser();
  const email = normalizeEmail(text(formData, "email"));
  const password = text(formData, "password");
  if (!email.includes("@")) {
    fail("/account", "メールアドレスを確認してください");
  }
  if (current.role === "contractor") {
    if (!(await verifyStoredPassword(current.id, password))) {
      fail("/account", "パスワードが違います");
    }
    await db
      .update(user)
      .set({ email, contactEmail: email, updatedAt: new Date() })
      .where(eq(user.id, current.id));
  } else if (current.role === "tax_accountant" || current.twoFactorEnabled || requiresTwoFactor(current.role)) {
    await db
      .update(user)
      .set({ contactEmail: email, updatedAt: new Date() })
      .where(eq(user.id, current.id));
  } else {
    await db
      .update(user)
      .set({ contactEmail: email, updatedAt: new Date() })
      .where(eq(user.id, current.id));
  }
  redirect("/account?saved=1");
}

export async function revokeOtherSessionsAction() {
  await assertSameOrigin();
  await requireUser();
  await auth.api.revokeOtherSessions({ headers: await headers() });
  redirect("/account?saved=1");
}

export async function issueMemberAction(formData: FormData) {
  await assertSameOrigin();
  const contractor = await requireContractor();
  const password = text(formData, "contractorPassword");
  const role = text(formData, "role") as Role;
  const loginId = normalizeId(text(formData, "loginId"));
  const name = text(formData, "name").trim() || loginId;
  const memberPassword = text(formData, "password");

  if (!(await verifyStoredPassword(contractor.id, password))) {
    fail("/members", "パスワードが違います");
  }
  if (!["tax_accountant", "staff", "viewer"].includes(role)) {
    fail("/members", "役割を選んでください");
  }
  const idError = validateLoginId(loginId);
  if (idError) {
    fail("/members", idError);
  }
  const passwordError = validatePassword(memberPassword);
  if (passwordError) {
    fail("/members", passwordError);
  }

  const members = await db.select().from(user).where(eq(user.companyId, contractor.companyId));
  if (members.length >= USER_LIMIT) {
    fail("/members", "アカウント上限に達しています");
  }
  const roleCount = members.filter((row) => row.role === role).length;
  if (roleCount >= ROLE_LIMITS[role]) {
    fail("/members", "この役割の人数上限に達しています");
  }
  if (await findMember(contractor.companyId, loginId)) {
    fail("/members", "このユーザーIDは使えません");
  }

  await createCredentialUser({
    name,
    email: authEmailForMember(contractor.companyId, loginId),
    password: memberPassword,
    role,
    companyId: contractor.companyId,
    loginId,
    mustChangePassword: true,
    emailVerified: false,
  });
  redirect("/members?saved=1");
}

export async function disableMemberAction(formData: FormData) {
  await assertSameOrigin();
  const contractor = await requireContractor();
  const password = text(formData, "contractorPassword");
  const memberId = text(formData, "memberId");
  if (!(await verifyStoredPassword(contractor.id, password))) {
    fail("/members", "パスワードが違います");
  }
  const member = await findUserById(memberId);
  if (!member || member.companyId !== contractor.companyId || member.role === "contractor") {
    fail("/members", GENERIC_ERROR);
  }
  await db
    .update(user)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(user.id, member.id));
  await db.delete(session).where(eq(session.userId, member.id));
  redirect("/members?saved=1");
}

export async function changeMemberRoleAction(formData: FormData) {
  await assertSameOrigin();
  const contractor = await requireContractor();
  const password = text(formData, "contractorPassword");
  const memberId = text(formData, "memberId");
  const role = text(formData, "role") as Role;
  if (!(await verifyStoredPassword(contractor.id, password))) {
    fail("/members", "パスワードが違います");
  }
  if (!["tax_accountant", "staff", "viewer"].includes(role)) {
    fail("/members", "役割を選んでください");
  }
  const member = await findUserById(memberId);
  if (!member || member.companyId !== contractor.companyId || member.role === "contractor") {
    fail("/members", GENERIC_ERROR);
  }
  const members = await db.select().from(user).where(eq(user.companyId, contractor.companyId));
  const roleCount = members.filter((row) => row.role === role && row.id !== member.id).length;
  if (roleCount >= ROLE_LIMITS[role]) {
    fail("/members", "この役割の人数上限に達しています");
  }
  await db.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, member.id));
  await db.delete(session).where(eq(session.userId, member.id));
  redirect("/members?saved=1");
}

export async function changeMemberLoginIdAction(formData: FormData) {
  await assertSameOrigin();
  const contractor = await requireContractor();
  const memberId = text(formData, "memberId");
  const loginId = normalizeId(text(formData, "loginId"));
  const idError = validateLoginId(loginId);
  if (idError) {
    fail("/members", idError);
  }
  const member = await findUserById(memberId);
  if (!member || member.companyId !== contractor.companyId || member.role === "contractor") {
    fail("/members", GENERIC_ERROR);
  }
  if (await findMember(contractor.companyId, loginId)) {
    fail("/members", "このユーザーIDは使えません");
  }
  await db
    .update(user)
    .set({
      loginId,
      email: authEmailForMember(contractor.companyId, loginId),
      updatedAt: new Date(),
    })
    .where(eq(user.id, member.id));
  redirect("/members?saved=1");
}

export async function reissueMemberPasswordAction(formData: FormData) {
  await assertSameOrigin();
  const contractor = await requireContractor();
  const password = text(formData, "contractorPassword");
  const memberId = text(formData, "memberId");
  const memberPassword = text(formData, "password");
  if (!(await verifyStoredPassword(contractor.id, password))) {
    fail("/members", "パスワードが違います");
  }
  const passwordError = validatePassword(memberPassword);
  if (passwordError) {
    fail("/members", passwordError);
  }
  const member = await findUserById(memberId);
  if (!member || member.companyId !== contractor.companyId || member.role === "contractor") {
    fail("/members", GENERIC_ERROR);
  }
  await setCredentialPassword(member.id, memberPassword);
  await db
    .update(user)
    .set({ mustChangePassword: true, updatedAt: new Date() })
    .where(eq(user.id, member.id));
  await db.delete(session).where(eq(session.userId, member.id));
  redirect("/members?saved=1");
}

export async function sendOperatorCodeAction() {
  await assertSameOrigin();
  const ip = await clientIp();
  const operatorEmail = process.env.OPERATOR_EMAIL;
  if (!operatorEmail) {
    fail(operatorUrl(), GENERIC_ERROR);
  }
  if (await isCodeLocked("operator")) {
    fail(operatorUrl(), AUTH_FAILED);
  }
  if (await recordCodeFailure("operator", ip, "operator_code_send")) {
    fail(operatorUrl(), AUTH_FAILED);
  }

  const code = createNumericCode();
  await db.insert(operatorCode).values({
    id: createId(),
    codeHash: hashToken(code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  await sendMail(
    operatorEmail,
    "運営ログインコード",
    `認証コードは ${code} です。有効期限は10分です。`,
  );
  redirect(operatorUrl("sent=1"));
}

export async function verifyOperatorCodeAction(formData: FormData) {
  await assertSameOrigin();
  const ip = await clientIp();
  const code = text(formData, "code").trim();
  if (await isCodeLocked("operator")) {
    fail(operatorUrl(), AUTH_FAILED);
  }

  const rows = await db.select().from(operatorCode);
  const matched = rows.find(
    (row) => !row.usedAt && safeEqual(row.codeHash, hashToken(code)),
  );
  if (!matched) {
    await recordCodeFailure("operator", ip, "operator_code_failure");
    fail(operatorUrl(), AUTH_FAILED);
  }
  if (isExpired(matched.expiresAt)) {
    await recordCodeFailure("operator", ip, "operator_code_expired");
    fail(operatorUrl(), CODE_EXPIRED);
  }

  await db
    .update(operatorCode)
    .set({ usedAt: new Date() })
    .where(eq(operatorCode.id, matched.id));
  await clearCodeFailures("operator");
  await createOperatorSession();
  redirect(operatorUrl());
}

export async function inviteContractorAction(formData: FormData) {
  await assertSameOrigin();
  if (!(await requireOperator())) {
    redirect(operatorUrl());
  }
  const email = normalizeEmail(text(formData, "email"));
  if (!email.includes("@")) {
    fail(operatorUrl(), "メールアドレスを確認してください");
  }
  const token = createToken();
  await db.insert(invitation).values({
    id: createId(),
    email,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });
  await sendMail(
    email,
    "契約者招待",
    `次のURLから2週間以内に登録してください。\n${appUrl(`/signup?token=${token}`)}`,
  );
  redirect(operatorUrl("sent=1"));
}

export async function operatorLogoutAction() {
  await assertSameOrigin();
  await clearOperatorSession();
  redirect(operatorUrl());
}

export async function readBackupCodes() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(BACKUP_COOKIE)?.value;
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function readTotpUri() {
  const cookieStore = await cookies();
  return cookieStore.get(TOTP_COOKIE)?.value ?? "";
}

export async function loadAccountSessions() {
  const current = await requireUser();
  const rows = await db.select().from(session).where(eq(session.userId, current.id));
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
  }));
}

export async function loadMembers() {
  const contractor = await requireContractor();
  return db.select().from(user).where(eq(user.companyId, contractor.companyId));
}

export async function loadMonitorLogs() {
  if (!(await requireOperator())) {
    redirect(operatorUrl());
  }
  const { monitorLog } = await import("@/db/schema");
  return db.select().from(monitorLog);
}

async function pendingTwoFactorUserId() {
  const headerList = await headers();
  const cookie = headerList.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)(?:__Host-)?kaikeibo\.two_factor=([^;]+)/);
  if (!match?.[1]) {
    return null;
  }
  const identifier = decodeURIComponent(match[1]).split(".")[0] ?? "";
  const [row] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .limit(1);
  return row?.value ?? null;
}
