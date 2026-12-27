import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { account, company, user } from "@/db/schema";
import { createId } from "./crypto";
import { memberAuthEmail } from "./ids";
import type { Role } from "./limits";

export async function createCredentialUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  companyId: string;
  loginId?: string | null;
  contactEmail?: string | null;
  mustChangePassword: boolean;
  emailVerified: boolean;
}) {
  const now = new Date();
  const userId = createId();
  const passwordHash = await hashPassword(input.password);

  await db.insert(user).values({
    id: userId,
    name: input.name,
    email: input.email,
    emailVerified: input.emailVerified,
    createdAt: now,
    updatedAt: now,
    role: input.role,
    companyId: input.companyId,
    loginId: input.loginId ?? null,
    contactEmail: input.contactEmail ?? null,
    isActive: true,
    mustChangePassword: input.mustChangePassword,
    twoFactorEnabled: false,
  });

  await db.insert(account).values({
    id: createId(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });

  return userId;
}

export async function findCompanyByCode(code: string) {
  const [row] = await db.select().from(company).where(eq(company.code, code)).limit(1);
  return row ?? null;
}

export async function findMember(companyId: string, loginId: string) {
  const [row] = await db
    .select()
    .from(user)
    .where(and(eq(user.companyId, companyId), eq(user.loginId, loginId)))
    .limit(1);
  return row ?? null;
}

export async function findUserByEmail(email: string) {
  const [row] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  return row ?? null;
}

export async function findUserById(id: string) {
  const [row] = await db.select().from(user).where(eq(user.id, id)).limit(1);
  return row ?? null;
}

export async function findCredentialHash(userId: string) {
  const [row] = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  return row?.password ?? null;
}

export async function setCredentialPassword(userId: string, password: string) {
  const passwordHash = await hashPassword(password);
  await db
    .update(account)
    .set({ password: passwordHash, updatedAt: new Date() })
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
}

export function authEmailForMember(companyId: string, loginId: string) {
  return memberAuthEmail(companyId, loginId);
}
