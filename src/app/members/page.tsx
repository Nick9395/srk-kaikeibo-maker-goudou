import { requireContractor } from "@/lib/current";
import {
  changeMemberLoginIdAction,
  changeMemberRoleAction,
  disableMemberAction,
  issueMemberAction,
  loadMembers,
  reissueMemberPasswordAction,
} from "@/server/actions";
import { LoggedInShell } from "@/components/logged-in-shell";
import { ErrorText, Field, Notice, PageShell, SubmitButton, TextLink, firstParam } from "@/components/ui";

const ROLE_LABEL: Record<string, string> = {
  contractor: "契約者",
  tax_accountant: "税理士",
  staff: "担当者",
  viewer: "閲覧者",
};

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireContractor();
  const params = await searchParams;
  const members = await loadMembers();

  return (
    <LoggedInShell title="ユーザー管理">
    <PageShell title="ユーザー管理">
      <ErrorText message={firstParam(params.error)} />
      {firstParam(params.saved) ? <Notice>保存しました。</Notice> : null}

      <form action={issueMemberAction} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-zinc-800">
          役割
          <select className="min-h-11 rounded border border-zinc-300 bg-white px-3 py-2 text-base" name="role" defaultValue="staff">
            <option value="tax_accountant">税理士</option>
            <option value="staff">担当者</option>
            <option value="viewer">閲覧者</option>
          </select>
        </label>
        <Field label="表示名" name="name" required={false} />
        <Field label="ユーザーID" name="loginId" />
        <Field label="パスワード" name="password" type="password" />
        <Field label="契約者のパスワード" name="contractorPassword" type="password" />
        <SubmitButton>発行する</SubmitButton>
      </form>

      <ul className="flex flex-col gap-6">
        {members
          .filter((member) => member.role !== "contractor")
          .map((member) => (
            <li key={member.id} className="flex flex-col gap-3 rounded border border-zinc-300 bg-white p-4">
              <p>
                {member.name} / {member.loginId} / {ROLE_LABEL[member.role]} /{" "}
                {member.isActive ? "有効" : "無効"}
              </p>
              <form action={changeMemberRoleAction} className="flex flex-col gap-2">
                <input type="hidden" name="memberId" value={member.id} />
                <select className="min-h-11 rounded border border-zinc-300 px-3 py-2 text-base" name="role" defaultValue={member.role}>
                  <option value="tax_accountant">税理士</option>
                  <option value="staff">担当者</option>
                  <option value="viewer">閲覧者</option>
                </select>
                <Field label="契約者のパスワード" name="contractorPassword" type="password" />
                <SubmitButton>権限を変更</SubmitButton>
              </form>
              <form action={changeMemberLoginIdAction} className="flex flex-col gap-2">
                <input type="hidden" name="memberId" value={member.id} />
                <Field label="新しいユーザーID" name="loginId" defaultValue={member.loginId ?? ""} />
                <SubmitButton>ユーザーIDを変更</SubmitButton>
              </form>
              <form action={reissueMemberPasswordAction} className="flex flex-col gap-2">
                <input type="hidden" name="memberId" value={member.id} />
                <Field label="新しいパスワード" name="password" type="password" />
                <Field label="契約者のパスワード" name="contractorPassword" type="password" />
                <SubmitButton>パスワードを再発行</SubmitButton>
              </form>
              {member.isActive ? (
                <form action={disableMemberAction} className="flex flex-col gap-2">
                  <input type="hidden" name="memberId" value={member.id} />
                  <Field label="契約者のパスワード" name="contractorPassword" type="password" />
                  <SubmitButton>無効化する</SubmitButton>
                </form>
              ) : null}
            </li>
          ))}
      </ul>
      <TextLink href="/">ホームへ戻る</TextLink>
    </PageShell>
    </LoggedInShell>
  );
}
