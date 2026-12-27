import InstallProvider from "./install-provider";
import DashboardShell from "./dashboard-shell";
import { getCurrentUserContext } from "@/lib/pos/auth";
import { getLogoSettings } from "@/lib/pos/settings";

export default async function DashboardLayout({ children }) {
  const context = await getCurrentUserContext();
  let settings = { logo: null };

  try {
    settings = await getLogoSettings(context);
  } catch {
    settings = { logo: null };
  }

  return (
    <InstallProvider allowed={context.isSuperAdmin}>
      {context.isSuperAdmin && (
        <>
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-title" content="POS" />
          <meta
            name="apple-mobile-web-app-status-bar-style"
            content="default"
          />
          <link
            rel="manifest"
            href="/api/pos/manifest"
            crossOrigin="use-credentials"
          />
          <link
            rel="apple-touch-icon"
            sizes="180x180"
            href={
              "/api/public/app-icon/180.png?v=" +
              encodeURIComponent(settings.logo?.updatedAt || "1")
            }
          />
        </>
      )}
      <DashboardShell
        user={context.user}
        profile={context.profile}
        settings={settings}
      >
        {children}
      </DashboardShell>
    </InstallProvider>
  );
}
