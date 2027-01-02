import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import sharp from "sharp";
import { InputFile } from "node-appwrite/file";
import { createAdminClient } from "../appwrite/admin.js";
import { appwriteConfig } from "../appwrite/config.js";
import { withTransactionRetry } from "../appwrite/transaction.js";
import { getAuditChanges, withAudit } from "./audit-writer.js";
import {
  reserveProductSkus,
  supportsProductSku,
  assertValidCategory,
  getExistingStock,
  getSkuBranch,
  sanitizeProductInput,
} from "./management.js";
import { compressProductImage } from "./product-images.js";
import { decryptCredentials, encryptCredentials } from "./payments.js";
import { readReportDocuments } from "./report-data.js";
import { issuer, oauthClientName } from "./mcp-oauth.js";
import { oauthStore } from "./mcp-oauth-store.js";

const { databaseId, collections, storageBucket: bucketId } = appwriteConfig;
const doc = (collectionId, documentId) => ({
  databaseId,
  collectionId,
  documentId,
});
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const productKeys = [
  "name",
  "description",
  "price",
  "cost",
  "categoryId",
  "unit",
  "barcode",
];
const stockKeys = ["quantity", "minStock", "maxStock"];
const select = (obj, keys) =>
  Object.fromEntries(
    keys.filter((key) => obj[key] !== undefined).map((key) => [key, obj[key]]),
  );

export class ProductRequestError extends Error {}
export function productErrorMessage(error) {
  if (
    error instanceof ProductRequestError ||
    (error.status === 400 && !error.code)
  )
    return error.message;
  if (error.status === 429)
    return "Demasiadas solicitudes. Intenta de nuevo en un minuto.";
  if (error.code === 404 || error.status === 403)
    return "Producto o sucursal no disponible.";
  if (error.code === 409)
    return "Hay un conflicto de datos. Consulta el estado antes de reintentar.";
  return "No se pudo verificar el resultado. Reintenta con la misma clave y los mismos datos.";
}

function requireValid(ok, message = "Operación de producto no autorizada.") {
  if (!ok) throw new ProductRequestError(message);
}

function authorize(context, branchId) {
  requireValid(
    context?.canWriteProducts &&
      context.isAdmin &&
      context.mcpGrantId &&
      context.user?.id,
  );
  if (branchId !== undefined) {
    requireValid(
      branchId &&
        (context.isSuperAdmin || context.allowedBranchIds.includes(branchId)),
      "Producto o sucursal no disponible.",
    );
  }
}

async function getProduct(db, context, productId) {
  authorize(context);
  const product = await db.getDocument(doc(collections.products, productId));
  authorize(context, product.originBranchId || "");
  return product;
}

export async function catalogOptions(context) {
  authorize(context);
  const { databases } = createAdminClient(context.userAgent);
  const active = [Query.equal("isActive", true), Query.orderAsc("$id")];
  const branches = await readReportDocuments(databases, collections.branches, [
    ...active,
    ...(context.isSuperAdmin
      ? []
      : [Query.equal("$id", context.allowedBranchIds)]),
  ]);
  const categories = await readReportDocuments(
    databases,
    collections.categories,
    active,
  );
  return {
    branches: branches.map((b) => ({
      id: b.$id,
      name: b.name,
      code: b.code,
      canCreateProducts: supportsProductSku(b),
    })),
    categories: categories.map((c) => ({ id: c.$id, name: c.name })),
  };
}

export async function productDetails(context, productId) {
  const { databases } = createAdminClient(context.userAgent);
  const product = await getProduct(databases, context, productId);
  const stock = await getExistingStock(
    databases,
    productId,
    product.originBranchId,
  );
  return {
    productId,
    ...select(product, [...productKeys, "sku", "isActive", "originBranchId"]),
    hasImage: Boolean(product.imageFileId),
    stock: { quantity: 0, minStock: 0, ...select(stock || {}, stockKeys) },
  };
}

