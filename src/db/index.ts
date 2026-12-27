import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let client: ReturnType<typeof postgres> | undefined;
let database: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (database) {
    return database;
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL が設定されていません");
  }

  client = postgres(url, { max: 10 });
  database = drizzle(client, { schema });
  return database;
}

export const db = new Proxy({} as ReturnType<typeof getDb>, {
  get(_target, property, receiver) {
    return Reflect.get(getDb(), property, receiver);
  },
});

// 試験のあとで接続を閉じる。
export async function closeDb() {
  if (!client) {
    return;
  }
  await client.end({ timeout: 5 });
  client = undefined;
  database = undefined;
}
