import { signupAction } from "@/server/actions";
import { BackLink, ErrorText, Field, PageShell, SubmitButton, firstParam } from "@/components/ui";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = firstParam(params.token) ?? "";
  return (
    <PageShell title="契約者サインアップ">
      <ErrorText message={firstParam(params.error)} />
      <form action={signupAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <Field label="名前" name="name" autoComplete="name" />
        <Field label="企業ID" name="companyCode" autoComplete="organization" />
        <Field label="メールアドレス" name="email" type="email" autoComplete="email" />
        <Field label="パスワード" name="password" type="password" autoComplete="new-password" />
        <SubmitButton>登録する</SubmitButton>
      </form>
      <BackLink />
    </PageShell>
  );
}
