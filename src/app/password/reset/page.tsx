import { resetPasswordAction } from "@/server/actions";
import { BackLink, ErrorText, Field, PageShell, SubmitButton, firstParam } from "@/components/ui";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <PageShell title="新しいパスワード">
      <ErrorText message={firstParam(params.error)} />
      <form action={resetPasswordAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={firstParam(params.token) ?? ""} />
        <Field label="新しいパスワード" name="password" type="password" autoComplete="new-password" />
        <SubmitButton>再設定する</SubmitButton>
      </form>
      <BackLink />
    </PageShell>
  );
}
