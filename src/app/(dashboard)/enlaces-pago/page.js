import PaymentLinksClient from "../payment-links-client";
import { getCurrentUserContext } from "@/lib/pos/auth";
import { getPosCatalog } from "@/lib/pos/catalog";

export default async function PaymentLinksPage() {
  const context = await getCurrentUserContext();
  const catalog = await getPosCatalog(context.userAgent, context);
  const branch = catalog.branches[0];

  if (!branch) {
    return (
      <div className="text-muted flex min-h-full items-center justify-center p-6 text-sm">
        No tienes una sucursal disponible para consultar enlaces de pago.
      </div>
    );
  }

  return (
    <section className="sie-page flex min-h-[calc(100dvh-72px)] flex-col gap-5 lg:min-h-[100dvh]">
      <header className="sie-top">
        <div>
          <h1>Enlaces de pago</h1>
          <p>Consulta el estado de los cobros por enlace.</p>
        </div>
      </header>
      <div className="rounded-card border-line flex flex-1 flex-col overflow-hidden border bg-white">
        <PaymentLinksClient
          branchId={branch.id}
          branchName={branch.name}
          showHistoryButton={false}
          branchOptions={catalog.branches}
          isAdmin={context.isAdmin}
        />
      </div>
    </section>
  );
}
