import { getCurrentUserContext, UnauthorizedError } from "@/lib/pos/auth";
import { reviewBatch } from "@/lib/pos/mcp-products";
import { getLoginBrand } from "../../../login/brand";
import LoginCard from "../../../login/login-card";

export const metadata = {
  title: "Revisar productos · POS",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};
const labels = {
  name: "Nombre",
  description: "Descripción",
  price: "Precio (Bs)",
  cost: "Costo (Bs)",
  barcode: "Código de barras",
  categoryId: "Categoría",
  unit: "Unidad",
  quantity: "Existencias",
  minStock: "Mínimo",
  maxStock: "Máximo",
};
const reviewErrors = new Map([
  [
    "conflict",
    "Hay un conflicto de datos. Consulta el estado antes de reintentar.",
  ],
  ["missing", "El producto o la sucursal ya no está disponible."],
  ["exhausted", "Se agotó la numeración de SKU de la sucursal."],
  ["sequence", "Revisa el contador de SKU de la sucursal."],
  ["stock", "Las existencias cambiaron. Solicita una nueva vista previa."],
  ["stale", "Los datos cambiaron. Solicita una nueva vista previa."],
  ["category", "La categoría ya no está disponible."],
]);
const titles = {
  pending: "Revisa los cambios",
  applied: "Cambios guardados",
  cancelled: "Lote cancelado",
  expired: "Lote vencido",
};
function Panel({ children }) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl space-y-4 px-4 py-8">
      {children}
    </main>
  );
}
export default async function BatchReview({ params, searchParams }) {
  const { id } = await params;
  const { error, row } = await searchParams;
  let session, batch;
  try {
    session = await getCurrentUserContext({ redirectToLogin: false });
    batch = await reviewBatch(session, id);
  } catch (e) {
    if (e instanceof UnauthorizedError)
      return <LoginCard {...await getLoginBrand()} reviewBatch />;
    return (
      <Panel>
        <h1 className="text-xl font-bold">Lote no disponible</h1>
        <p>
          Verifica que estás usando la misma cuenta del POS y que la conexión
          sigue activa.
        </p>
      </Panel>
    );
  }
  const pending = batch.status === "pending";
  return (
    <Panel>
      <header>
        <p className="text-muted text-sm wrap-anywhere">
          {batch.clientName} · {session.user.email}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{titles[batch.status]}</h1>
        {pending && (
          <p className="mt-2 text-sm">
            Confirma solo si solicitaste estos cambios. El enlace vence a las{" "}
            {new Date(batch.expiresAt).toLocaleTimeString("es-BO", {
              timeZone: "America/La_Paz",
            })}{" "}
            de Bolivia.
          </p>
        )}
        {error && pending && (
          <p role="alert" className="mt-3 rounded-lg border border-red-500 p-3">
            {Number.isInteger(Number(row)) &&
            row > 0 &&
            row <= batch.rows.length
              ? `Fila ${Number(row)}. `
              : ""}
            No se pudo confirmar el lote.{" "}
            {reviewErrors.get(error) ??
              "Verifica el estado antes de reintentar."}
          </p>
        )}
      </header>
      {batch.rows.map((row, index) => (
        <article
          key={index}
          className="border-line rounded-card border bg-white p-4 wrap-anywhere"
        >
          <p className="text-muted text-xs">
            {index + 1} · {row.action === "create" ? "Alta" : "Edición"} ·{" "}
            {row.branchName || row.branchId} {row.sku && " · " + row.sku}
          </p>
          <h2 className="mt-1 font-semibold">{row.name}</h2>
          {row.changes?.map((change) => (
            <div
              key={change.field}
              className="border-line mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 border-t pt-2 text-sm"
            >
              <span>{labels[change.field] || change.field}</span>
              <div>
                {change.before != null && (
                  <>
                    <s className="text-muted">{String(change.before)}</s>
                    {" → "}
                  </>
                )}
                <strong>
                  {change.after === "" ? "Vacío" : String(change.after)}
                </strong>
              </div>
            </div>
          ))}
        </article>
      ))}
      {pending && (
        <form
          method="post"
          action="/api/mcp/products/confirm"
          className="flex flex-wrap gap-3"
        >
          <input type="hidden" name="id" value={id} />
          <button
            className="border-control min-h-12 grow rounded-lg border px-4 font-medium"
            name="decision"
            value="cancel"
          >
            Cancelar lote
          </button>
          <button
            className="bg-ink min-h-12 grow rounded-lg px-4 font-semibold text-white"
            name="decision"
            value="approve"
          >
            Confirmar {batch.rows.length}{" "}
            {batch.rows.length === 1 ? "producto" : "productos"}
          </button>
        </form>
      )}
    </Panel>
  );
}
