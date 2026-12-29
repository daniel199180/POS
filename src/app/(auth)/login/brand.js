import { getLogoSettings } from "@/lib/pos/settings";

export async function getLoginBrand() {
  // Keep sign-in available even if the branding settings are unavailable.
  const settings = await getLogoSettings({}).catch(() => null);
  return {
    companyName: settings?.companyName || "Punto de venta",
    logoUrl: settings?.logo
      ? `/api/public/catalog/logo?v=${encodeURIComponent(settings.logo.updatedAt)}`
      : null,
  };
}
