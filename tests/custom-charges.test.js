import test from "node:test";
import assert from "node:assert/strict";
import { appwriteConfig } from "../src/lib/appwrite/config.js";
import { createSale, getIncomeCategoryTotals } from "../src/lib/pos/sales.js";
import {
  customChargeTypes,
  customChargeSku,
  displaySku,
} from "../src/lib/pos/custom-charges.js";
import { getSaleOrigin, saleItemCategory } from "../src/lib/pos/sale-origin.js";
import { buildSalesAnalytics } from "../src/lib/pos/analytics-core.js";

test("Los cuatro tipos se guardan por línea sin modificar inventario ni cuotas", async (t) => {
  const secret = process.env.RECEIPT_SIGNING_SECRET;
  process.env.RECEIPT_SIGNING_SECRET = "test";
  t.after(() => {
    if (secret === undefined) delete process.env.RECEIPT_SIGNING_SECRET;
    else process.env.RECEIPT_SIGNING_SECRET = secret;
  });
  const c = appwriteConfig.collections;
  const rows = [];
  const databases = {
    async getDocument({ collectionId }) {
      return {
        [c.posUiSettings]: { custom: true, monthly: false },
        [c.branches]: { name: "Central", code: "A", isActive: true },
        [c.branchPaymentMethods]: {
          type: "cash",
          isEnabled: true,
          branchId: "A",
          label: "Efectivo",
        },
        [c.receiptSequences]: { prefix: "A", nextNumber: 2 },
      }[collectionId];
    },
    async incrementDocumentAttribute({ collectionId }) {
      assert.equal(collectionId, c.receiptSequences);
    },
    async createDocument({ collectionId, documentId, data }) {
      assert.ok([c.sales, c.saleItems].includes(collectionId));
      if (collectionId === c.saleItems) rows.push(data);
      return { $id: documentId, ...data };
    },
  };
  const items = customChargeTypes.map(({ id }, i) => ({
    productId: "custom-" + i,
    quantity: 1,
    unitPrice: i + 1,
    isCustom: true,
    customChargeType: id,
    name: "Mensualidad: prueba",
    category: "product",
  }));
  const sale = await createSale(
    { isAdmin: true, user: { id: "cashier" }, profile: { name: "Ana" } },
    { branchId: "A", paymentMethodId: "cash", items, amountPaid: 10 },
    { databases },
  );
  assert.equal(sale.total, 10);
  assert.deepEqual(
    rows.map((i) => displaySku(i.productSku)),
    [
      "Personalizado · Material",
      "Personalizado · Mensualidad",
      "Personalizado · Matrícula",
      "Personalizado · Otros",
    ],
  );
  assert.ok(rows.every((i) => saleItemCategory(i) === "custom"));
  assert.match(
    getSaleOrigin({ paymentLinkId: "link" }, rows).label,
    /Enlace de pago.*Material.*Mensualidad.*Matrícula.*Otros/,
  );
  const daily = getIncomeCategoryTotals([{ ...sale, items: rows }]);
  assert.equal(daily.monthly.total, 0);
  assert.deepEqual(daily.customCharges, {
    material: 1,
    monthly: 2,
    enrollment: 3,
    other: 4,
    staticQr: 0,
    untyped: 0,
  });
});

test("Compatibilidad con históricos, cuotas y tipos no válidos", () => {
  assert.equal(customChargeSku(undefined), "CUSTOM");
  for (const value of ["", "random", "__proto__", 42])
    assert.throws(() => customChargeSku(value), { status: 400 });
  assert.equal(saleItemCategory({ productSku: "MENSUALIDAD" }), "monthly");
  const items = ["CUSTOM", "CUSTOM", "CUSTOM:OTHER", "CUSTOM:MONTHLY"].map(
    (productSku, index) => ({
      saleId: "a",
      productSku,
      productName: index === 1 ? "QR estático: Caja" : "Prueba",
      subtotal: 10,
      quantity: 1,
    }),
  );
  const sale = {
    id: "a",
    branchId: "A",
    cashierId: "c",
    completedAt: "2026-09-01T14:00:00Z",
    status: "completed",
    total: 36,
    subtotal: 40,
  };
  const { summary } = buildSalesAnalytics({
    sales: [sale, { ...sale, status: "cancelled" }],
    items,
    previousSales: [],
    range: { dateFrom: "2026-09-01", days: 1 },
  });
  assert.equal(summary.categories.custom, 36);
  assert.deepEqual(summary.customCharges, {
    material: 0,
    monthly: 9,
    enrollment: 0,
    other: 9,
    staticQr: 9,
    untyped: 9,
  });
});
