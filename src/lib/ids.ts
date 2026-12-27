const ID_PATTERN = /^[a-z0-9]{8,24}$/;

export function normalizeId(value: string): string {
  return value.trim().toLowerCase();
}

export function validateLoginId(value: string): string | null {
  if (!ID_PATTERN.test(value)) {
    return "半角小文字と半角数字で、8〜24字にしてください";
  }
  return null;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function emailsMatch(left: string, right: string): boolean {
  return normalizeEmail(left) === normalizeEmail(right);
}

export function memberAuthEmail(companyId: string, loginId: string): string {
  return `member.${companyId}.${loginId}@kaikeibo.invalid`;
}
