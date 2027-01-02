import { getCurrentUserContext } from "@/lib/pos/auth";
import { issuer } from "@/lib/pos/mcp-oauth";
import { decideBatch } from "@/lib/pos/mcp-products";

function reviewError(error) {
  if (error.code === 409) return "conflict";
  if (error.code === 404) return "missing";
  if (error.message?.startsWith("Se agotó la numeración")) return "exhausted";
  if (error.message?.includes("contador de SKU")) return "sequence";
  if (error.message?.startsWith("Las existencias cambiaron")) return "stock";
  if (error.message?.startsWith("Los datos cambiaron")) return "stale";
  if (error.message?.startsWith("La categoría")) return "category";
  return "1";
}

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
  } catch (error) {
    target.searchParams.set("error", reviewError(error));
    if (error.row) target.searchParams.set("row", String(error.row));
  }
  return Response.redirect(target, 303);
}
