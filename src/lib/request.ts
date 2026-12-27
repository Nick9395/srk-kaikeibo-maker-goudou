import { headers } from "next/headers";
import { GENERIC_ERROR } from "./messages";

export async function clientIp(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "local";
  }
  return headerList.get("x-real-ip") ?? "local";
}

export async function assertSameOrigin() {
  const headerList = await headers();
  const origin = headerList.get("origin");
  const expected = process.env.BETTER_AUTH_URL;
  if (!expected) {
    throw new Error(GENERIC_ERROR);
  }
  if (origin && origin !== expected) {
    throw new Error(GENERIC_ERROR);
  }
}

export function appUrl(path: string): string {
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  return `${base}${path}`;
}
