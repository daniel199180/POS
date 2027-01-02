import { z } from "zod/v4";
import { assertRateLimit } from "../security/rate-limit.js";
import {
  catalogOptions,
  productDetails,
  applyBulk,
  maxBulkItems,
  productErrorMessage,
  requestStatus,
  submitProducts,
} from "./mcp-products.js";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/);
const key = z
  .string()
  .regex(/^[a-zA-Z0-9._-]{8,100}$/)
  .describe(
    "Clave única de esta operación. Reutilízala solo al reintentar con idénticos datos.",
  );
const amount = z.number().nonnegative().max(999999999).multipleOf(0.01);
const fields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional(),
  categoryId: z
    .union([id, z.literal("")])
    .optional()
    .describe("ID de categoría activa o cadena vacía para quitarla."),
  barcode: z.string().trim().max(50).optional(),
  unit: z.enum(["unit", "kg", "liter", "meter"]).optional(),
  price: amount.describe("Precio en Bs"),
  cost: amount.optional(),
};
const levels = {
  quantity: amount.optional().describe("Cantidad final, no un incremento."),
  minStock: amount.optional(),
  maxStock: amount.optional(),
};
const create = { branchId: id, ...fields, ...levels };
const patch = {
  productId: id,
  ...fields,
  name: fields.name.optional(),
  price: amount.optional(),
};
const stock = {
  productId: id,
  ...levels,
  expectedQuantity: amount
    .optional()
    .describe(
      "Obligatoria al modificar quantity. Usa el valor actual de product_get.",
    ),
};
export const batchItem = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), ...create }),
  z.strictObject({ action: z.literal("update"), ...patch, ...stock }),
]);

export { productErrorMessage } from "./mcp-products.js";

export function registerProductTools(server, context) {
  if (!context.canWriteProducts || !context.mcpGrantId || !context.isAdmin)
    return;
  function register(
    name,
    description,
    shape,
    run,
    { read = false, destructive = false } = {},
  ) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: z.strictObject(shape),
        annotations: {
          readOnlyHint: read,
          destructiveHint: destructive,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (input) => {
        try {
          if (!read)
            assertRateLimit({
              namespace: "mcp-products",
              key: context.user.id,
              limit: 40,
              windowMs: 60000,
            });
          const result = await run(input);
          return {
            ...(result.error ? { isError: true } : {}),
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  (error.row ? `Fila ${error.row}: ` : "") +
                  productErrorMessage(error),
              },
            ],
          };
        }
      },
    );
  }
  register(
    "product_catalog_options",
    "Lista las sucursales autorizadas y categorías activas con sus IDs.",
    {},
    () => catalogOptions(context),
    { read: true },
  );
  register(
    "product_get",
    "Consulta por ID la ficha y existencias de origen, incluso de productos desactivados. Busca por SKU con inventory_stock.",
    { productId: id },
    ({ productId }) => productDetails(context, productId),
    { read: true },
  );
  register(
    "product_request_status",
    "Consulta el resultado de una operación o lote de esta conexión.",
    { requestId: z.string().regex(/^[a-f0-9]{32}$/) },
    ({ requestId }) => requestStatus(context, requestId),
    { read: true },
  );
  function single(name, action, description, shape, destructive) {
    register(
      name,
      description +
        (["create", "update", "stock"].includes(action)
          ? " Para varios productos usa product_batch_apply."
          : ""),
      { requestKey: key, ...shape },
      ({ requestKey, ...data }) =>
        submitProducts(context, requestKey, [{ action, ...data }]),
      { destructive },
    );
  }
  single(
    "product_create",
    "create",
    "Crea un producto en la sucursal indicada. El POS genera el SKU. El stock inicial predeterminado es cero.",
    create,
    false,
  );
  single(
    "product_update",
    "update",
    "Modifica solo los campos indicados de una ficha. Conserva SKU, sucursal de origen y stock.",
    patch,
    true,
  );
  single(
    "product_set_stock",
    "stock",
    "Ajusta existencias o límites de la sucursal de origen. Para cambiar quantity incluye expectedQuantity.",
    stock,
    true,
  );
  single(
    "product_deactivate",
    "deactivate",
    "Desactiva un producto y conserva sus ventas, movimientos e historial.",
    { productId: id },
    true,
  );
  single(
    "product_upload_image",
    "image",
    "Reemplaza la foto con los bytes de una imagen en base64 sin prefijo data URL, hasta 12 MiB.",
    {
      productId: id,
      mimeType: z.enum([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/heic",
        "image/heif",
      ]),
      base64: z.string().min(4).max(16777216),
    },
    true,
  );
  register(
    "product_batch_apply",
    `Aplica directamente de 1 a ${maxBulkItems} altas y ediciones con precios y existencias, sin enlaces. Para cambios de cantidad incluye expectedQuantity. Envía todos los cambios juntos. Guarda grupos de 20 en orden. Solo applied confirma el total. Si falla, revisa applied y error.row. Para reanudar repite exactamente los mismos datos y requestKey. Nunca reenvíes altas guardadas con otra clave.`,
    { requestKey: key, items: z.array(batchItem).min(1).max(maxBulkItems) },
    ({ requestKey, items }) => applyBulk(context, requestKey, items),
    { destructive: true },
  );
  register(
    "product_batch_prepare",
    "Solo si el usuario pide revisión manual. Para guardar directamente usa product_batch_apply. Prepara de 1 a 20 altas y ediciones. Devuelve una vista previa. Entrega confirmationUrl al usuario para que confirme personalmente en el POS en 10 minutos. No apliques los cambios individualmente ni afirmes que se guardaron mientras el estado sea pending.",
    { requestKey: key, items: z.array(batchItem).min(1).max(20) },
    ({ requestKey, items }) => submitProducts(context, requestKey, items, true),
  );
}