// Never run a sparse MCP patch through the full-form stock defaults.
export async function planProduct(db, context, item, lookups) {
  authorize(context);
  const create = item.action === "create";
  const before = create ? null : await getProduct(db, context, item.productId);
  const branchId = create ? item.branchId : before.originBranchId;
  authorize(context, branchId);
  let info = lookups?.branches.get(branchId);
  if (!info || (create && !info.prefix)) {
    info = create
      ? await getSkuBranch(db, context, branchId)
      : {
          branch: await db.getDocument(doc(collections.branches, branchId)),
        };
    lookups?.branches.set(branchId, info);
  }
  const { branch, prefix } = info;
  requireValid(branch.isActive, "La sucursal está inactiva.");
  if (item.categoryId && !lookups?.categories.has(item.categoryId)) {
    await assertValidCategory(db, item.categoryId);
    lookups?.categories.add(item.categoryId);
  }
  const changes = select(item, productKeys);
  if (item.action === "deactivate") changes.isActive = false;
  if (item.action === "image") changes.imageFileId = item.imageFileId;
  const stockPatch = select(item, stockKeys);
  if (create) {
    stockPatch.quantity ??= 0;
    stockPatch.minStock ??= 0;
  }
  const modifiesStock = Object.keys(stockPatch).length > 0;
  requireValid(
    modifiesStock || Object.keys(changes).length,
    "Indica al menos un campo para modificar.",
  );
  const stock =
    !create && modifiesStock
      ? await getExistingStock(db, item.productId, branchId)
      : null;
  if (!create && item.quantity !== undefined) {
    requireValid(
      item.expectedQuantity === (stock?.quantity ?? 0),
      "Las existencias cambiaron. Consulta product_get y vuelve a confirmar la cantidad actual.",
    );
  }
  const min = stockPatch.minStock ?? stock?.minStock ?? 0;
  const max = stockPatch.maxStock ?? stock?.maxStock;
  requireValid(
    max == null || max === 0 || max >= min,
    "El máximo no puede ser menor que el mínimo.",
  );
  const preview = {
    action: item.action,
    branchId,
    branchName: branch.name,
    productId: before?.$id,
    sku: before?.sku,
    name: before?.name ?? item.name,
    changes: [
      ...getAuditChanges("product", before, changes),
      ...getAuditChanges("stock", stock, stockPatch),
    ],
    version: digest([
      before?.$updatedAt,
      stock?.$updatedAt,
      branchId,
      branch.name,
      changes,
      stockPatch,
    ]),
  };
  return {
    branch,
    prefix,
    before,
    stock,
    changes,
    stockPatch,
    modifiesStock,
    preview,
  };
}

export async function applyProduct(db, context, plan) {
  authorize(context, plan.branch.$id);
  const {
    branch,
    prefix,
    before,
    stock,
    changes,
    stockPatch,
    modifiesStock,
    preview,
  } = plan;
  const branchId = branch.$id;
  const productId = before?.$id ?? ID.unique();
  const sku = before
    ? before.sku
    : (plan.reservedSku ??
      (await reserveProductSkus(db, branchId, prefix, 1))[0]);
  const name = changes.name ?? before.name;
  const audit = {
    entityId: productId,
    entityName: name,
    branchId,
    branchName: branch.name,
    transactional: true,
  };
  const product = before
    ? changes
    : sanitizeProductInput(changes, { sku, originBranchId: branchId }).product;
  const previousQty = stock?.quantity ?? 0;
  const newQty = stockPatch.quantity ?? previousQty;
  const reason = before
    ? "Ajuste de existencias por MCP"
    : "Existencias iniciales por MCP";
  const stockChanges = {
    before: stock || {},
    after: { ...stockPatch, reason },
  };
  const actions = {
    create: "product.create",
    update: "product.update",
    deactivate: "product.deactivate",
    image: "product.image.update",
  };
  const hasProductFields = Object.keys(product).length > 0;
  // A combined edit gets one audit entry containing both sets of changes.
  // This keeps even 20 initial stock movements inside the transaction limit.
  const event = hasProductFields
    ? {
        ...audit,
        entityType: "product",
        action: actions[preview.action],
        before: before || {},
        after: product,
        stockChanges: modifiesStock ? stockChanges : undefined,
      }
    : {
        ...audit,
        entityType: "stock",
        action: "stock.adjust",
        ...stockChanges,
      };
  await withAudit(db, context, event, async () => {
    if (hasProductFields) {
      const ref = doc(collections.products, productId);
      if (before) await db.updateDocument({ ...ref, data: product });
      else await db.createDocument({ ...ref, data: product, permissions: [] });
    }
    if (!modifiesStock) return;
    if (stock)
      await db.updateDocument({
        ...doc(collections.stock, stock.$id),
        data: stockPatch,
      });
    else
      await db.createDocument({
        ...doc(collections.stock, ID.unique()),
        permissions: [],
        data: {
          productId,
          branchId,
          quantity: 0,
          minStock: 0,
          ...stockPatch,
        },
      });
    if (newQty !== previousQty)
      await db.createDocument({
        ...doc(collections.stockMovements, ID.unique()),
        permissions: [],
        data: {
          productId,
          branchId,
          type: before ? "adjustment" : "in",
          quantity: Math.abs(newQty - previousQty),
          previousQty,
          newQty,
          reason,
          userId: context.user.id,
          profileId: context.profile.id,
        },
      });
  });
  return {
    productId,
    sku,
    name,
    branchId,
    action: preview.action,
    ...stockPatch,
  };
}

