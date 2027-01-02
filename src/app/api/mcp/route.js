import { challenge, equalSecret, accessContext } from "@/lib/pos/mcp-oauth";
import { registerProductTools } from "@/lib/pos/mcp-product-tools";
import { oauthStore } from "@/lib/pos/mcp-oauth-store";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod/v4";
import { getAgentDailyReport } from "@/lib/pos/agent-reports";
import {
  getAgentInventoryMovementsReport,
  getAgentInventoryReport,
  getAgentInventoryStock,
} from "@/lib/pos/agent-inventory";
import { getMcpAccessToken } from "@/lib/pos/mcp-settings";

export const runtime = "nodejs";

async function authenticate(request) {
  const header = request.headers.get("authorization") || "";
  const received = header.replace(/^Bearer\s+/i, "");
  if (!received) return null;
  if (/^Bearer\s+pos_at\./i.test(header)) {
    const context = await accessContext(received, oauthStore);
    if (context) return context;
  }
  const manual = await getMcpAccessToken(
    request.headers.get("user-agent") || "",
  );
  if (!equalSecret(received, manual)) return null;
  // The existing global integration token keeps its original report access.
  return {
    user: { id: "agent-report", name: "Agent report", email: "" },
    profile: { role: "super_admin", name: "Agent report" },
    userAgent: "agent-report-mcp",
    isAdmin: true,
    isSuperAdmin: true,
    canViewAnalytics: true,
    allowedBranchIds: [],
  };
}

function createServer(context) {
  const server = new McpServer({
    name: "pos-income-agent",
    version: "1.0.0",
  });

  server.registerTool(
    "daily_income_report",
    {
      description:
        "Devuelve el reporte diario por sucursal en bolivianos, separado por efectivo, QR, tarjeta, productos/materiales y mensualidades, además de alertas de stock bajo.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe(
            "Fecha local de Bolivia en formato YYYY-MM-DD. Si se omite usa hoy.",
          ),
      },
    },
    async ({ date }) => {
      const report = await getAgentDailyReport(context, { date });
      return {
        content: [{ type: "text", text: JSON.stringify(report) }],
        structuredContent: report,
      };
    },
  );

  const branchId = z
    .string()
    .min(1)
    .optional()
    .describe(
      "ID de sucursal. Si se omite, incluye todas las sucursales autorizadas.",
    );
  const page = z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Página de resultados; inicia en 1.");
  const pageSize = z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Registros por página; máximo 100.");
  const date = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Fecha local en formato YYYY-MM-DD.");
  const result = (report) => ({
    content: [{ type: "text", text: JSON.stringify(report) }],
    structuredContent: report,
  });

  server.registerTool(
    "inventory_stock",
    {
      description:
        "Consulta existencias actuales de productos activos por sucursal, con SKU, cantidad, mínimos y estado. Permite buscar y paginar.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        branchId,
        search: z
          .string()
          .max(200)
          .optional()
          .describe("Busca por nombre, SKU o código de barras."),
        status: z
          .enum(["all", "in_stock", "low_stock", "out_of_stock"])
          .optional()
          .describe("Filtra por disponibilidad."),
        page,
        pageSize,
      },
    },
    async (filters) => result(await getAgentInventoryStock(context, filters)),
  );

  server.registerTool(
    "inventory_report",
    {
      description:
        "Resume el inventario actual por sucursal: productos disponibles, stock bajo y agotados, valor conocido al costo y hasta 100 alertas. Para todas las alertas usa inventory_stock con status y páginas.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: { branchId },
    },
    async (filters) => result(await getAgentInventoryReport(context, filters)),
  );

  server.registerTool(
    "inventory_movements_report",
    {
      description:
        "Reporta entradas, salidas, ajustes y transferencias de inventario por período y sucursal. Devuelve totales completos y movimientos paginados.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        dateFrom: date.describe(
          "Inicio del período. Por defecto, hace 29 días.",
        ),
        dateTo: date.describe("Fin del período. Por defecto, hoy."),
        branchId,
        productId: z.string().min(1).optional().describe("ID del producto."),
        page,
        pageSize,
      },
    },
    async (filters) =>
      result(await getAgentInventoryMovementsReport(context, filters)),
  );

  registerProductTools(server,context);
  return server;
}

export async function POST(request) {
  const context = await authenticate(request);
  if (!context) return challenge();

  const server = createServer(context);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function GET(request) {
  if (!(await authenticate(request))) return challenge();
  return Response.json(
    { message: "Usa POST para el endpoint MCP." },
    { status: 405 },
  );
}

export async function DELETE(request) {
  if (!(await authenticate(request))) return challenge();
  return Response.json(
    { message: "Sesiones stateless; no hay nada que cerrar." },
    { status: 405 },
  );
}
