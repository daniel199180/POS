import { NextResponse } from "next/server.js";

export const config = {
  matcher: [
    {
      source: "/((?!(?:api|_next|sounds)(?:/|$)|(?:icon|appwrite)\\.svg$).*)",
      has: [{ type: "host", value: "agencia-pos\\.n2wanx\\.easypanel\\.host" }],
      // Keep background requests from already-open registers on their origin.
      missing: [
        { type: "header", key: "rsc" },
        { type: "header", key: "next-action" },
      ],
    },
  ],
};

export function proxy(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  // A display opened by a running register needs its same-origin BroadcastChannel.
  if (
    pathname === "/cliente-display" &&
    request.headers.get("sec-fetch-site") === "same-origin" &&
    request.nextUrl.searchParams.has("session")
  ) {
    return NextResponse.next();
  }

  return NextResponse.redirect(
    `https://pos.vcfashionschool.edu.bo${pathname}${search}`,
    { status: 307, headers: { "Cache-Control": "no-store" } },
  );
}
