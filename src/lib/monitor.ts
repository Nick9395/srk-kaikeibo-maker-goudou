import { db } from "@/db";
import { monitorLog } from "@/db/schema";
import { createId } from "./crypto";

export async function writeMonitorLog(input: {
  event: string;
  ip?: string | null;
  userId?: string | null;
  detail?: string | null;
}) {
  await db.insert(monitorLog).values({
    id: createId(),
    event: input.event,
    ip: input.ip ?? null,
    userId: input.userId ?? null,
    detail: input.detail ?? null,
  });
}
