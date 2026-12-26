"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export const inputClass =
  "mt-1 h-11 w-full rounded-md border border-control bg-white px-2 text-sm text-ink outline-none focus:border-ink";
export const buttonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-control px-3 text-sm font-medium transition hover:border-neutral-700 disabled:cursor-not-allowed disabled:opacity-50";
export const money = (value) =>
  new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency: "BOB",
    maximumFractionDigits: 2,
  }).format(value || 0);
export const number = (value) =>
  new Intl.NumberFormat("es-BO", { maximumFractionDigits: 2 }).format(
    value || 0,
  );
export const dateLabel = (value) =>
  value?.split("-").reverse().join("/") || "—";
export const dateTime = (value, timeZone = "America/La_Paz") =>
  new Intl.DateTimeFormat("es-BO", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));

export const categories = [
  { key: "products", name: "Productos", color: "#15805b" },
  { key: "monthly", name: "Mensualidades", color: "#0369a1" },
  { key: "custom", name: "Cobros personalizados", color: "#7550b1" },
  { key: "unclassified", name: "Sin detalle", color: "#666666" },
];

export function useAdminReport(url, filters) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, loading: true, error: "" });
    async function load() {
      try {
        const response = await fetch(`${url}?${new URLSearchParams(filters)}`, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "No se pudo cargar el reporte.");
        if (!controller.signal.aborted)
          setState({ data, loading: false, error: "" });
      } catch (error) {
        if (!controller.signal.aborted)
          setState({ data: null, loading: false, error: error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [url, filters, revision]);
  return { ...state, refresh: () => setRevision((value) => value + 1) };
}

export function ReportState({ loading, error }) {
  if (loading)
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 py-16 text-sm text-neutral-600"
      >
        <Loader2 className="size-4 animate-spin" />
        Cargando registros…
      </div>
    );
  if (error)
    return (
      <p
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        {error}
      </p>
    );
  return null;
}

export function Panel({ title, description, children, className = "" }) {
  return (
    <section
      className={`min-w-0 rounded-card border border-line bg-white p-4 ${className}`}
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      {description ? (
        <p className="mt-1 text-xs text-neutral-600">{description}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function CategoryLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-600">
      {categories.map((category) => (
        <span key={category.key} className="inline-flex items-center gap-1.5">
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: category.color }}
          />
          {category.name}
        </span>
      ))}
    </div>
  );
}

export function CategoryBar({ values, max }) {
  return (
    <div
      className="flex h-2 overflow-hidden rounded bg-subtle"
      aria-hidden="true"
    >
      {categories.map((category) => (
        <span
          key={category.key}
          style={{
            backgroundColor: category.color,
            width: `${max > 0 ? (values[category.key] / max) * 100 : 0}%`,
          }}
        />
      ))}
    </div>
  );
}
