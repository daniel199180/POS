import { getLogoSettings } from "@/lib/pos/settings";
import PaymentPageClient from "./payment-page-client";

export const metadata = {
  title: "Cobro por enlace",
  description: "Detalle y pago seguro de un cobro del POS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaymentPage({ params }) {
  const [{ token }, brand] = await Promise.all([
    params,
    getLogoSettings({}).catch(() => null),
  ]);
  return (
    <PaymentPageClient
      key={token}
      token={token}
      companyName={brand?.companyName || "Punto de venta"}
    />
  );
}
