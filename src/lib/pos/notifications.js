import { Query } from "node-appwrite";
import { appwriteConfig } from "../appwrite/config.js";
import { canAccessBranch, isAdministratorRole } from "./auth-core.js";
import { getSaleOrigin } from "./sale-origin.js";

const { databaseId, collections } = appwriteConfig;

export function notificationFor(source, row) {
  const inventory = source !== "sales";
  const audit = source === "auditEvents";
  const event = {
    id: source + "-" + row.$id,
    at: Date.parse(audit ? row.$updatedAt : row.$createdAt),
    branchId: row.branchId,
    inventory,
    actor: audit ? row.actorId : row.userId,
    title: inventory ? "Cambio en inventario" : "Pago realizado",
  };
  if (!inventory) {
    if (row.status !== "completed") return null;
    const channel = getSaleOrigin(row).channelLabel;
    event.body = [
      `Bs ${Number(row.total).toFixed(2)}`,
      row.paymentMethodLabel || row.paymentMethodType,
      channel === "Enlace de pago" && channel,
      row.branchName,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (audit) {
    if (row.status !== "completed" || row.entityType !== "stock") return null;
    const changes = JSON.parse(row.changes);
    const qty = changes.find((change) => change.field === "quantity");
    event.body = [
      row.actorName,
      row.entityName,
      qty ? `${qty.before ?? 0} → ${qty.after}` : "Límites de stock",
      row.branchName,
    ]
      .filter(Boolean)
      .join(" · ");
  } else {
    // Manual increases are already represented by completed audit entries.
    if (row.type === "in" && row.profileId) return null;
    event.body = `${row.reason || "Movimiento"} · ${row.previousQty} → ${row.newQty}`;
  }
  return event;
}

export function visibleTo(profile, event) {
  if (!profile?.userId || profile.isActive === false || !event.branchId)
    return false;
  const isAdmin = isAdministratorRole(profile.role);
  if (event.inventory)
    return isAdmin && !!event.actor && event.actor !== profile.userId;
  return canAccessBranch(
    {
      isAdmin,
      allowedBranchIds: profile.allowedBranchIds?.length
        ? profile.allowedBranchIds
        : [profile.branchId],
    },
    event.branchId,
  );
}

export function publicNotice({ id, title, body, at }) {
  return { id, title, body, at };
}

export async function listAll(databases, collectionId, queries = []) {
  const rows = [];
  let page;
  do {
    const cursor = rows.length ? [Query.cursorAfter(rows.at(-1).$id)] : [];
    page = await databases.listDocuments({
      databaseId,
      collectionId,
      queries: [...queries, Query.limit(100), ...cursor],
    });
    rows.push(...page.documents);
  } while (page.documents.length === 100);
  return rows;
}

// Share the short read window across dashboard clients on this server.
let snapshot;
export async function recentEvents(databases) {
  const now = Date.now();
  if (!snapshot || now - snapshot.at > 5000) {
    const since = new Date(now - 120000).toISOString();
    const promise = Promise.all(
      ["sales", "stockMovements", "auditEvents"].map(async (source) => {
        const field = source === "auditEvents" ? "$updatedAt" : "$createdAt";
        const rows = await listAll(databases, collections[source], [
          Query.greaterThanEqual(field, since),
          Query.orderAsc(field),
          ...(source === "auditEvents"
            ? [Query.equal("entityType", "stock")]
            : []),
        ]);
        return rows.map((row) => notificationFor(source, row)).filter(Boolean);
      }),
    ).then((groups) => groups.flat().sort((a, b) => a.at - b.at));
    snapshot = { at: now, promise };
  }
  return snapshot.promise;
}
