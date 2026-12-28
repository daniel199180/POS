// Custom lines already store their own SKU. Keep the original CUSTOM code for
// old clients and payment links, and never infer a type from free-form text.
export const customChargeTypes = [
  { id: "material", label: "Material", sku: "CUSTOM:MATERIAL" },
  { id: "monthly", label: "Mensualidad", sku: "CUSTOM:MONTHLY" },
  { id: "enrollment", label: "Matrícula", sku: "CUSTOM:ENROLLMENT" },
  { id: "other", label: "Otros", sku: "CUSTOM:OTHER" },
];

export function customChargeSku(type) {
  if (type == null) return "CUSTOM";
  const entry = customChargeTypes.find(({ id }) => id === type);
  if (!entry) {
    const error = new Error("Selecciona un tipo de cobro válido.");
    error.status = 400;
    throw error;
  }
  return entry.sku;
}

export function customChargeFromSku(sku) {
  return customChargeTypes.find((entry) => entry.sku === sku);
}

export function displaySku(sku) {
  const type = customChargeFromSku(sku);
  return type ? "Personalizado · " + type.label : sku;
}

export const customChargeGroups = [
  ...customChargeTypes,
  { id: "staticQr", label: "QR estático" },
  { id: "untyped", label: "Sin clasificar" },
];

export function customChargeGroup(item) {
  const type = customChargeFromSku(item.productSku);
  if (type) return type.id;
  return /^qr estático:/i.test(String(item.productName || "").trim())
    ? "staticQr"
    : "untyped";
}

export function emptyChargeTotals() {
  return Object.fromEntries(customChargeGroups.map(({ id }) => [id, 0]));
}
