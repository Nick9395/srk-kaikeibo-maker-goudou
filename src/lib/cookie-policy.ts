export type SessionCookiePolicy = {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  prefix: string;
};

// セッション cookie の属性。本番だけ Secure と __Host- を付ける。
export function sessionCookiePolicy(isProduction: boolean): SessionCookiePolicy {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isProduction,
    prefix: isProduction ? "__Host-kaikeibo" : "kaikeibo",
  };
}

export function operatorCookieName(isProduction: boolean): string {
  return `${sessionCookiePolicy(isProduction).prefix}.operator_session`;
}