const requestRef = (id) => doc(collections.mcpProductRequests, id);
const validId = (id) => /^[a-f0-9]{32}$/.test(id);
async function readRequest(db, id) {
  requireValid(validId(id));
  try {
    const row = await db.getDocument(requestRef(id));
    const record = decryptCredentials(row.encryptedPayload);
    requireValid(record.id === id);
    return record;
  } catch (e) {
    if (e.code === 404) return null;
    throw e;
  }
}
async function saveRequest(db, record, update = false) {
  const data = { encryptedPayload: encryptCredentials(record) };
  requireValid(
    data.encryptedPayload.length <= 130000,
    "El lote es demasiado grande. Divídelo en lotes más pequeños.",
  );
  const ref = requestRef(record.id);
  if (update) await db.updateDocument({ ...ref, data });
  else await db.createDocument({ ...ref, data, permissions: [] });
}
function visible(record, context) {
  requireValid(
    record &&
      record.grantId === context.mcpGrantId &&
      record.owner === context.user.id,
  );
  for (const row of record.rows) authorize(context, row.branchId);
  const { id, status, rows, expires } = record;
  if (status !== "pending") return { requestId: id, status, rows };
  if (Date.now() >= expires)
    return { requestId: id, status: "expired", rows: [] };
  return {
    requestId: id,
    status,
    rows,
    expiresAt: new Date(expires).toISOString(),
    confirmationUrl: issuer + "/mcp/productos/" + id,
  };
}
export async function requestStatus(context, id) {
  authorize(context);
  const db = createAdminClient().databases;
  const record = await readRequest(db, id);
  return record?.total
    ? bulkStatus(db, context, record)
    : visible(record, context);
}

const groupSize = 20;
export const maxBulkItems = 200;

function validateRows(items) {
  const seen = new Map();
  for (const [index, item] of items.entries()) {
    const key =
      item.action === "create" ? "new:" + digest(item) : item.productId;
    requireValid(
      !seen.has(key),
      `Fila ${index + 1}: producto repetido en la fila ${seen.get(key)}.`,
    );
    seen.set(key, index + 1);
  }
}

async function atRow(index, run) {
  try {
    return await run();
  } catch (error) {
    // Never reflect database messages or the contents of an inaccessible product.
    error.row = index + 1;
    throw error;
  }
}

