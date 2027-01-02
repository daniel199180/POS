import test from "node:test";
import assert from "node:assert/strict";
import { planProduct, applyProduct } from "../src/lib/pos/mcp-products.js";
import {
  registerProductTools,
  batchItem,
} from "../src/lib/pos/mcp-product-tools.js";

const ctx = {
  user: { id: "user" },
  profile: { id: "profile", role: "admin", name: "Encargado" },
  isAdmin: true,
  canWriteProducts: true,
  mcpGrantId: "oauth_test",
  allowedBranchIds: ["A"],
};
function fixture() {
  const products = {
    one: {
      $id: "one",
      name: "Agua",
      originBranchId: "A",
      price: 10,
      cost: 5,
      sku: "SC0001",
      isActive: true,
      imageFileId: "old",
      categoryId: "c",
      description: "500ml",
    },
    other: { $id: "other", originBranchId: "B", name: "B" },
    legacy: { $id: "legacy" },
  };
  const tables = {
    products,
    branches: {
      A: { $id: "A", name: "Santa Cruz", code: "SCZ", isActive: true },
      B: { $id: "B", name: "La Paz", code: "LPZ", isActive: true },
    },
    sku_sequences: { A: { $id: "A", nextNumber: 2 } },
    stock: {
      s: {
        $id: "s",
        branchId: "A",
        productId: "one",
        quantity: 8,
        minStock: 1,
        maxStock: 20,
      },
    },
    categories: { c: { isActive: true }, disabled: { isActive: false } },
    audit_events: {},
    stock_movements: {},
  };
  const db = {
    getDocument: async ({ collectionId: t, documentId: k }) =>
      structuredClone(tables[t][k]),
    listDocuments: async ({ collectionId: t }) => ({
      documents: structuredClone(Object.values(tables[t])),
    }),
    incrementDocumentAttribute: async () => {
      tables.sku_sequences.A.nextNumber++;
      return { nextNumber: 1 };
    },
    createDocument: async ({ collectionId: t, documentId: k, data }) =>
      (tables[t][k] = { $id: k, ...data }),
    updateDocument: async ({ collectionId: t, documentId: k, data }) =>
      Object.assign(tables[t][k], data),
  };
  const apply = async (item) =>
    applyProduct(db, ctx, await planProduct(db, ctx, item));
  return { db, tables, apply };
}
test("manual bearer, previous read grants, and cashier have no product tools", () => {
  const names = [];
  const server = {
    registerTool(name) {
      names.push(name);
    },
  };
  for (const context of [
    { isAdmin: true, isSuperAdmin: true },
    { ...ctx, canWriteProducts: false },
    { ...ctx, isAdmin: false },
    { ...ctx, mcpGrantId: null },
  ]) {
    registerProductTools(server, context);
    assert.deepEqual(names, []);
  }
  registerProductTools(server, ctx);
  assert.equal(names.length, 9);
});
test("branch authorization covers creation, price, stock, images, deactivation and legacy products", async () => {
  const { db, tables } = fixture();
  for (const action of ["create", "update", "deactivate", "image", "stock"]) {
    await assert.rejects(
      planProduct(db, ctx, {
        action,
        productId: "other",
        branchId: "B",
        price: 2,
      }),
      /no disponible/,
    );
  }
  await assert.rejects(
    planProduct(db, ctx, { action: "update", productId: "legacy", price: 1 }),
  );
  await assert.rejects(
    planProduct(db, ctx, {
      action: "update",
      productId: "one",
      categoryId: "disabled",
    }),
  );
  assert.equal(Object.keys(tables.audit_events).length, 0);
});
test("sparse changes preserve current stock, SKU, origin, image, and the remaining fields", async () => {
  const { tables, apply } = fixture();
  const before = structuredClone(tables.products.one);
  await apply({ action: "update", productId: "one", price: 8.25 });
  assert.deepEqual(tables.products.one, { ...before, price: 8.25 });
  assert.equal(tables.stock.s.quantity, 8);
  assert.equal(Object.keys(tables.stock_movements).length, 0);
  await apply({ action: "deactivate", productId: "one" });
  assert.equal(tables.products.one.isActive, false);
  const events = Object.values(tables.audit_events);
  assert.deepEqual(
    events.map((row) => row.action),
    ["product.update", "product.deactivate"],
  );
  assert.ok(
    events.every(
      (e) =>
        e.actorId === "user" &&
        e.actorName === "Encargado" &&
        e.branchId === "A" &&
        e.status === "completed",
    ),
  );
});
test("stale or missing stock expectations fail safely and adjustments are traced", async () => {
  const { tables, apply } = fixture();
  const stock = { action: "stock", productId: "one", quantity: 3 };
  await assert.rejects(apply(stock));
  await assert.rejects(apply({ ...stock, expectedQuantity: 4 }));
  await assert.rejects(apply({ ...stock, expectedQuantity: 8, minStock: 30 }));
  await apply({ ...stock, expectedQuantity: 8 });
  assert.equal(tables.stock.s.quantity, 3);
  assert.equal(tables.stock.s.maxStock, 20);
  const [event] = Object.values(tables.stock_movements);
  assert.deepEqual(
    [
      event.previousQty,
      event.newQty,
      event.quantity,
      event.userId,
      event.profileId,
    ],
    [8, 3, 5, "user", "profile"],
  );
});
test("new products use the branch sequence, category, initial stock and audit log", async () => {
  const { tables, apply } = fixture();
  const item = {
    action: "create",
    branchId: "A",
    name: "Prueba",
    description: "Texto",
    price: 12,
    cost: 9,
    categoryId: "c",
    quantity: 10,
  };
  const first = await apply(item);
  const next = await apply({ ...item, name: "Otro" });
  assert.equal(first.sku, "SC0002");
  assert.equal(next.sku, "SC0003");
  const product = tables.products[first.productId];
  assert.deepEqual(
    [
      product.description,
      product.cost,
      product.categoryId,
      product.originBranchId,
    ],
    ["Texto", 9, "c", "A"],
  );
  assert.equal(
    Object.values(tables.stock).find((s) => s.productId === first.productId)
      .quantity,
    10,
  );
  assert.equal(Object.keys(tables.audit_events).length, 2);
  assert.ok(
    JSON.parse(Object.values(tables.audit_events)[0].changes).some(
      (change) => change.field === "quantity" && change.after === 10,
    ),
  );
});
test("bulk rows never accept arbitrary fields, manual SKUs, branch moves, negative values or destructive actions", () => {
  for (const patch of [
    { sku: "X" },
    { originBranchId: "other" },
    { price: -1 },
    { cost: 0.001 },
    { isActive: false },
    { imageFileId: "test" },
    { action: "deactivate" },
    { quantity: -2 },
  ]) {
    assert.equal(
      batchItem.safeParse({ action: "update", productId: "one", ...patch })
        .success,
      false,
    );
  }
});
test("each write tool exposes the correct typed parameters and forbids unlisted fields", () => {
  const schemas = {};
  registerProductTools(
    {
      registerTool(name, tool) {
        schemas[name] = tool.inputSchema;
      },
    },
    ctx,
  );
  const requestKey = "operation01",
    productId = "one";
  const data = {
    product_create: { name: "Test", branchId: "A", price: 2 },
    product_update: {
      productId,
      cost: 2,
      price: 3,
      categoryId: "c",
      description: "Item",
    },
    product_deactivate: { productId },
    product_set_stock: { productId, quantity: 2, expectedQuantity: 4 },
    product_upload_image: {
      productId,
      mimeType: "image/png",
      base64: "dGVzdA==",
    },
    product_batch_prepare: {
      items: [{ action: "update", productId, name: "Nuevo" }],
    },
  };
  for (const [name, input] of Object.entries(data)) {
    const schema = schemas[name];
    assert.deepEqual(schema.parse({ requestKey, ...input }), {
      requestKey,
      ...input,
    });
    assert.equal(
      schema.safeParse({ requestKey, ...input, sku: "ILLEGAL" }).success,
      false,
    );
    assert.equal(schema.safeParse(input).success, false);
  }
});
