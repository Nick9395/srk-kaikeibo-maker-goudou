import { requestPasswordResetAction } from "@/server/actions";
import { BackLink, Field, Notice, PageShell, SubmitButton, TextLink, firstParam } from "@/components/ui";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <PageShell title="パスワード再設定">
      {firstParam(params.sent) ? (
        <Notice>登録がある場合は、再設定の案内を送りました。</Notice>
      ) : null}
      <form action={requestPasswordResetAction} className="flex flex-col gap-4">
        <Field label="メールアドレス" name="email" type="email" autoComplete="email" />
        <SubmitButton>案内を送る</SubmitButton>
      </form>
      <TextLink href="/login">ログインへ戻る</TextLink>
      <BackLink />
    </PageShell>
  );
}
