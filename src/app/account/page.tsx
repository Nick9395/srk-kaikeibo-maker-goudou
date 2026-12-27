import { registeredEmail, requiresTwoFactor } from "@/lib/access";
import { requireUser } from "@/lib/current";
import {
  enableEmailTwoFactorAction,
  loadAccountSessions,
  logoutAction,
  revokeOtherSessionsAction,
  startTotpAction,
  updateContactEmailAction,
  updateDisplayNameAction,
} from "@/server/actions";
import { LoggedInShell } from "@/components/logged-in-shell";
import { ErrorText, Field, Notice, PageShell, SubmitButton, TextLink, firstParam } from "@/components/ui";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requireUser();
  if (current.mustChangePassword) {
    const { redirect } = await import("next/navigation");
    redirect("/password/change");
  }
  const params = await searchParams;
  const sessions = await loadAccountSessions();
  const email = registeredEmail(current);

  return (
    <LoggedInShell title="アカウント設定">
    <PageShell title="アカウント設定">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.saved) ? <Notice>保存しました。</Notice> : null}
      {requiresTwoFactor(current.role) && !current.twoFactorEnabled ? (
        <Notice>契約者と税理士は、二段階認証を設定するまで業務画面に入れません。</Notice>
      ) : null}
      {requiresTwoFactor(current.role) && !email ? (
        <Notice>二段階認証を使うには、メールアドレスの登録が必要です。</Notice>
      ) : null}

      <form action={updateDisplayNameAction} className="flex flex-col gap-4">
        <Field label="表示名" name="name" defaultValue={current.name} />
        <SubmitButton>表示名を保存</SubmitButton>
      </form>

      <form action={updateContactEmailAction} className="flex flex-col gap-4">
        <Field
          label="メールアドレス"
          name="email"
          type="email"
          defaultValue={email ?? ""}
        />
        {current.role === "contractor" ? (
          <Field label="確認用パスワード" name="password" type="password" />
        ) : (
          <input type="hidden" name="password" value="" />
        )}
        <SubmitButton>メールアドレスを保存</SubmitButton>
      </form>

      <form action={enableEmailTwoFactorAction} className="flex flex-col gap-4">
        <Field label="パスワード" name="password" type="password" />
        <SubmitButton>メールコードの二段階認証を有効にする</SubmitButton>
      </form>

      <form action={startTotpAction} className="flex flex-col gap-4">
        <Field label="パスワード" name="password" type="password" />
        <SubmitButton>認証アプリの登録を始める</SubmitButton>
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">ログイン中の端末</h2>
        <ul className="flex flex-col gap-2 text-sm text-zinc-700">
          {sessions.map((item) => (
            <li key={item.id}>
              {item.createdAt} / {item.ipAddress ?? "不明"} / {item.userAgent ?? "不明"}
            </li>
          ))}
        </ul>
        <form action={revokeOtherSessionsAction}>
          <SubmitButton>他の端末をログアウト</SubmitButton>
        </form>
      </section>

      <TextLink href="/password/change">パスワードを変更する</TextLink>
      <TextLink href="/">ホームへ戻る</TextLink>
      <form action={logoutAction}>
        <SubmitButton>ログアウト</SubmitButton>
      </form>
    </PageShell>
    </LoggedInShell>
  );
}
