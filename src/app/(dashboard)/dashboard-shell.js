"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell,
  Download,
  LogOut,
  History,
  Link2,
  ChartNoAxesCombined,
  Menu,
  Moon,
  Sun,
  Package,
  PanelLeftClose,
  CreditCard,
  QrCode,
  ReceiptText,
  Settings,
  ShoppingCart,
  Store,
  Users,
  X,
} from "lucide-react";
import { themeKey } from "@/app/theme";
import { useInstallation } from "./install-provider";
import NotificationCenter from "./notification-center";
import ReceiptPrintMonitor from "./receipt-print-monitor";

const navigation = [
  {
    href: "/",
    label: "Punto de venta",
    icon: ShoppingCart,
  },
  {
    href: "/enlaces-pago",
    label: "Enlaces de pago",
    icon: Link2,
  },
  {
    href: "/qr-estaticos",
    label: "QR estáticos",
    icon: QrCode,
  },
  {
    href: "/productos",
    label: "Productos",
    group: "Gestión",
    icon: Package,
    adminOnly: true,
    inventoryAccess: true,
  },
  {
    href: "/sucursales",
    label: "Sucursales",
    icon: Store,
    adminOnly: true,
  },
  {
    href: "/ventas",
    label: "Ventas",
    icon: ReceiptText,
    adminOnly: true,
  },
  {
    href: "/pagos",
    label: "Pagos",
    icon: CreditCard,
    adminOnly: true,
  },
  {
    href: "/analiticas",
    label: "Analíticas",
    group: "Administración",
    icon: ChartNoAxesCombined,
    superAdminOnly: true,
  },
  {
    href: "/historial",
    label: "Historial de cambios",
    group: "Administración",
    icon: History,
    adminOnly: true,
  },
  {
    href: "/usuarios",
    label: "Usuarios",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/instalar",
    label: "Instalar app",
    icon: Download,
    superAdminOnly: true,
  },
  {
    href: "/configuraciones",
    label: "Configuraciones",
    icon: Settings,
    adminOnly: true,
  },
];

function BrandBlock({ collapsed, settings }) {
  const logoUrl = settings?.logo?.url;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt="Logo POS"
          className="size-10 shrink-0 rounded-md object-contain"
        />
      ) : (
        <span className="bg-ink grid size-10 shrink-0 place-items-center rounded-md text-white">
          <Store size={21} strokeWidth={1.8} aria-label="POS" />
        </span>
      )}
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <strong className="block truncate text-[15px]">POS 2.1</strong>
          <span className="text-muted text-xs">Backoffice</span>
        </div>
      )}
    </div>
  );
}

