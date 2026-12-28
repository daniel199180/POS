import { customChargeSku, customChargeFromSku, customChargeGroup, emptyChargeTotals } from "./custom-charges.js";
import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "../appwrite/config.js";
import { createAdminClient } from "../appwrite/admin.js";
import {
  assertPosBanecoQrPaid,
  assertPosBanecoQrPaidToken,
  getPosBanecoQrPaymentTokenPayload,
} from "./baneco-qr.js";
import {
  ForbiddenError,
  canAccessBranch,
  isAdministratorRole,
  normalizeUserRole,
} from "./auth-core.js";
import { getSaleOrigin, saleItemCategory } from "./sale-origin.js";
import { publicReceiptPath } from "./public-receipts.js";
import {
  CATALOG_BRANCH_CODES,
  publicCatalogPath,
} from "./public-catalog-core.js";
import { allocateReceiptNumber } from "./receipt-numbers.js";
import {
  assertPosSaleTabsEnabled,
  assertPosTabEnabled,
} from "./pos-ui-settings.js";
import { getTimeZoneSettings } from "./settings.js";
import { DEFAULT_TIME_ZONE, localDate, localDateRange } from "./time-zone.js";

const { databaseId, collections } = appwriteConfig;
const documentPermissions = [];
const paymentTypes = new Set(["cash", "qr", "card"]);
const saleStatuses = new Set(["completed", "cancelled", "refunded"]);
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const SUMMARY_LIMIT = 2000;
const CUSTOM_PRODUCT_SKU = "CUSTOM";
const INSTITUTE_PAYMENT_SKU = "MENSUALIDAD";
const CUSTOM_PRODUCT_ID_PREFIX = "custom-";

