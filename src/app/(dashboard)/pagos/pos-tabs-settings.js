"use client";

import { useMemo, useState } from "react";
import {
  GraduationCap,
  Link2,
  ListChecks,
  Loader2,
  Package,
  Plus,
  QrCode,
} from "lucide-react";

const tabOptions = [
  {
    id: "products",
    label: "Productos",
    description: "Catálogo, buscador y venta de productos.",
    Icon: Package,
    tone: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  {
    id: "monthly",
    label: "Mensualidades",
    description: "Consulta y cobro de cuotas de estudiantes.",
    Icon: GraduationCap,
    tone: "text-neutral-700 bg-subtle border-line",
  },
  {
    id: "custom",
    label: "Cobro personalizado",
    description: "Cobros libres sin un producto del catálogo.",
    Icon: Plus,
    tone: "text-ink bg-canvas border-control",
  },
  {
    id: "staticQr",
    label: "QR estático",
    description: "QR reutilizable sin monto fijo y consulta de pagos.",
    Icon: QrCode,
    tone: "text-neutral-700 bg-subtle border-line",
  },
  {
    id: "links",
    label: "Cobro por enlace",
    description: "Enlaces compartibles y seguimiento de sus pagos.",
    Icon: Link2,
    tone: "text-amber-800 bg-amber-50 border-amber-200",
  },
  {
    id: "daily",
    label: "Ventas del día",
    description: "Detalle de ingresos para el cuadre diario.",
    Icon: ListChecks,
    tone: "text-neutral-700 bg-subtle border-line",
  },
];

const defaultTabs = Object.fromEntries(tabOptions.map(({ id }) => [id, true]));

export default function PosTabsSettings({
  branchId,
  branchName,
  initialSettings,
  canManage,
  onChange,
}) {
  const [tabs, setTabs] = useState({
    ...defaultTabs,
    ...(initialSettings?.tabs || initialSettings || {}),
  });
  const [savingTab, setSavingTab] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const activeCount = useMemo(
    () => tabOptions.filter(({ id }) => tabs[id]).length,
    [tabs],
  );

  async function toggleTab(tabId) {
    if (!canManage || !branchId || savingTab) return;

    const nextTabs = { ...tabs, [tabId]: !tabs[tabId] };
    if (!Object.values(nextTabs).some(Boolean)) {
      setError("Debes mantener al menos una pestaña activa.");
      return;
    }

    const previousTabs = tabs;
    setTabs(nextTabs);
    setSavingTab(tabId);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/pos/manage/payments/tabs", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ branchId, tabs: nextTabs }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload.message || "No se pudo guardar la configuración.",
        );
      }

      setTabs(payload.tabs);
      onChange?.(payload);
      setMessage(`Las pestañas de ${branchName} fueron actualizadas.`);
    } catch (saveError) {
      setTabs(previousTabs);
      setError(saveError.message || "No se pudo guardar la configuración.");
    } finally {
      setSavingTab("");
    }
  }

  return (
    <div className="overflow-hidden rounded-card border border-line bg-white">
      <div className="flex flex-col gap-2 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-muted uppercase">
            Punto de venta
          </p>
          <h2 className="mt-1 text-lg font-semibold text-ink">
            Pestañas disponibles
          </h2>
          <p className="mt-1 text-xs text-muted">
            Define qué herramientas pueden ver los cajeros en {branchName}.
          </p>
        </div>
        <span className="w-fit rounded-md border border-control bg-canvas px-2.5 py-1 text-xs font-medium text-neutral-700">
          {activeCount} de {tabOptions.length} activas
        </span>
      </div>

      <div className="divide-y divide-line">
        {tabOptions.map(({ id, label, description, Icon, tone }) => {
          const isActive = tabs[id];
          const isLastActive = isActive && activeCount === 1;

          return (
            <div
              key={id}
              className="flex items-center gap-3 px-4 py-3 transition hover:bg-subtle"
            >
              <div
                className={`grid size-10 shrink-0 place-items-center rounded-md border ${tone}`}
              >
                <Icon className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  {label}
                </p>
                <p className="mt-0.5 text-xs text-muted">{description}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`hidden text-xs sm:block ${isActive ? "text-emerald-700" : "text-muted"}`}
                >
                  {isActive ? "Activa" : "Oculta"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label={`${isActive ? "Desactivar" : "Activar"} ${label}`}
                  title={
                    isLastActive
                      ? "Debe quedar al menos una pestaña activa"
                      : undefined
                  }
                  disabled={
                    !canManage ||
                    !branchId ||
                    Boolean(savingTab) ||
                    isLastActive
                  }
                  onClick={() => toggleTab(id)}
                  className={`relative h-7 w-12 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    isActive
                      ? "border-ink bg-ink"
                      : "border-control bg-canvas"
                  }`}
                >
                  <span
                    className={`absolute top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-white text-ink shadow transition ${
                      isActive ? "left-6" : "left-1"
                    }`}
                  >
                    {savingTab === id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : null}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {message || error ? (
        <p
          className={`border-t px-4 py-3 text-xs ${
            error
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
          role="status"
        >
          {error || message}
        </p>
      ) : null}
    </div>
  );
}
