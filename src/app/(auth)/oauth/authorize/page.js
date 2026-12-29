import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/appwrite/server";
import { getCurrentUserContext, UnauthorizedError } from "@/lib/pos/auth";
import { getMcpVersion } from "@/lib/pos/mcp-settings";
import {
  canAuthorizeMcp,
  consentTicket,
  parseAuthorization,
  verifyClientMetadata,
} from "@/lib/pos/mcp-oauth";
import { getLoginBrand } from "../../login/brand";
import LoginCard from "../../login/login-card";

export const metadata = {
  title: "Conectar ChatGPT al POS",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

function Panel({ children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-6">
      <section className="rounded-card border-line w-full max-w-md space-y-5 border bg-white p-6 sm:p-8">
        <h1 className="text-xl font-bold tracking-tight">
          Conectar ChatGPT al POS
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
        La solicitud no es válida. Inicia la conexión desde ChatGPT.
      </Panel>
    );
  if (!(await verifyClientMetadata().catch(() => false)))
    return (
      <Panel>
        No se pudo verificar la identidad de ChatGPT. Inténtalo de nuevo en unos
        minutos.
      </Panel>
    );
  let context;
  try {
    context = await getCurrentUserContext({ redirectToLogin: false });
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return <LoginCard {...await getLoginBrand()} oauth />;
    if (error.status !== 403) throw error;
  }
  if (!canAuthorizeMcp(context))
    return (
      <Panel>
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
      <Panel>
        Pide a un superadministrador que active el MCP del POS en
        Configuraciones antes de conectar ChatGPT.
      </Panel>
    );
  return (
    <Panel>
      <p className="text-muted text-sm wrap-anywhere">
        Cuenta del POS · {context.user.email}
      </p>
      <div className="border-line bg-canvas rounded-lg border p-4 text-sm">
        <h2 className="font-semibold">
          Solo lectura ·{" "}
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
        ChatGPT podrá consultar estos datos{" "}
        {params.scope.includes("offline_access")
          ? "durante 30 días, incluso si cierras sesión"
          : "durante 15 minutos"}
        . No podrá modificar ventas ni existencias.
      </p>
      <p className="text-muted text-sm">
        Si no iniciaste esta conexión, cancela. Puedes desconectar el POS desde
        ChatGPT.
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
          Autorizar lectura
        </button>
      </form>
    </Panel>
  );
}