function text(value, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function inputError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function parseConfig(value) {
  if (!value) {
    return {};
  }

  if (typeof value === "object") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function normalizeTokenBranchIds(value, fallbackBranchId) {
  const branchIds = Array.isArray(value)
    ? value.map((branchId) => text(branchId))
    : [];
  const uniqueBranchIds = branchIds.filter(Boolean);
  const fallback = text(fallbackBranchId);

  if (fallback && !uniqueBranchIds.includes(fallback)) {
    uniqueBranchIds.push(fallback);
  }

  return uniqueBranchIds;
}

export function createSaleContextFromBanecoQrToken(input, userAgent) {
  const branchId = text(input.branchId);
  const paymentMethodId = text(input.paymentMethodId);
  const qrInput = input.banecoQr || {};
  const qrId = text(qrInput.qrId);
  const paymentToken = text(qrInput.paymentToken);

  if (!branchId || !paymentMethodId || !qrId || !paymentToken) {
    return null;
  }

  const tokenPayload = getPosBanecoQrPaymentTokenPayload(
    {
      paymentToken,
    },
    {
      branchId,
      paymentMethodId,
      qrId,
    },
  );

  if (tokenPayload.tokenType !== "baneco-qr-payment") {
    return null;
  }

  const cashier = tokenPayload.cashier || {};
  const userId = text(cashier.userId);

  if (!userId) {
    return null;
  }

  const email = text(cashier.email);
  const name = text(cashier.name) || email || "Cajero";
  const role = normalizeUserRole(cashier.profileRole);
  const isAdmin = isAdministratorRole(role);
  const allowedBranchIds = normalizeTokenBranchIds(
    cashier.allowedBranchIds,
    branchId,
  );

  return {
    user: {
      id: userId,
      name,
      email,
    },
    profile: {
      id: text(cashier.profileId),
      userId,
      name,
      email,
      role,
      branchId,
      allowedBranchIds,
      isActive: true,
    },
    userAgent,
    isAdmin,
    isSuperAdmin: role === "super_admin",
    canViewAnalytics: role === "super_admin",
    canManageCatalog: isAdmin,
    canManagePayments: isAdmin,
    canManageUsers: isAdmin,
    allowedBranchIds,
    fromSignedQrPaymentToken: true,
  };
}

function formatLocalDate(date = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  return localDate(date, timeZone);
}

function getDateRange(dateFrom, dateTo, timeZone = DEFAULT_TIME_ZONE) {
  const safeFrom = text(dateFrom) || formatLocalDate(new Date(), timeZone);
  const safeTo = text(dateTo) || safeFrom;

  return {
    ...localDateRange(safeFrom, safeTo, timeZone),
  };
}

function clampPageSize(value) {
  return Math.min(
    Math.max(Math.trunc(number(value, DEFAULT_PAGE_SIZE)), 1),
    MAX_PAGE_SIZE,
  );
}

function toBranch(document) {
  const code = document.code;
  return {
    id: document.$id,
    name: document.name,
    code,
    city: document.city,
    whatsappNumber: document.whatsappNumber || "",
    catalogPath: CATALOG_BRANCH_CODES.has(code) ? publicCatalogPath(code) : "",
    isActive: document.isActive,
  };
}

function toPaymentMethod(document) {
  return {
    id: document.$id,
    branchId: document.branchId,
    type: document.type,
    label: document.label,
    isEnabled: document.isEnabled,
    sortOrder: document.sortOrder || 0,
  };
}

function toCashier(document) {
  return {
    id: document.userId,
    profileId: document.$id,
    name: document.name,
    email: document.email,
    role: document.role,
    allowedBranchIds: Array.isArray(document.allowedBranchIds)
      ? document.allowedBranchIds
      : document.branchId
        ? [document.branchId]
        : [],
    isActive: document.isActive !== false,
  };
}

function toSale(document) {
  const notes = document.notes || "";
  const staticQrMatch = notes.match(/^QR estático:\s*(.+?)(?:\s*\|\s*Ref:|$)/i);
  const paymentMethodLabel = staticQrMatch
    ? `QR estático · ${staticQrMatch[1]}`.slice(0, 80)
    : document.paymentMethodLabel;

  return {
    id: document.$id,
    receiptPath: publicReceiptPath(document.$id),
    saleNumber: document.saleNumber,
    receiptNumber: document.receiptNumber || document.saleNumber,
    branchId: document.branchId,
    branchName: document.branchName,
    cashierId: document.cashierId,
    cashierName: document.cashierName,
    status: document.status,
    subtotal: document.subtotal,
    discount: document.discount || 0,
    total: document.total,
    paymentMethodId: document.paymentMethodId,
    paymentMethodType: document.paymentMethodType,
    paymentMethodLabel,
    amountPaid: document.amountPaid,
    change: document.change || 0,
    senderName: document.senderName || "",
    paymentLinkId: document.paymentLinkId || "",
    notes,
    completedAt: document.completedAt || document.$createdAt,
    createdAt: document.$createdAt,
    updatedAt: document.$updatedAt,
  };
}

function toSaleItem(document) {
  return {
    id: document.$id,
    saleId: document.saleId,
    productId: document.productId,
    productName: document.productName,
    productSku: document.productSku,
    quantity: document.quantity,
    unitPrice: document.unitPrice,
    discount: document.discount || 0,
    subtotal: document.subtotal,
  };
}

async function fetchSaleItemsBySaleIds(databases, saleIds) {
  if (saleIds.length === 0) {
    return new Map();
  }

  const itemsBySaleId = new Map(saleIds.map((saleId) => [saleId, []]));
  const batchSize = 100;

  for (let cursor = 0; cursor < saleIds.length; cursor += batchSize) {
    const batchIds = saleIds.slice(cursor, cursor + batchSize);
    let offset = 0;

    while (true) {
      const result = await databases.listDocuments({
        databaseId,
        collectionId: collections.saleItems,
        queries: [
          Query.equal("saleId", batchIds),
          Query.orderAsc("$createdAt"),
          Query.limit(500),
          Query.offset(offset),
        ],
      });

      for (const item of result.documents.map(toSaleItem)) {
        const saleItems = itemsBySaleId.get(item.saleId) || [];
        saleItems.push(item);
        itemsBySaleId.set(item.saleId, saleItems);
      }

      if (result.documents.length < 500) {
        break;
      }

      offset += result.documents.length;
    }
  }

  return itemsBySaleId;
}

export async function getSaleReceipt(context, saleId) {
  const safeSaleId = text(saleId);

  if (!safeSaleId) {
    throw inputError("La venta del recibo no es valida.");
  }

  const { databases } = createAdminClient(context.userAgent);
  const document = await databases.getDocument({
    databaseId,
    collectionId: collections.sales,
    documentId: safeSaleId,
  });
  const sale = toSale(document);

  if (!canAccessBranch(context, sale.branchId)) {
    throw new ForbiddenError("No tienes acceso al recibo de esta sucursal.");
  }

  const [itemsBySaleId, branch] = await Promise.all([
    fetchSaleItemsBySaleIds(databases, [sale.id]),
    databases.getDocument({
      databaseId,
      collectionId: collections.branches,
      documentId: sale.branchId,
    }),
  ]);
  return {
    ...sale,
    branchCode: branch.code || "",
    whatsappNumber: branch.whatsappNumber || "",
    catalogPath: CATALOG_BRANCH_CODES.has(branch.code)
      ? publicCatalogPath(branch.code)
      : "",
    items: itemsBySaleId.get(sale.id) || [],
    origin: getSaleOrigin(sale, itemsBySaleId.get(sale.id) || []),
  };
}

function matchesSaleSearch(sale, search) {
  const term = text(search).toLowerCase();

  if (!term) {
    return true;
  }

  return [
    sale.saleNumber,
    sale.branchName,
    sale.cashierName,
    sale.senderName,
    sale.paymentMethodLabel,
    sale.paymentMethodType,
    sale.status,
  ]
    .join(" ")
    .toLowerCase()
    .includes(term);
}

function buildSaleNumber(branchCode = "POS") {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${branchCode}-${timestamp}-${random}`.slice(0, 30);
}

function assertAdmin(context) {
  if (!context.isAdmin) {
    throw new ForbiddenError("Solo un administrador puede anular ventas.");
  }
}

function allowedBranchFilter(context, requestedBranchId) {
  const branchId = text(requestedBranchId);

  if (branchId) {
    if (!canAccessBranch(context, branchId)) {
      throw new ForbiddenError("No tienes acceso a esta sucursal.");
    }

    return branchId;
  }

  if (context.isAdmin) {
    return "";
  }

  return context.allowedBranchIds || [];
}

function buildSalesQueries(
  context,
  filters = {},
  { paginate = true, staticQrSaleIds, timeZone = DEFAULT_TIME_ZONE } = {},
) {
  const pageSize = clampPageSize(filters.pageSize);
  const page = Math.max(Math.trunc(number(filters.page, 1)), 1);
  const offset = (page - 1) * pageSize;
  const queries = [];
  const dateRange = getDateRange(filters.dateFrom, filters.dateTo, timeZone);
  const branchFilter = allowedBranchFilter(context, filters.branchId);
  const paymentType = text(filters.paymentType);
  const paymentMethodId = text(filters.paymentMethodId);
  const staticQrOnly = text(filters.staticQrOnly) === "true";
  const cashierId = text(filters.cashierId);
  const status = text(filters.status);

  queries.push(Query.greaterThanEqual("completedAt", dateRange.from));
  queries.push(Query.lessThanEqual("completedAt", dateRange.to));

  if (Array.isArray(branchFilter)) {
    queries.push(
      Query.equal(
        "branchId",
        branchFilter.length > 0 ? branchFilter : "__no_branch_access__",
      ),
    );
  } else if (branchFilter) {
    queries.push(Query.equal("branchId", branchFilter));
  }

  if (paymentTypes.has(paymentType)) {
    queries.push(Query.equal("paymentMethodType", paymentType));
  }

  if (paymentMethodId) {
    queries.push(Query.equal("paymentMethodId", paymentMethodId));
  }

  if (staticQrOnly) {
    queries.push(Query.startsWith("$id", "static-"));
  }

  if (Array.isArray(staticQrSaleIds)) {
    queries.push(buildStaticQrSaleIdsQuery(staticQrSaleIds));
  }

  if (cashierId) {
    queries.push(Query.equal("cashierId", cashierId));
  }

  if (saleStatuses.has(status)) {
    queries.push(Query.equal("status", status));
  }

  queries.push(Query.orderDesc("completedAt"));

  if (paginate) {
    queries.push(Query.limit(pageSize));
    queries.push(Query.offset(offset));
  }

  return {
    queries,
    page,
    pageSize,
    offset,
    dateRange,
  };
}

export function buildStaticQrSaleIdsQuery(saleIds) {
  if (!saleIds.length) {
    return Query.equal("$id", "__no_static_qr_sales__");
  }

  const queries = [];

  for (let index = 0; index < saleIds.length; index += 100) {
    queries.push(Query.equal("$id", saleIds.slice(index, index + 100)));
  }

  return queries.length === 1 ? queries[0] : Query.or(queries);
}

function getSaleSummary(sales) {
  const completed = sales.filter((sale) => sale.status === "completed");
  const cancelled = sales.filter((sale) => sale.status === "cancelled");
  const paymentTotals = {
    cash: 0,
    qr: 0,
    card: 0,
  };
  const paymentMethodTotals = new Map();
  const channelTotals = { pos: 0, paymentLink: 0 };

  for (const sale of completed) {
    paymentTotals[sale.paymentMethodType] = roundMoney(
      (paymentTotals[sale.paymentMethodType] || 0) + sale.total,
    );
    const paymentMethodKey =
      sale.paymentMethodId || sale.paymentMethodType || "unknown";
    const currentMethod = paymentMethodTotals.get(paymentMethodKey) || {
      id: paymentMethodKey,
      label: sale.paymentMethodLabel || sale.paymentMethodType || "Pago",
      type: sale.paymentMethodType || "",
      total: 0,
      count: 0,
    };
    currentMethod.total = roundMoney(currentMethod.total + sale.total);
    currentMethod.count += 1;
    paymentMethodTotals.set(paymentMethodKey, currentMethod);
    const channel = sale.paymentLinkId ? "paymentLink" : "pos";
    channelTotals[channel] = roundMoney(channelTotals[channel] + sale.total);
  }

  const total = roundMoney(
    completed.reduce((sum, sale) => sum + (sale.total || 0), 0),
  );

  return {
    total,
    count: completed.length,
    averageTicket: completed.length ? roundMoney(total / completed.length) : 0,
    cancelledCount: cancelled.length,
    cancelledTotal: roundMoney(
      cancelled.reduce((sum, sale) => sum + (sale.total || 0), 0),
    ),
    paymentTotals,
    paymentMethodTotals: Array.from(paymentMethodTotals.values()),
    channelTotals,
  };
}

export function getIncomeCategoryTotals(sales) {
  const totals = {
    monthly: { cash: 0, card: 0, qr: 0, total: 0 },
    products: { cash: 0, card: 0, qr: 0, total: 0 },
    custom: { cash: 0, card: 0, qr: 0, total: 0 },
    customCharges: emptyChargeTotals(),
    channels: { pos: 0, paymentLink: 0 },
  };

  for (const sale of sales) {
    if (sale.status !== "completed") continue;

    const items = Array.isArray(sale.items) ? sale.items : [];
    const paymentType = paymentTypes.has(sale.paymentMethodType)
      ? sale.paymentMethodType
      : "cash";
    const channel = sale.paymentLinkId ? "paymentLink" : "pos";
    totals.channels[channel] = roundMoney(
      totals.channels[channel] + sale.total,
    );

    if (items.length === 0) {
      totals.products[paymentType] = roundMoney(
        totals.products[paymentType] + sale.total,
      );
      totals.products.total = roundMoney(totals.products.total + sale.total);
      continue;
    }

    for (const item of items) {
      const amount = roundMoney(item.subtotal);
      const category = saleItemCategory(item);
      if (category === "custom") {
        const group = customChargeGroup(item);
        totals.customCharges[group] = roundMoney(totals.customCharges[group] + amount);
      }
      totals[category][paymentType] = roundMoney(
        totals[category][paymentType] + amount,
      );
      totals[category].total = roundMoney(totals[category].total + amount);
    }
  }

  return totals;
}

function sanitizeSaleItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw inputError("Agrega al menos un producto al carrito.");
  }

  const itemsByProduct = new Map();

  for (const item of items) {
    const productId = text(item.productId || item.id);
    const quantity = number(item.quantity, 0);
    const isCustom =
      item.isCustom === true || productId.startsWith(CUSTOM_PRODUCT_ID_PREFIX);

    if (!productId || quantity <= 0) {
      throw inputError(
        "Todos los items deben tener producto y cantidad valida.",
      );
    }

    if (isCustom) {
      const name = text(item.name).slice(0, 200);
      const unitPrice = roundMoney(item.unitPrice || item.price);
      const isInstitutePayment = text(item.category) === "monthly";

      if (!name || unitPrice <= 0) {
        throw inputError(
          "Los cobros personalizados deben tener nombre y precio valido.",
        );
      }

      itemsByProduct.set(productId.slice(0, 36), {
        productId: productId.slice(0, 36),
        productName: name,
        productSku: isInstitutePayment
          ? INSTITUTE_PAYMENT_SKU
          : customChargeSku(item.customChargeType),
        quantity,
        unitPrice,
        isCustom: true,
      });
      continue;
    }

    const currentQuantity = itemsByProduct.get(productId)?.quantity || 0;
    itemsByProduct.set(productId, {
      productId,
      quantity: currentQuantity + quantity,
      isCustom: false,
    });
  }

  return Array.from(itemsByProduct.values());
}

async function getStockDocument(databases, productId, branchId) {
  const stockResult = await databases.listDocuments({
    databaseId,
    collectionId: collections.stock,
    queries: [
      Query.equal("productId", productId),
      Query.equal("branchId", branchId),
      Query.limit(1),
    ],
  });

  return stockResult.documents[0];
}

async function assertQrHasNotBeenUsed(databases, branchId, qrId) {
  const safeQrId = text(qrId);

  if (!safeQrId) {
    return;
  }

  const recentQrSales = await databases.listDocuments({
    databaseId,
    collectionId: collections.sales,
    queries: [Query.equal("branchId", branchId), Query.limit(500)],
  });
  const marker = `BanecoQR:${safeQrId}`;
  const alreadyUsed = recentQrSales.documents.some(
    (sale) =>
      sale.paymentMethodType === "qr" &&
      sale.status === "completed" &&
      text(sale.notes).includes(marker),
  );

  if (alreadyUsed) {
    throw inputError("Este QR ya fue registrado en una venta.", 409);
  }
}

async function fetchSummarySales(
  databases,
  context,
  filters,
  timeZone,
  staticQrSaleIds,
) {
  const { queries } = buildSalesQueries(context, filters, {
    paginate: false,
    staticQrSaleIds,
    timeZone,
  });
  const documents = [];
  let offset = 0;

  while (documents.length < SUMMARY_LIMIT) {
    const result = await databases.listDocuments({
      databaseId,
      collectionId: collections.sales,
      queries: [
        ...queries,
        Query.limit(Math.min(MAX_PAGE_SIZE, SUMMARY_LIMIT - documents.length)),
        Query.offset(offset),
      ],
    });

    documents.push(...result.documents);

    if (result.documents.length < MAX_PAGE_SIZE) {
      break;
    }

    offset += result.documents.length;
  }

  return documents
    .map(toSale)
    .filter((sale) => matchesSaleSearch(sale, filters.search));
}

async function resolveStaticQrSaleIds(databases, context, staticQrId) {
  if (!staticQrId) {
    return undefined;
  }

  const staticQr = await databases.getDocument({
    databaseId,
    collectionId: collections.staticQrs,
    documentId: staticQrId,
  });

  if (!canAccessBranch(context, staticQr.branchId)) {
    throw new ForbiddenError("No tienes acceso a este QR estático.");
  }

  const saleIds = [];
  let offset = 0;

  while (true) {
    const result = await databases.listDocuments({
      databaseId,
      collectionId: collections.staticQrPayments,
      queries: [
        Query.equal("staticQrId", staticQrId),
        Query.limit(500),
        Query.offset(offset),
      ],
    });

    saleIds.push(
      ...result.documents
        .map((payment) => text(payment.saleId))
        .filter(Boolean),
    );

    if (result.documents.length < 500) {
      break;
    }

    offset += result.documents.length;
  }

  return [...new Set(saleIds)];
}

export function getDefaultSalesDate(timeZone = DEFAULT_TIME_ZONE) {
  return formatLocalDate(new Date(), timeZone);
}

export async function getSalesFilterOptions(context) {
  const { databases } = createAdminClient(context.userAgent);
  const [branchesResult, paymentMethodsResult, cashiersResult] =
    await Promise.all([
      databases.listDocuments({
        databaseId,
        collectionId: collections.branches,
        queries: [Query.equal("isActive", true), Query.limit(500)],
      }),
      databases.listDocuments({
        databaseId,
        collectionId: collections.branchPaymentMethods,
        queries: [Query.equal("isEnabled", true), Query.limit(500)],
      }),
      databases.listDocuments({
        databaseId,
        collectionId: collections.userProfiles,
        queries: [Query.equal("isActive", true), Query.limit(500)],
      }),
    ]);

  const branches = branchesResult.documents
    .map(toBranch)
    .filter((branch) => context.isAdmin || canAccessBranch(context, branch.id))
    .sort((left, right) => left.name.localeCompare(right.name));
  const branchIds = new Set(branches.map((branch) => branch.id));
  const paymentMethods = paymentMethodsResult.documents
    .map(toPaymentMethod)
    .filter((method) => branchIds.has(method.branchId))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const cashiers = cashiersResult.documents
    .map(toCashier)
    .filter(
      (cashier) =>
        context.isAdmin ||
        cashier.allowedBranchIds.some((branchId) => branchIds.has(branchId)),
    )
    .sort((left, right) => left.name.localeCompare(right.name));

  return {
    branches,
    paymentMethods,
    cashiers,
  };
}

export async function listSales(context, filters = {}) {
  const { databases } = createAdminClient(context.userAgent);
  const { timeZone } = await getTimeZoneSettings(context);
  const search = text(filters.search);
  const staticQrSaleIds = await resolveStaticQrSaleIds(
    databases,
    context,
    text(filters.staticQrId),
  );
  const queryFilters = buildSalesQueries(context, filters, {
    paginate: !search,
    staticQrSaleIds,
    timeZone,
  });
  const queries = search
    ? [...queryFilters.queries, Query.limit(500)]
    : queryFilters.queries;
  const result = await databases.listDocuments({
    databaseId,
    collectionId: collections.sales,
    queries,
  });
  const sales = result.documents
    .map(toSale)
    .filter((sale) => matchesSaleSearch(sale, search));
  const paginatedSales = search
    ? sales.slice(
        queryFilters.offset,
        queryFilters.offset + queryFilters.pageSize,
      )
    : sales;
  const itemsBySaleId = await fetchSaleItemsBySaleIds(
    databases,
    paginatedSales.map((sale) => sale.id),
  );
  const summarySales = await fetchSummarySales(
    databases,
    context,
    { ...filters, search },
    timeZone,
    staticQrSaleIds,
  );

  return {
    sales: paginatedSales.map((sale) => ({
      ...sale,
      items: itemsBySaleId.get(sale.id) || [],
      origin: getSaleOrigin(sale, itemsBySaleId.get(sale.id) || []),
    })),
    summary: getSaleSummary(summarySales),
    page: queryFilters.page,
    pageSize: queryFilters.pageSize,
    total: search ? sales.length : result.total,
    dateFrom: queryFilters.dateRange.dateFrom,
    dateTo: queryFilters.dateRange.dateTo,
  };
}

export async function getDailyIncomeReport(context, filters = {}) {
  const branchId = text(filters.branchId);

  if (!branchId) {
    throw inputError("Selecciona una sucursal.");
  }

  if (!canAccessBranch(context, branchId)) {
    throw new ForbiddenError("No tienes acceso a esta sucursal.");
  }

  const { timeZone } = await getTimeZoneSettings(context);
  const reportDate = formatLocalDate(new Date(), timeZone);
  const { databases } = createAdminClient(context.userAgent);
  await assertPosTabEnabled(context, branchId, "daily", databases);
  const branchDocument = await databases.getDocument({
    databaseId,
    collectionId: collections.branches,
    documentId: branchId,
  });
  const { queries } = buildSalesQueries(
    context,
    {
      dateFrom: reportDate,
      dateTo: reportDate,
      branchId,
      // Los administradores consultan el consolidado de la sucursal. Los
      // cajeros mantienen el alcance de sus propias ventas.
      ...(context.isAdmin ? {} : { cashierId: context.user.id }),
      status: "completed",
    },
    { paginate: false, timeZone },
  );
  const documents = [];
  let offset = 0;
  let totalRecords = 0;

  while (documents.length < SUMMARY_LIMIT) {
    const result = await databases.listDocuments({
      databaseId,
      collectionId: collections.sales,
      queries: [
        ...queries,
        Query.limit(Math.min(MAX_PAGE_SIZE, SUMMARY_LIMIT - documents.length)),
        Query.offset(offset),
      ],
    });

    totalRecords = result.total;
    documents.push(...result.documents);

    if (result.documents.length < MAX_PAGE_SIZE) {
      break;
    }

    offset += result.documents.length;
  }

  const sales = documents.map(toSale);
  const itemsBySaleId = await fetchSaleItemsBySaleIds(
    databases,
    sales.map((sale) => sale.id),
  );
  const salesWithItems = sales.map((sale) => ({
    ...sale,
    items: itemsBySaleId.get(sale.id) || [],
    origin: getSaleOrigin(sale, itemsBySaleId.get(sale.id) || []),
  }));

  return {
    date: reportDate,
    timeZone,
    generatedAt: new Date().toISOString(),
    branch: toBranch(branchDocument),
    cashier: {
      id: context.user.id,
      name: context.profile?.name || context.user.name || context.user.email,
      email: context.user.email,
    },
    summary: {
      ...getSaleSummary(sales),
      incomeTotals: getIncomeCategoryTotals(salesWithItems),
    },
    sales: salesWithItems,
    totalRecords,
    isLimited: totalRecords > sales.length,
  };
}

export async function createSale(context, input, options = {}) {
  if (!options.databases) {
    const { withTransactionRetry } = await import("../appwrite/transaction.js");
    return withTransactionRetry(context.userAgent, (databases) =>
      createSale(context, input, { ...options, databases }),
    );
  }
  const branchId = text(input.branchId);
  const paymentMethodId = text(input.paymentMethodId);
  const rawItems = sanitizeSaleItems(input.items);

  if (!branchId || !paymentMethodId) {
    throw inputError("Sucursal y metodo de pago son obligatorios.");
  }

  if (!canAccessBranch(context, branchId)) {
    throw new ForbiddenError("No tienes acceso a esta sucursal.");
  }

  const databases =
    options.databases || createAdminClient(context.userAgent).databases;
  if (!options.paymentLinkId && !input.banecoQr?.paymentToken) {
    await assertPosSaleTabsEnabled(context, branchId, rawItems, databases);
  }
  const [branch, paymentMethod] = await Promise.all([
    databases.getDocument({
      databaseId,
      collectionId: collections.branches,
      documentId: branchId,
    }),
    databases.getDocument({
      databaseId,
      collectionId: collections.branchPaymentMethods,
      documentId: paymentMethodId,
    }),
  ]);

  if (!branch.isActive) {
    throw inputError("La sucursal seleccionada esta inactiva.");
  }

  if (!paymentMethod.isEnabled || paymentMethod.branchId !== branchId) {
    throw inputError("El metodo de pago no corresponde a la sucursal.");
  }

  const saleItems = [];

  for (const rawItem of rawItems) {
    const reserved = options.reservedItems?.find(
      (item) => item.productId === rawItem.productId,
    );
    if (reserved) {
      saleItems.push({
        ...reserved,
        productName: reserved.name,
        productSku: reserved.sku,
        isReserved: true,
      });
      continue;
    }
    if (rawItem.isCustom) {
      saleItems.push({
        productId: rawItem.productId,
        productName: rawItem.productName,
        productSku: rawItem.productSku,
        quantity: rawItem.quantity,
        unitPrice: rawItem.unitPrice,
        subtotal: roundMoney(rawItem.unitPrice * rawItem.quantity),
        isCustom: true,
      });
      continue;
    }

    const [product, stock] = await Promise.all([
      databases.getDocument({
        databaseId,
        collectionId: collections.products,
        documentId: rawItem.productId,
      }),
      getStockDocument(databases, rawItem.productId, branchId),
    ]);

    if (!product.isActive) {
      throw inputError(`El producto ${product.name} esta inactivo.`);
    }

    if (!stock || stock.quantity < rawItem.quantity) {
      throw inputError(`Stock insuficiente para ${product.name}.`);
    }

    saleItems.push({
      productId: product.$id,
      productName: product.name,
      productSku: product.sku,
      product,
      stock,
      quantity: rawItem.quantity,
      unitPrice: roundMoney(product.price),
      subtotal: roundMoney(product.price * rawItem.quantity),
      isCustom: false,
    });
  }

  const subtotal = roundMoney(
    saleItems.reduce((sum, item) => sum + item.subtotal, 0),
  );
  const discount = 0;
  const total = roundMoney(subtotal - discount);
  const amountPaid =
    paymentMethod.type === "cash" ? roundMoney(input.amountPaid) : total;

  if (paymentMethod.type === "cash" && amountPaid < total) {
    throw inputError("El monto recibido no cubre el total.");
  }

  let notes = text(input.notes);
  let senderName = "";

  if (paymentMethod.type === "qr") {
    const paymentConfig = parseConfig(paymentMethod.config);

    if (paymentConfig.provider !== "baneco") {
      throw inputError("El metodo QR no tiene proveedor Baneco configurado.");
    }

    const qrInput = input.banecoQr || {};
    const qrId = text(qrInput.qrId);
    const transactionId = text(qrInput.transactionId);
    const paymentToken = text(qrInput.paymentToken);
    const paidToken = text(qrInput.paidToken);

    if (!qrId || !paymentToken) {
      throw inputError("Primero genera y confirma el QR Baneco.");
    }

    await assertQrHasNotBeenUsed(databases, branchId, qrId);

    const qrPayment = paidToken
      ? assertPosBanecoQrPaidToken(
          {
            branchId,
            paymentMethodId,
            qrId,
            transactionId,
            paymentToken,
            paidToken,
            expectedAmount: total,
          },
          { allowExpired: options.allowExpiredQrToken === true },
        )
      : await assertPosBanecoQrPaid(context, {
          branchId,
          paymentMethodId,
          qrId,
          transactionId,
          paymentToken,
          expectedAmount: total,
        });
    senderName = text(qrPayment.senderName).slice(0, 160);
    const qrNote = [
      `BanecoQR:${qrId}`,
      `TX:${qrPayment.transactionId || transactionId || "-"}`,
    ].join(";");
    notes = [qrNote, notes].filter(Boolean).join(" | ").slice(0, 300);
  }

  const completedAt = new Date().toISOString();
  const receiptNumber = await allocateReceiptNumber(databases, {
    branchId,
    branchCode: branch.code,
  });
  const sale = await databases.createDocument({
    databaseId,
    collectionId: collections.sales,
    documentId: ID.unique(),
    data: {
      saleNumber: buildSaleNumber(branch.code),
      receiptNumber,
      branchId,
      branchName: branch.name,
      cashierId: context.user.id,
      cashierName:
        context.profile.name || context.user.name || context.user.email,
      status: "completed",
      subtotal,
      discount,
      total,
      paymentMethodId,
      paymentMethodType: paymentMethod.type,
      paymentMethodLabel: paymentMethod.label,
      amountPaid,
      change: roundMoney(Math.max(amountPaid - total, 0)),
      senderName,
      ...(text(options.paymentLinkId)
        ? { paymentLinkId: text(options.paymentLinkId).slice(0, 36) }
        : {}),
      notes,
      completedAt,
    },
    permissions: documentPermissions,
  });

  for (const item of saleItems) {
    await databases.createDocument({
      databaseId,
      collectionId: collections.saleItems,
      documentId: ID.unique(),
      data: {
        saleId: sale.$id,
        productId: item.productId,
        productName: item.productName,
        productSku: item.productSku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: 0,
        subtotal: item.subtotal,
      },
      permissions: documentPermissions,
    });

    if (item.isCustom || item.isReserved) {
      continue;
    }

    const updatedStock = await databases.decrementDocumentAttribute({
      databaseId,
      collectionId: collections.stock,
      documentId: item.stock.$id,
      attribute: "quantity",
      value: item.quantity,
      min: 0,
    });
    const newQty = updatedStock.quantity;
    const previousQty = roundMoney(newQty + item.quantity);

    await databases.createDocument({
      databaseId,
      collectionId: collections.stockMovements,
      documentId: ID.unique(),
      data: {
        productId: item.product.$id,
        branchId,
        type: "out",
        quantity: item.quantity,
        previousQty,
        newQty,
        reason: `Venta ${sale.saleNumber}`,
        saleId: sale.$id,
        userId: context.user.id,
      },
      permissions: documentPermissions,
    });
  }

  return {
    ...toSale(sale),
    branchCode: branch.code || "",
    whatsappNumber: branch.whatsappNumber || "",
    catalogPath: CATALOG_BRANCH_CODES.has(branch.code)
      ? publicCatalogPath(branch.code)
      : "",
  };
}

export async function cancelSale(context, saleId, input = {}) {
  assertAdmin(context);

  const { databases } = createAdminClient(context.userAgent);
  const saleDocument = await databases.getDocument({
    databaseId,
    collectionId: collections.sales,
    documentId: saleId,
  });
  const sale = toSale(saleDocument);

  if (sale.status !== "completed") {
    throw inputError("Solo se pueden anular ventas completadas.");
  }

  const saleItemsResult = await databases.listDocuments({
    databaseId,
    collectionId: collections.saleItems,
    queries: [Query.equal("saleId", saleId), Query.limit(500)],
  });
  const saleItems = saleItemsResult.documents.map(toSaleItem);

  if (saleItems.length === 0) {
    throw inputError("La venta no tiene items registrados.");
  }

  for (const item of saleItems) {
    if (
      item.productSku === CUSTOM_PRODUCT_SKU ||
      customChargeFromSku(item.productSku) ||
      item.productId.startsWith(CUSTOM_PRODUCT_ID_PREFIX)
    ) {
      continue;
    }

    const stock = await getStockDocument(
      databases,
      item.productId,
      sale.branchId,
    );
    const previousQty = stock?.quantity || 0;
    const newQty = roundMoney(previousQty + item.quantity);

    if (stock) {
      await databases.updateDocument({
        databaseId,
        collectionId: collections.stock,
        documentId: stock.$id,
        data: {
          quantity: newQty,
        },
      });
    } else {
      await databases.createDocument({
        databaseId,
        collectionId: collections.stock,
        documentId: ID.unique(),
        data: {
          productId: item.productId,
          branchId: sale.branchId,
          quantity: newQty,
          minStock: 0,
        },
        permissions: documentPermissions,
      });
    }

    await databases.createDocument({
      databaseId,
      collectionId: collections.stockMovements,
      documentId: ID.unique(),
      data: {
        productId: item.productId,
        branchId: sale.branchId,
        type: "adjustment",
        quantity: item.quantity,
        previousQty,
        newQty,
        reason: `Anulacion ${sale.saleNumber}`,
        saleId,
        userId: context.user.id,
      },
      permissions: documentPermissions,
    });
  }

  const reason = text(input.reason);
  const notes = reason
    ? `Anulada: ${reason}`.slice(0, 300)
    : `Anulada por ${context.profile.name || context.user.email}`.slice(0, 300);
  const updatedSale = await databases.updateDocument({
    databaseId,
    collectionId: collections.sales,
    documentId: saleId,
    data: {
      status: "cancelled",
      notes,
    },
  });

  return toSale(updatedSale);
}
