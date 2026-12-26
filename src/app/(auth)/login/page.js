import { getLogoSettings } from "@/lib/pos/settings";
import LoginCard from "./login-card";

export const dynamic = "force-dynamic";

async function getLoginBrand() {
  // Keep sign-in available even if the branding settings are unavailable.
  const settings = await getLogoSettings({}).catch(() => null);
  return {
    companyName: settings?.companyName || "Punto de venta",
    logoUrl: settings?.logo
      ? `/api/public/catalog/logo?v=${encodeURIComponent(settings.logo.updatedAt)}`
      : null,
  };
}

export async function generateMetadata() {
  const { companyName } = await getLoginBrand();
  return { title: `${companyName} · Iniciar sesión` };
}

export default async function LoginPage() {
  const brand = await getLoginBrand();
  return <LoginCard {...brand} />;
}
