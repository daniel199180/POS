export const appwriteConfig = {
  endpoint:
    process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ||
    process.env.APPWRITE_ENDPOINT ||
    "https://agencia-appwrite.n2wanx.easypanel.host/v1",
  projectId:
    process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ||
    process.env.APPWRITE_PROJECT_ID ||
    "6a3edc1b003419265462",
  projectName: process.env.APPWRITE_PROJECT_NAME || "pos",
  databaseId:
    process.env.APPWRITE_DATABASE_ID ||
    process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ||
    "pos_db",
  collections: {
    userProfiles: process.env.NEXT_PUBLIC_COL_USER_PROFILES || "user_profiles",
    branches: process.env.NEXT_PUBLIC_COL_BRANCHES || "branches",
    branchPaymentMethods:
      process.env.NEXT_PUBLIC_COL_BRANCH_PAYMENT_METHODS ||
      "branch_payment_methods",
    branchPaymentCredentials:
      process.env.COL_BRANCH_PAYMENT_CREDENTIALS ||
      "branch_payment_credentials",
    instituteApiSettings:
      process.env.COL_INSTITUTE_API_SETTINGS || "institute_api_settings",
    categories: process.env.NEXT_PUBLIC_COL_CATEGORIES || "categories",
    products: process.env.NEXT_PUBLIC_COL_PRODUCTS || "products",
    skuSequences: process.env.COL_SKU_SEQUENCES || "sku_sequences",
    receiptSequences: process.env.COL_RECEIPT_SEQUENCES || "receipt_sequences",
    stock: process.env.NEXT_PUBLIC_COL_STOCK || "stock",
    stockMovements:
      process.env.NEXT_PUBLIC_COL_STOCK_MOVEMENTS || "stock_movements",
    inventoryGrants:
      process.env.NEXT_PUBLIC_COL_INVENTORY_GRANTS || "inventory_grants",
    sales: process.env.NEXT_PUBLIC_COL_SALES || "sales",
    saleItems: process.env.NEXT_PUBLIC_COL_SALE_ITEMS || "sale_items",
    paymentLinks: process.env.COL_PAYMENT_LINKS || "payment_links",
    staticQrs: process.env.COL_STATIC_QRS || "static_qrs",
    staticQrPayments:
      process.env.COL_STATIC_QR_PAYMENTS || "static_qr_payments",
    auditEvents: process.env.COL_AUDIT_EVENTS || "audit_events",
    posUiSettings: process.env.COL_POS_UI_SETTINGS || "pos_ui_settings",
    mcpProductRequests: "mcp_product_requests",
    mcpSettings: process.env.COL_MCP_SETTINGS || "mcp_settings",
  },
  storageBucket:
    process.env.NEXT_PUBLIC_APPWRITE_STORAGE_BUCKET || "pos_images",
  sessionCookie:
    process.env.SESSION_COOKIE_NAME || "a_session_6a3edc1b003419265462",
};
