import { requireUser } from "@/lib/current";
import { changePasswordAction } from "@/server/actions";
import { LoggedInShell } from "@/components/logged-in-shell";
import { ErrorText, Field, Notice, PageShell, SubmitButton, firstParam } from "@/components/ui";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requireUser();
  const params = await searchParams;
  return (
    <LoggedInShell title="パスワード変更">
    <PageShell title="パスワード変更">
      {current.mustChangePassword ? (
        <Notice>初回ログインのため、本人のパスワードへ変更してください。</Notice>
      ) : null}
      <ErrorText message={firstParam(params.error)} />
      <form action={changePasswordAction} className="flex flex-col gap-4">
        <Field label="現在のパスワード" name="currentPassword" type="password" autoComplete="current-password" />
        <Field label="新しいパスワード" name="password" type="password" autoComplete="new-password" />
        <SubmitButton>変更する</SubmitButton>
      </form>
    </PageShell>
    </LoggedInShell>
  );
}
