import type { ReactNode } from "react";
import { requireUser } from "@/lib/current";
import { UserNav } from "./user-nav";

export async function LoggedInShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const current = await requireUser();
  return (
    <div className="user-app">
      <UserNav title={title} canManageUsers={current.role === "contractor"} />
      <div className="user-main">{children}</div>
    </div>
  );
}