export default function DashboardShell({ user, profile, settings, children }) {
  const router = useRouter();
  const { standalone } = useInstallation();
  const [showAlerts, setShowAlerts] = useState(false);
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
    function syncTheme(event) {
      if (event.key !== themeKey && event.key !== null) return;
      const enabled = event.newValue === "dark";
      document.documentElement.dataset.theme = enabled ? "dark" : "light";
      setDark(enabled);
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  function toggleTheme() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem(themeKey, theme);
    } catch {
      // The current tab can still switch themes when storage is blocked.
    }
  }

  const visibleNavigation = navigation.filter((item) => {
    if (standalone && item.href === "/instalar") return false;
    if (item.superAdminOnly) {
      return profile.role === "super_admin";
    }

    if (
      !item.adminOnly ||
      profile.role === "admin" ||
      profile.role === "super_admin"
    ) {
      return true;
    }

    return (
      item.inventoryAccess &&
      (profile.canIncreaseInventory || profile.canCreateProducts)
    );
  });

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const desktopViewport = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = (event) => {
      if (event.matches) setIsMobileMenuOpen(false);
    };

    desktopViewport.addEventListener("change", closeOnDesktop);
    return () => desktopViewport.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsMobileMenuOpen(false);
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isMobileMenuOpen]);

  async function handleSignOut() {
    setIsSigningOut(true);

    // Also revoke locally on shared terminals if the remote session has expired.
    if ("serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const device = await registration?.pushManager?.getSubscription();
        await device?.unsubscribe();
        const notices = await registration?.getNotifications?.();
        notices?.forEach((notice) => notice.close());
      } catch {
        // A browser permission error must never prevent logout.
      }
    }
    await fetch("/api/auth/logout", {
      method: "POST",
    });

    router.replace("/login");
    router.refresh();
  }

  const role = profile.role === "super_admin" ? "Super admin" : profile.role;
  const name = user.name || "Sin nombre";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  function renderSidebar(mobile) {
    const compact = !mobile && collapsed;
    const toggleLabel = mobile
      ? "Cerrar menú principal"
      : compact
        ? "Expandir menú"
        : "Replegar menú";
    const ToggleIcon = mobile ? X : compact ? Menu : PanelLeftClose;
    return (
      <div className="flex h-full flex-col gap-[22px] px-3.5 py-5">
        <div
          className={`flex shrink-0 items-center justify-between gap-2 ${compact ? "flex-col" : ""}`}
        >
          <BrandBlock collapsed={compact} settings={settings} />
          <button
            type="button"
            className="sie-icon-button"
            onClick={() =>
              mobile
                ? setIsMobileMenuOpen(false)
                : setCollapsed((current) => !current)
            }
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            <ToggleIcon size={19} />
          </button>
        </div>
        <nav
          aria-label="Navegación principal"
          className="min-h-0 flex-1 space-y-[3px] overflow-y-auto"
        >
          {visibleNavigation.map((item, index) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <div key={item.href}>
                {!compact &&
                  (index === 0 ||
                    (item.group &&
                      item.group !== visibleNavigation[index - 1].group)) && (
                    <p
                      className={`text-muted px-3 pb-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase ${index ? "pt-3.5" : ""}`}
                    >
                      {item.group || "Operación"}
                    </p>
                  )}
                <Link
                  href={item.href}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  onClick={
                    mobile ? () => setIsMobileMenuOpen(false) : undefined
                  }
                  title={item.label}
                  className={`flex h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors ${isActive ? "bg-ink text-white" : "hover:bg-subtle hover:text-ink text-neutral-700"} ${compact ? "justify-center" : ""}`}
                >
                  <Icon className="size-[19px] shrink-0" strokeWidth={1.75} />
                  {!compact && <span>{item.label}</span>}
                </Link>
              </div>
            );
          })}
        </nav>
        <button
          type="button"
          title="Notificaciones"
          aria-label="Notificaciones"
          onClick={() => {
            setIsMobileMenuOpen(false);
            setShowAlerts(true);
          }}
          className={`hover:bg-subtle flex h-11 shrink-0 items-center gap-3 rounded-md px-3 text-sm font-medium ${compact ? "justify-center" : ""}`}
        >
          <Bell size={19} />
          {!compact && "Notificaciones"}
        </button>
        <button
          type="button"
          role="switch"
          aria-label="Modo oscuro"
          aria-checked={dark}
          title={dark ? "Activar modo claro" : "Activar modo oscuro"}
          onClick={toggleTheme}
          className={`hover:bg-subtle flex h-11 shrink-0 items-center gap-3 rounded-md px-3 text-sm font-medium text-neutral-700 transition-colors ${compact ? "justify-center" : ""}`}
        >
          {dark ? <Sun size={19} /> : <Moon size={19} />}
          {!compact && (
            <>
              Modo oscuro
              <span
                aria-hidden="true"
                className={`ml-auto flex h-6 w-11 items-center rounded-full p-[3px] ${dark ? "bg-ink" : "bg-neutral-400"}`}
              >
                <span
                  className={`size-[18px] rounded-full bg-white motion-safe:transition-transform ${dark ? "translate-x-5" : ""}`}
                />
              </span>
            </>
          )}
        </button>
        <div
          className={`border-line flex shrink-0 items-center gap-2.5 border-t pt-3 ${compact ? "flex-col" : ""}`}
        >
          <span
            className="border-line bg-subtle grid size-9 shrink-0 place-items-center rounded-full border text-xs font-semibold"
            title={name}
          >
            {initials}
          </span>
          {!compact && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-semibold">{name}</p>
              <p className="text-muted truncate text-xs" title={user.email}>
                {user.email}
              </p>
              <p className="text-muted mt-0.5 truncate text-xs capitalize">
                {role}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="sie-icon-button"
            aria-label={isSigningOut ? "Cerrando..." : "Cerrar sesión"}
            title={isSigningOut ? "Cerrando..." : "Cerrar sesión"}
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <main
      className="flex min-h-[100dvh]"
      style={{ "--sidebar-width": collapsed ? "76px" : "260px" }}
    >
      <NotificationCenter
        key={user.id}
        profile={profile}
        open={showAlerts}
        onClose={() => setShowAlerts(false)}
      />
      <ReceiptPrintMonitor defaultBranchId={profile.branchId || ""} />
      <aside className="border-line sticky top-0 hidden h-[100dvh] w-(--sidebar-width) shrink-0 self-start border-r bg-white motion-safe:transition-[width] lg:block">
        {renderSidebar(false)}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="border-line sticky top-0 z-40 flex h-[72px] items-center justify-between gap-3 border-b bg-white px-4 lg:hidden">
          <BrandBlock settings={settings} />
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="sie-icon-button"
            aria-label="Abrir menú principal"
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
          >
            <Menu size={20} />
          </button>
        </header>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/45"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="Cerrar menú principal"
            />
            <aside
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label="Menú principal"
              className="border-line relative h-[100dvh] w-[min(18rem,calc(100%-3rem))] border-r bg-white shadow-xl"
            >
              {renderSidebar(true)}
            </aside>
          </div>
        )}
        {children}
      </div>
    </main>
  );
}
