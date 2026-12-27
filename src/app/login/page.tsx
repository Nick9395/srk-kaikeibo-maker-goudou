import { contractorLoginAction } from "@/server/actions";
import { BackLink, ErrorText, Field, Notice, PageShell, SubmitButton, TextLink, firstParam } from "@/components/ui";

export default async function ContractorLoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <PageShell title="契約者ログイン">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.reset) ? <Notice>パスワードを再設定しました。</Notice> : null}
      {firstParam(params.changed) ? <Notice>パスワードを変更しました。再度ログインしてください。</Notice> : null}
      <form action={contractorLoginAction} className="flex flex-col gap-4">
        <Field label="メールアドレス" name="email" type="email" autoComplete="username" />
        <Field label="パスワード" name="password" type="password" autoComplete="current-password" />
        <SubmitButton>ログイン</SubmitButton>
      </form>
      <TextLink href="/password/forgot">パスワードを忘れた場合</TextLink>
      <TextLink href="/login/member">メンバーログイン</TextLink>
      <BackLink />
    </PageShell>
  );
}
