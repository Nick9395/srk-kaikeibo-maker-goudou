import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { session as sessionTable, user } from "@/db/schema";
import { canAccessBusiness, nextPathAfterLogin, type AccessUser } from "./access";
import { auth } from "./auth";
import { sessionExpired } from "./limits";
import type { Role } from "./limits";

export type CurrentUser = AccessUser & {
  id: string;
  name: string;
  companyId: string;
  loginId: string | null;
  twoFactorMethod: string | null;
};

function toAccessUser(row: typeof user.$inferSelect): CurrentUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as Role,
    companyId: row.companyId,
    loginId: row.loginId,
    contactEmail: row.contactEmail,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    twoFactorEnabled: row.twoFactorEnabled,
    twoFactorMethod: row.twoFactorMethod,
  };
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const headerList = await headers();
  const current = await auth.api.getSession({ headers: headerList });
  if (!current) {
    return null;
  }

  const [row] = await db.select().from(user).where(eq(user.id, current.user.id)).limit(1);
  if (!row || !row.isActive) {
    await auth.api.signOut({ headers: headerList });
    return null;
  }

  const [storedSession] = await db
    .select()
    .from(sessionTable)
    .where(eq(sessionTable.id, current.session.id))
    .limit(1);

  if (
    !storedSession ||
    sessionExpired({
      createdAt: storedSession.createdAt,
      lastActiveAt: storedSession.lastActiveAt,
    })
  ) {
    await auth.api.signOut({ headers: headerList });
    return null;
  }

  const lastActive = storedSession.lastActiveAt ?? storedSession.createdAt;
  if (Date.now() - lastActive.getTime() > 60 * 1000) {
    await db
      .update(sessionTable)
      .set({ lastActiveAt: new Date(), updatedAt: new Date() })
      .where(eq(sessionTable.id, storedSession.id));
  }

  return toAccessUser(row);
}

export async function requireUser(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) {
    redirect("/login");
  }
  return current;
}

export async function requireReadyUser(): Promise<CurrentUser> {
  const current = await requireUser();
  const next = nextPathAfterLogin(current);
  if (next !== "/") {
    redirect(next);
  }
  if (!canAccessBusiness(current)) {
    redirect("/");
  }
  return current;
}

export async function requireContractor(): Promise<CurrentUser> {
  const current = await requireReadyUser();
  if (current.role !== "contractor") {
    redirect("/");
  }
  return current;
}