// The legacy confirmation flow and direct writes share all validations and writes.
async function applyGroup(db, context, items, offset = 0, previews) {
  const plans = [];
  const groups = new Map();
  const lookups = { branches: new Map(), categories: new Set() };
  for (const [index, item] of items.entries()) {
    const plan = await atRow(offset + index, async () => {
      const next = await planProduct(db, context, item, lookups);
      requireValid(
        !previews || next.preview.version === previews[index].version,
        "Los datos cambiaron. Solicita una nueva vista previa.",
      );
      return next;
    });
    plans.push(plan);
    if (plan.before) continue;
    const branchId = plan.branch.$id;
    if (!groups.has(branchId)) groups.set(branchId, { index, creations: [] });
    groups.get(branchId).creations.push(plan);
  }
  for (const [branchId, { index, creations }] of groups) {
    const skus = await atRow(offset + index, () =>
      reserveProductSkus(db, branchId, creations[0].prefix, creations.length),
    );
    creations.forEach((plan, i) => {
      plan.reservedSku = skus[i];
    });
  }
  const rows = [];
  for (const [index, plan] of plans.entries())
    rows.push(
      await atRow(offset + index, () => applyProduct(db, context, plan)),
    );
  return rows;
}

const partId = (id, offset) =>
  offset === 0 ? id : digest(["part", id, offset]).slice(0, 32);

function bulkResult(requestId, total, rows) {
  return {
    requestId,
    total,
    applied: rows.length,
    status: rows.length === total ? "applied" : "partial",
    rows,
  };
}

// Each group creates its own unique receipt in the same transaction as the
// products. No mutable cursor or separate job update can drift from the writes.
async function bulkStatus(db, context, first) {
  const { id, hash, total } = first;
  const rows = [];
  for (let offset = 0; offset < total; offset += groupSize) {
    const part = offset ? await readRequest(db, partId(id, offset)) : first;
    if (!part) break;
    requireValid(part.hash === hash);
    rows.push(...visible(part, context).rows);
  }
  return bulkResult(id, total, rows);
}

export async function applyBulk(
  context,
  key,
  items,
  {
    db = createAdminClient(context.userAgent).databases,
    transact = withTransactionRetry,
    refresh = reviewContext,
  } = {},
) {
  authorize(context);
  requireValid(items.length > 0 && items.length <= maxBulkItems);
  validateRows(items);
  const id = digest([context.mcpGrantId, key]).slice(0, 32);
  const hash = digest(["bulk", items]);
  const base = {
    grantId: context.mcpGrantId,
    owner: context.user.id,
    hash,
    total: items.length,
  };
  const first = await readRequest(db, id);
  const conflict = "La clave de solicitud ya se usó con otros datos.";
  if (first) requireValid(first.hash === hash, conflict);
  const rows = first ? (await bulkStatus(db, context, first)).rows : [];
  let current = context;
  for (let offset = rows.length; offset < items.length; offset += groupSize) {
    if (offset) current = await refresh(context, base);
    authorize(current);
    for (const row of rows) authorize(current, row.branchId);
    const part = partId(id, offset);
    try {
      const saved = await transact(current.userAgent, async (tx) => {
        const receipt = await readRequest(tx, part);
        if (receipt) {
          requireValid(receipt.hash === hash, conflict);
          return visible(receipt, current).rows;
        }
        const group = items.slice(offset, offset + groupSize);
        const result = await applyGroup(tx, current, group, offset);
        await saveRequest(tx, {
          ...base,
          id: part,
          status: "applied",
          rows: result,
        });
        return result;
      });
      rows.push(...saved);
    } catch (error) {
      // A lost commit response may mean the group actually succeeded.
      const receipt = await readRequest(db, part);
      if (receipt) {
        requireValid(receipt.hash === hash, conflict);
        rows.push(...visible(receipt, current).rows);
        continue;
      }
      const known =
        error instanceof ProductRequestError ||
        error.status === 400 ||
        error.code === 404 ||
        error.code === 409;
      return {
        ...bulkResult(id, items.length, rows),
        status: known ? (rows.length ? "partial" : "failed") : "unknown",
        error: {
          row: error.row,
          from: offset + 1,
          to: Math.min(offset + groupSize, items.length),
          message: productErrorMessage(error),
        },
      };
    }
  }
  return bulkResult(id, items.length, rows);
}

