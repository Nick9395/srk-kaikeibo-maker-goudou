import { canAccessBusiness, nextPathAfterLogin } from "@/lib/access";
import { APP_CATCHPHRASE, APP_NAME } from "@/lib/app";
import { getCurrentUser } from "@/lib/current";
import { redirect } from "next/navigation";
import { LoggedInShell } from "@/components/logged-in-shell";
import { EntryLink, PageShell } from "@/components/ui";

const ROLE_LABEL: Record<string, string> = {
  contractor: "契約者",
  tax_accountant: "税理士",
  staff: "担当者",
  viewer: "閲覧者",
};

export default async function Home() {
  const current = await getCurrentUser();

  if (!current) {
    return (
      <PageShell title={APP_NAME} subtitle={APP_CATCHPHRASE}>
        <div className="flex flex-col gap-3">
          <EntryLink href="/login">契約者ログイン</EntryLink>
          <EntryLink href="/login/member">メンバーログイン</EntryLink>
        </div>
      </PageShell>
    );
  }

  const next = nextPathAfterLogin(current);
  if (next !== "/") {
    redirect(next);
  }

  return (
    <LoggedInShell title="ホーム">
      <PageShell title="ホーム">
        <p className="text-zinc-700">
          {current.name}（{ROLE_LABEL[current.role]}）でログインしています。
        </p>
        {canAccessBusiness(current) ? (
          <p className="text-zinc-700">初期設定と帳簿の画面は、このあと足します。</p>
        ) : (
          <p className="text-zinc-700">業務を始める前に、アカウント設定を完了してください。</p>
        )}
      </PageShell>
    </LoggedInShell>
  );
}
