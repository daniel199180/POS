import { getLoginBrand } from "./brand";
import LoginCard from "./login-card";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { companyName } = await getLoginBrand();
  return { title: `${companyName} · Iniciar sesión` };
}

export default async function LoginPage() {
  const brand = await getLoginBrand();
  return <LoginCard {...brand} />;
}
