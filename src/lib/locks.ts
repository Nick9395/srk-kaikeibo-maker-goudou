import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { authThrottle, ipBlock, loginFailure, user } from "@/db/schema";
import { createId } from "./crypto";
import {
  ACCOUNT_FAIL_LIMIT,
  ACCOUNT_LOCK_MS,
  CODE_FAIL_LIMIT,
  CODE_LOCK_MS,
  IP_BLOCK_MS,
  IP_WINDOW_MS,
  isLocked,
  nextLockUntil,
  shouldBlockIp,
} from "./limits";
import { writeMonitorLog } from "./monitor";

export async function isIpBlocked(ip: string, now = new Date()): Promise<boolean> {
  const [row] = await db.select().from(ipBlock).where(eq(ipBlock.ip, ip)).limit(1);
  if (!row) {
    return false;
  }
  if (row.blockedUntil.getTime() <= now.getTime()) {
    await db.delete(ipBlock).where(eq(ipBlock.ip, ip));
    return false;
  }
  return true;
}

export async function recordLoginFailure(ip: string, userId?: string | null) {
  const now = new Date();
  await db.insert(loginFailure).values({
    id: createId(),
    ip,
  });

  const windowStart = new Date(now.getTime() - IP_WINDOW_MS);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(loginFailure)
    .where(and(eq(loginFailure.ip, ip), gte(loginFailure.createdAt, windowStart)));

  if (shouldBlockIp(Number(count))) {
    const blockedUntil = new Date(now.getTime() + IP_BLOCK_MS);
    await db
      .insert(ipBlock)
      .values({ ip, blockedUntil })
      .onConflictDoUpdate({
        target: ipBlock.ip,
        set: { blockedUntil },
      });
    await writeMonitorLog({
      event: "ip_lock",
      ip,
      userId,
      detail: "接続元を一時停止",
    });
  }

  if (!userId) {
    await writeMonitorLog({
      event: "login_failure",
      ip,
      detail: "ログイン失敗",
    });
    return;
  }

  const [current] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
  if (!current) {
    return;
  }

  const failCount = current.failedLoginCount + 1;
  const lockedUntil = nextLockUntil(failCount, ACCOUNT_FAIL_LIMIT, ACCOUNT_LOCK_MS, now);
  await db
    .update(user)
    .set({
      failedLoginCount: failCount,
      lockedUntil,
      updatedAt: now,
    })
    .where(eq(user.id, userId));

  await writeMonitorLog({
    event: lockedUntil ? "account_lock" : "login_failure",
    ip,
    userId,
    detail: lockedUntil ? "アカウントを一時ロック" : "ログイン失敗",
  });
}

export async function clearLoginFailures(userId: string) {
  await db
    .update(user)
    .set({
      failedLoginCount: 0,
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId));
}

export async function isCodeLocked(subject: string, now = new Date()): Promise<boolean> {
  const [row] = await db
    .select()
    .from(authThrottle)
    .where(eq(authThrottle.subject, subject))
    .limit(1);
  return isLocked(row?.lockedUntil, now);
}

export async function recordCodeFailure(subject: string, ip: string, event: string) {
  const now = new Date();
  const [row] = await db
    .select()
    .from(authThrottle)
    .where(eq(authThrottle.subject, subject))
    .limit(1);

  const failCount = (row?.failCount ?? 0) + 1;
  const lockedUntil = nextLockUntil(failCount, CODE_FAIL_LIMIT, CODE_LOCK_MS, now);

  await db
    .insert(authThrottle)
    .values({
      subject,
      failCount,
      lockedUntil,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: authThrottle.subject,
      set: {
        failCount,
        lockedUntil,
        updatedAt: now,
      },
    });

  await writeMonitorLog({
    event: lockedUntil ? "code_lock" : event,
    ip,
    detail: lockedUntil ? "認証コードを一時禁止" : "認証コード失敗または再発行",
  });

  return Boolean(lockedUntil);
}

export async function clearCodeFailures(subject: string) {
  await db.delete(authThrottle).where(eq(authThrottle.subject, subject));
}
