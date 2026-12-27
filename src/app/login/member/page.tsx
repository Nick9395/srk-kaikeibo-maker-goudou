import { memberLoginAction } from "@/server/actions";
import { BackLink, ErrorText, Field, Notice, PageShell, SubmitButton, TextLink, firstParam } from "@/components/ui";

export default async function MemberLoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <PageShell title="メンバーログイン">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.changed) ? <Notice>パスワードを変更しました。再度ログインしてください。</Notice> : null}
      <form action={memberLoginAction} className="flex flex-col gap-4">
        <Field label="企業ID" name="companyCode" autoComplete="organization" />
        <Field label="ユーザーID" name="loginId" autoComplete="username" />
        <Field label="パスワード" name="password" type="password" autoComplete="current-password" />
        <SubmitButton>ログイン</SubmitButton>
      </form>
      <TextLink href="/login">契約者ログイン</TextLink>
      <BackLink />
    </PageShell>
  );
}
