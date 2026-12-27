import { sendTwoFactorEmailAction, verifyTwoFactorAction } from "@/server/actions";
import { BackLink, ErrorText, Field, Notice, PageShell, SubmitButton, firstParam } from "@/components/ui";

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <PageShell title="二段階認証">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.sent) ? <Notice>登録メールへコードを送りました。</Notice> : null}
      <form action={sendTwoFactorEmailAction}>
        <SubmitButton>メールでコードを受け取る</SubmitButton>
      </form>
      <form action={verifyTwoFactorAction} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-zinc-800">
          方法
          <select className="min-h-11 rounded border border-zinc-300 bg-white px-3 py-2 text-base" name="method" defaultValue="otp">
            <option value="otp">メールコード</option>
            <option value="totp">認証アプリ</option>
            <option value="backup">バックアップコード</option>
          </select>
        </label>
        <Field label="コード" name="code" autoComplete="one-time-code" />
        <SubmitButton>確認する</SubmitButton>
      </form>
      <BackLink />
    </PageShell>
  );
}
