import { requireUser } from "@/lib/current";
import { readBackupCodes } from "@/server/actions";
import { LoggedInShell } from "@/components/logged-in-shell";
import { Notice, PageShell, TextLink } from "@/components/ui";

export default async function BackupCodesPage() {
  await requireUser();
  const codes = await readBackupCodes();
  return (
    <LoggedInShell title="バックアップコード">
    <PageShell title="バックアップコード">
      <Notice>このコードは一度だけ表示します。安全な場所へ控えてください。</Notice>
      <ul className="flex flex-col gap-1 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <TextLink href="/account">アカウント設定へ戻る</TextLink>
    </PageShell>
    </LoggedInShell>
  );
}
