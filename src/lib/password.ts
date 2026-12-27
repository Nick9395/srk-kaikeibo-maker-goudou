export const PASSWORD_SYMBOLS = "!@#$%^&*()-_=+[]{};:,.?/";

function isAllowedPasswordChar(char: string): boolean {
  return /[A-Za-z0-9]/.test(char) || PASSWORD_SYMBOLS.includes(char);
}

export function validatePassword(password: string): string | null {
  if (password.length < 12 || password.length > 24) {
    return "パスワードは12〜24字にしてください";
  }
  if (![...password].every(isAllowedPasswordChar)) {
    return "パスワードに使えない文字があります";
  }

  const kinds = [
    /[A-Za-z]/.test(password),
    /[0-9]/.test(password),
    [...password].some((char) => PASSWORD_SYMBOLS.includes(char)),
  ].filter(Boolean).length;

  if (kinds < 2) {
    return "英字、数字、記号のうち2種類以上を使ってください";
  }

  return null;
}
