export function operatorPath(): string | null {
  const raw = process.env.OPERATOR_PATH?.trim() ?? "";
  if (!raw.startsWith("/") || raw === "/" || raw.startsWith("//")) {
    return null;
  }
  if (raw === "/operator" || raw.startsWith("/operator/")) {
    return null;
  }
  return raw.replace(/\/+$/, "") || null;
}

export function operatorUrl(query = ""): string {
  const path = operatorPath() ?? "/";
  return query ? `${path}?${query}` : path;
}
