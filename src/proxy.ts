import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { operatorPath } from "@/lib/operator-path";

function notFound() {
  return new NextResponse(null, { status: 404 });
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const configured = operatorPath();

  if (path === "/operator" || path.startsWith("/operator/")) {
    return notFound();
  }

  if (!configured) {
    if (path === "/op" || path.startsWith("/op/")) {
      return notFound();
    }
    return NextResponse.next();
  }

  if (configured !== "/op" && (path === "/op" || path.startsWith("/op/"))) {
    return notFound();
  }

  if (path === configured) {
    const url = request.nextUrl.clone();
    url.pathname = "/op";
    return NextResponse.rewrite(url);
  }

  if (path.startsWith(`${configured}/`)) {
    return notFound();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
