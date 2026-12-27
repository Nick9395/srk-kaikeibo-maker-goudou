import { requireUser } from "@/lib/current";
import { confirmTotpAction, readTotpUri } from "@/server/actions";
import { LoggedInShell } from "@/components/logged-in-shell";
import { ErrorText, Field, Notice, PageShell, SubmitButton, firstParam } from "@/components/ui";

export default async function TotpSetupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const uri = await readTotpUri();
  return (
    <LoggedInShell title="認証アプリの登録">
    <PageShell title="認証アプリの登録">
      <ErrorText message={firstParam(params.error)} />
      <Notice>認証アプリに次の登録用文字列を入れてください。</Notice>
      <p className="break-all rounded border border-zinc-300 bg-white p-3 text-sm">{uri}</p>
      <form action={confirmTotpAction} className="flex flex-col gap-4">
        <Field label="認証アプリのコード" name="code" autoComplete="one-time-code" />
        <SubmitButton>登録を完了する</SubmitButton>
      </form>
    </PageShell>
    </LoggedInShell>
  );
}
