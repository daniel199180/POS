import test from "node:test";
import assert from "node:assert/strict";
import {
  notificationFor,
  visibleTo,
  publicNotice,
} from "../src/lib/pos/notifications.js";
import { validSubscription, deliver } from "../src/lib/pos/push.js";

const base = {
  $id: "1",
  branchId: "A",
  status: "completed",
  $createdAt: new Date().toISOString(),
  $updatedAt: new Date().toISOString(),
};
const cashier = { userId: "cash", branchId: "A", role: "cashier" };
const admin = { userId: "boss", role: "admin" };
const superAdmin = { userId: "owner", role: "super_admin" };
const payment = notificationFor("sales", {
  ...base,
  total: 33,
  paymentMethodLabel: "QR",
});
const stock = notificationFor("stockMovements", {
  ...base,
  userId: "boss",
  type: "out",
  previousQty: 3,
  newQty: 1,
});

test("Solo pagos completados, con permisos por sucursal y sin datos del pagador", () => {
  for (const method of ["Efectivo", "Tarjeta", "QR", "QR estático"]) {
    const event = notificationFor("sales", {
      ...base,
      total: 33,
      paymentMethodLabel: method,
      senderName: "Privado",
    });
    assert.ok(event.body.includes(method));
    for (const profile of [cashier, admin, superAdmin])
      assert.ok(visibleTo(profile, event));
    assert.ok(!JSON.stringify(publicNotice(event)).includes("Privado"));
  }
  assert.match(
    notificationFor("sales", { ...base, paymentLinkId: "id", total: 10 }).body,
    /Enlace de pago/,
  );
  for (const status of ["cancelled", "refunded", "pending"])
    assert.equal(notificationFor("sales", { ...base, status }), null);
  assert.ok(!visibleTo({ ...cashier, branchId: "B" }, payment));
  assert.ok(
    visibleTo({ ...cashier, branchId: "B", allowedBranchIds: ["A"] }, payment),
  );
  assert.ok(!visibleTo({ ...admin, isActive: false }, payment));
});

test("Solo administradores distintos del autor reciben cambios de stock", () => {
  assert.ok(!visibleTo(cashier, stock));
  assert.ok(!visibleTo(admin, stock));
  assert.ok(visibleTo(superAdmin, stock));
  const audit = {
    ...base,
    entityType: "stock",
    actorId: "owner",
    changes: '[{"field":"quantity","before":1,"after":3}]',
  };
  const event = notificationFor("auditEvents", audit);
  assert.match(event.body, /1 → 3/);
  assert.ok(visibleTo(admin, event));
  assert.ok(!visibleTo(superAdmin, event));
  assert.equal(
    notificationFor("auditEvents", { ...audit, status: "failed" }),
    null,
  );
  assert.equal(
    notificationFor("stockMovements", { ...base, type: "in", profileId: "p" }),
    null,
  );
});

const subscription = {
  endpoint: "https://web.push.apple.com/test",
  keys: { auth: "a".repeat(22), p256dh: "b".repeat(87) },
};
test("Suscripciones limitadas a proveedores HTTPS", () => {
  assert.ok(validSubscription(subscription));
  assert.ok(
    validSubscription({
      ...subscription,
      endpoint: "https://fcm.googleapis.com/fcm/send/test",
    }),
  );
  for (const endpoint of [
    "https://localhost/",
    "https://push.apple.com.example.org",
    "http://fcm.googleapis.com",
    "https://fcm.googleapis.com@127.0.0.1",
  ])
    assert.ok(!validSubscription({ ...subscription, endpoint }));
});

test("Revalidar sesión y rol, evitar duplicados y retirar dispositivos vencidos", async () => {
  const device = {
    $id: "x",
    userId: "boss",
    sessionId: "s",
    subscription: JSON.stringify(subscription),
    $updatedAt: new Date(0).toISOString(),
  };
  let removed = 0;
  const client = {
    databases: {
      getDocument: async () => admin,
      deleteDocument: async () => removed++,
    },
    users: {
      listSessions: async () => ({
        sessions: [
          { $id: "s", expire: new Date(Date.now() + 60000).toISOString() },
        ],
      }),
    },
  };
  const sent = [],
    seen = new Map();
  const send = async (_, payload) => sent.push(JSON.parse(payload));
  for (let i = 0; i < 2; i++)
    await deliver(client, device, [payment, stock], seen, send);
  assert.deepEqual(sent, [publicNotice(payment)]);
  await deliver(
    client,
    { ...device, sessionId: "expired" },
    [payment],
    new Map(),
    send,
  );
  assert.equal(removed, 1);
  await deliver(client, device, [payment], new Map(), async () => {
    throw { statusCode: 410 };
  });
  assert.equal(removed, 2);
});
