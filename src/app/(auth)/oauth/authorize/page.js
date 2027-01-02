import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/appwrite/server";
import { getCurrentUserContext, UnauthorizedError } from "@/lib/pos/auth";
import { getMcpVersion } from "@/lib/pos/mcp-settings";
import {
  canAuthorizeMcp,
  consentTicket,
  parseAuthorization,
  productWriteScope,
  oauthClientName,
  verifyClientMetadata,
} from "@/lib/pos/mcp-oauth";
import { getLoginBrand } from "../../login/brand";
import LoginCard from "../../login/login-card";

export const metadata = {
  title: "Autorizar conexión al POS",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

function Panel({ children, clientName }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-6">
      <section className="rounded-card border-line w-full max-w-md space-y-5 border bg-white p-6 sm:p-8">
        <h1 className="text-xl font-bold tracking-tight">
          {clientName ? `Conectar ${clientName} al POS` : "Conectar al POS"}
        </h1>
        {children}
      </section>
    </main>
  );
}

export default async function Authorize({ searchParams }) {
  const params = parseAuthorization(await searchParams);
  if (!params)
    return (
      <Panel>
        La solicitud no es válida. Vuelve a iniciar la conexión desde
        Antigravity, Claude o ChatGPT.
      </Panel>
    );
  const mayWrite = params.scope.split(" ").includes(productWriteScope);
  const clientName = oauthClientName(params.client_id);
  if (!(await verifyClientMetadata(params.client_id).catch(() => false)))
    return (
      <Panel clientName={clientName}>
        No se pudo verificar la identidad de {clientName}. Inténtalo de nuevo en
        unos minutos.
      </Panel>
    );
  let context;
  try {
    context = await getCurrentUserContext({ redirectToLogin: false });
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return <LoginCard {...await getLoginBrand()} oauthClient={clientName} />;
    if (error.status !== 403) throw error;
  }
  if (!canAuthorizeMcp(context))
    return (
      <Panel clientName={clientName}>
        Necesitas una cuenta activa de administrador con sucursales asignadas o
        de superadministrador.
      </Panel>
    );
  const ticket = consentTicket(
    params,
    (await cookies()).get(SESSION_COOKIE)?.value,
    context,
    await getMcpVersion(),
  );
  if (!ticket)
    return (
      <Panel clientName={clientName}>
        Pide a un superadministrador que active el MCP del POS en
        Configuraciones antes de conectar {clientName}.
      </Panel>
    );
  return (
    <Panel clientName={clientName}>
      <p className="text-muted text-sm wrap-anywhere">
        Cuenta del POS · {context.user.email}
      </p>
      <div className="border-line bg-canvas rounded-lg border p-4 text-sm">
        <h2 className="font-semibold">
          Lectura ·{" "}
          {context.isSuperAdmin
            ? "Todas las sucursales"
            : "Tus sucursales asignadas"}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Ventas e ingresos diarios por forma de pago.</li>
          <li>Inventario, costos, precios y movimientos de productos.</li>
        </ul>
      </div>
      <p className="text-sm">
        {clientName} podrá consultar estos datos{" "}
        {params.scope.includes("offline_access")
          ? "durante 30 días, incluso si cierras sesión"
          : "durante 15 minutos"}
        . No podrá modificar ventas ni pagos.
      </p>
      {mayWrite && (
        <section className="rounded-lg border border-amber-500 p-4 text-sm">
          <h2 className="font-semibold">
            Permiso opcional para modificar productos
          </h2>
          <p className="mt-2">
            Permite crear, editar y desactivar productos, cambiar precios,
            costos, categorías, fotos y existencias. Los cambios individuales se
            aplican de inmediato. Los lotes requieren tu confirmación en el POS.
          </p>
        </section>
      )}
      <p className="text-muted text-sm">
        Si no iniciaste esta conexión, cancela. Puedes desconectar el POS desde{" "}
        {clientName}.
      </p>
      <form
        method="post"
        action="/api/oauth/consent"
        className="flex flex-wrap gap-2"
      >
        <input type="hidden" name="ticket" value={ticket} />
        <button
          className="border-control h-12 grow rounded-lg border px-3 font-medium"
          name="decision"
          value="deny"
        >
          Cancelar
        </button>
        <button
          className="bg-ink h-12 grow rounded-lg px-3 font-semibold text-white"
          name="decision"
          value="allow"
        >
          Autorizar solo lectura
        </button>
        {mayWrite && (
          <button
            className="bg-ink min-h-12 w-full rounded-lg px-3 py-2 font-semibold text-white"
            name="decision"
            value="allow-products"
          >
            Autorizar lectura y escritura de productos
          </button>
        )}
      </form>
    </Panel>
  );
}
