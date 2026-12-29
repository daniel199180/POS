import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/appwrite/server";
import { getCurrentUserContext } from "@/lib/pos/auth";
import { getMcpVersion } from "@/lib/pos/mcp-settings";
import {
  canAuthorizeMcp,
  consentRedirect,
  issuer,
  oauthPost,
} from "@/lib/pos/mcp-oauth";

export function POST(request) {
  if (request.headers.get("origin") !== issuer)
    return new Response(null, { status: 403 });
  return oauthPost(request, async ({ ticket, decision }) => {
    const session = (await cookies()).get(SESSION_COOKIE)?.value;
    const context = await getCurrentUserContext({
      redirectToLogin: false,
    }).catch(() => null);
    if (!canAuthorizeMcp(context))
      return new Response("Acceso denegado.", { status: 403 });
    const target = consentRedirect(
      ticket,
      decision,
      session,
      context,
      await getMcpVersion(),
    );
    if (!target)
      return new Response(
        "Solicitud inválida o vencida. Reinicia la conexión desde ChatGPT.",
        { status: 400 },
      );
    return new Response(null, {
      status: 303,
      headers: {
        Location: target.href,
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
      },
    });
  });
}
