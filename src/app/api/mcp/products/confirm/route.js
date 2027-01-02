import { getCurrentUserContext } from "@/lib/pos/auth";
import { issuer } from "@/lib/pos/mcp-oauth";
import { decideBatch } from "@/lib/pos/mcp-products";

export async function POST(request) {
  if (
    request.headers.get("origin") !== issuer ||
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
  )
    return new Response(null, { status: 403 });
  const context = await getCurrentUserContext({ redirectToLogin: false }).catch(
    () => null,
  );
  if (!context?.isAdmin) return new Response(null, { status: 403 });
  const form = await request.formData();
  const id = form.get("id");
  if (!/^[a-f0-9]{32}$/.test(id)) return new Response(null, { status: 400 });
  const target = new URL("/mcp/productos/" + id, issuer);
  try {
    await decideBatch(context, id, form.get("decision"));
  } catch {
    target.searchParams.set("error", "1");
  }
  return Response.redirect(target, 303);
}
