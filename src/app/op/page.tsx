import { requireOperator } from "@/lib/operator";
import {
  inviteContractorAction,
  loadMonitorLogs,
  operatorLogoutAction,
  sendOperatorCodeAction,
  verifyOperatorCodeAction,
} from "@/server/actions";
import {
  BackLink,
  ErrorText,
  Field,
  Notice,
  PageShell,
  SubmitButton,
  firstParam,
} from "@/components/ui";

export default async function OperatorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const operator = await requireOperator();

  if (!operator) {
    return (
      <PageShell title="アプリ運営ログイン">
        <ErrorText message={firstParam(params.error)} />
        {firstParam(params.sent) ? <Notice>運営メールへコードを送りました。</Notice> : null}
        <form action={sendOperatorCodeAction}>
          <SubmitButton>コードを送る</SubmitButton>
        </form>
        <form action={verifyOperatorCodeAction} className="flex flex-col gap-4">
          <Field label="コード" name="code" autoComplete="one-time-code" />
          <SubmitButton>ログイン</SubmitButton>
        </form>
        <BackLink />
      </PageShell>
    );
  }

  const logs = await loadMonitorLogs();
  return (
    <PageShell title="アプリ運営">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.sent) ? <Notice>招待メールを送りました。</Notice> : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-medium">契約者への招待</h2>
        <form action={inviteContractorAction} className="flex flex-col gap-4">
          <Field label="契約者のメールアドレス" name="email" type="email" />
          <SubmitButton>招待する</SubmitButton>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">監視ログ</h2>
        <ul className="flex flex-col gap-2 text-sm text-zinc-700">
          {logs.map((log) => (
            <li key={log.id} className="break-all">
              {log.createdAt.toISOString()} / {log.event} / {log.ip ?? "-"} / {log.detail ?? "-"}
            </li>
          ))}
        </ul>
      </section>

      <form action={operatorLogoutAction}>
        <SubmitButton>ログアウト</SubmitButton>
      </form>
    </PageShell>
  );
}
