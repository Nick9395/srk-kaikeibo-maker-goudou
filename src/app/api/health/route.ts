import { NextResponse } from "next/server";

// プロセスが応答すれば 200 を返す。顧客データは出さない。
export function GET() {
  return NextResponse.json({ ok: true });
}