async function prepareImage(storage, fileId, item) {
  const input = Buffer.from(item.base64, "base64");
  requireValid(
    input.toString("base64") === item.base64,
    "La imagen debe estar codificada en base64.",
  );
  const metadata = await sharp(input, { limitInputPixels: 40000000 })
    .metadata()
    .catch(() => null);
  requireValid(
    ["jpeg", "png", "webp", "heif"].includes(metadata?.format),
    "La imagen debe ser JPG, PNG, WEBP o HEIC.",
  );
  const output = await compressProductImage(
    new File([input], "foto", { type: item.mimeType }),
  );
  await storage.createFile({
    bucketId,
    fileId,
    file: InputFile.fromBuffer(output, item.productId + ".webp"),
    permissions: [],
  });
}

export async function submitProducts(context, key, items, batch = false) {
  authorize(context);
  const { databases, storage } = createAdminClient(context.userAgent);
  const id = digest([context.mcpGrantId, key]).slice(0, 32);
  const hash = digest([batch, items]);
  const previous = await readRequest(databases, id);
  if (previous) {
    requireValid(
      previous.hash === hash,
      "La clave de solicitud ya se usó con otros datos.",
    );
    return visible(previous, context);
  }
  const record = {
    id,
    hash,
    grantId: context.mcpGrantId,
    owner: context.user.id,
    rows: [],
  };
  if (batch) {
    const ids = items.filter((i) => i.productId).map((i) => i.productId);
    requireValid(
      new Set(ids).size === ids.length,
      "Cada producto puede aparecer una sola vez por lote.",
    );
    for (const [i, item] of items.entries())
      record.rows.push(
        (await atRow(i, () => planProduct(databases, context, item))).preview,
      );
    Object.assign(record, {
      items,
      status: "pending",
      expires: Date.now() + 600000,
    });
    await saveRequest(databases, record);
    return visible(record, context);
  }
  requireValid(items.length === 1);
  let item = items[0],
    newFile,
    oldFile;
  if (item.action === "image") {
    await getProduct(databases, context, item.productId);
    const fileId = "p_" + ID.unique();
    await prepareImage(storage, fileId, item);
    newFile = fileId;
    item = { action: "image", productId: item.productId, imageFileId: fileId };
  }
  try {
    await withTransactionRetry(context.userAgent, async (db) => {
      const plan = await planProduct(db, context, item);
      oldFile = plan.before?.imageFileId;
      record.rows = [await applyProduct(db, context, plan)];
      record.status = "applied";
      await saveRequest(db, record);
    });
  } catch (error) {
    // A connection loss during commit leaves the result uncertain. Never remove a referenced file.
    if (newFile) {
      const stored = await readRequest(databases, id).catch(() => undefined);
      if (stored === null)
        await storage.deleteFile({ bucketId, fileId: newFile }).catch(() => {});
    }
    throw error;
  }
  if (newFile && oldFile?.startsWith("p_"))
    await storage.deleteFile({ bucketId, fileId: oldFile }).catch(() => {});
  return visible(record, context);
}

// The agent can request a preview. Only the signed-in owner can approve it in the POS.
async function reviewContext(session, record) {
  requireValid(record && session?.isAdmin && record.owner === session.user.id);
  const grant = await oauthStore.read(record.grantId);
  requireValid(
    grant &&
      grant.expires > Date.now() &&
      grant.userId === session.user.id &&
      grant.profileId === session.profile.id,
  );
  const context = await oauthStore.resolveContext(grant);
  authorize(context);
  return { ...context, clientName: oauthClientName(grant.clientId) };
}
export async function reviewBatch(session, id) {
  const record = await readRequest(createAdminClient().databases, id);
  const context = await reviewContext(session, record);
  return { ...visible(record, context), clientName: context.clientName };
}
export async function decideBatch(session, id, decision) {
  requireValid(["approve", "cancel"].includes(decision));
  return withTransactionRetry("mcp-product-review", async (db) => {
    const record = await readRequest(db, id);
    const context = await reviewContext(session, record);
    const view = visible(record, context);
    requireValid(
      view.status === "pending",
      "Este lote ya se procesó o venció.",
    );
    if (decision === "approve") {
      record.rows = await applyGroup(db, context, record.items, 0, record.rows);
      record.status = "applied";
    } else {
      record.status = "cancelled";
      record.rows = [];
    }
    delete record.items;
    await saveRequest(db, record, true);
    return visible(record, context);
  });
}
