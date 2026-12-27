import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { operatorSession } from "@/db/schema";
import { operatorCookieName as operatorCookieNameFor, sessionCookiePolicy } from "./cookie-policy";
import { createId, createToken, hashToken } from "./crypto";
import { OPERATOR_SESSION_MS, operatorSessionExpired } from "./limits";

const isProduction = process.env.NODE_ENV === "production";
const cookiePolicy = sessionCookiePolicy(isProduction);

export function operatorCookieName() {
  return operatorCookieNameFor(isProduction);
}

export async function createOperatorSession() {
  const token = createToken();
  const expiresAt = new Date(Date.now() + OPERATOR_SESSION_MS);
  await db.insert(operatorSession).values({
    id: createId(),
    tokenHash: hashToken(token),
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(operatorCookieName(), token, {
    httpOnly: cookiePolicy.httpOnly,
    sameSite: cookiePolicy.sameSite,
    path: cookiePolicy.path,
    secure: cookiePolicy.secure,
    expires: expiresAt,
  });
}

export async function getOperatorSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(operatorCookieName())?.value;
  if (!token) {
    return null;
  }

  const [row] = await db
    .select()
    .from(operatorSession)
    .where(eq(operatorSession.tokenHash, hashToken(token)))
    .limit(1);

  if (!row || operatorSessionExpired(row.expiresAt)) {
    if (row) {
      await db.delete(operatorSession).where(eq(operatorSession.id, row.id));
    }
    return null;
  }

  return row;
}

export async function clearOperatorSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(operatorCookieName())?.value;
  if (token) {
    await db
      .delete(operatorSession)
      .where(eq(operatorSession.tokenHash, hashToken(token)));
  }
  cookieStore.set(operatorCookieName(), "", {
    httpOnly: cookiePolicy.httpOnly,
    sameSite: cookiePolicy.sameSite,
    path: cookiePolicy.path,
    secure: cookiePolicy.secure,
    maxAge: 0,
  });
}

export async function requireOperator() {
  const current = await getOperatorSession();
  if (!current) {
    return null;
  }
  return current;
}
