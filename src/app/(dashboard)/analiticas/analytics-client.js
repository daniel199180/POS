"use client";

import { customChargeGroups } from "@/lib/pos/custom-charges";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { localReportDate, shiftReportDate } from "@/lib/pos/report-dates";
import {
  buttonClass,
  inputClass,
  money,
  number,
  dateLabel,
  dateTime,
  categories,
  useAdminReport,
  ReportState,
  Panel,
  CategoryBar,
  CategoryLegend,
} from "../report-components";
import { DailyChart, Distribution, HourlyChart } from "./sales-charts";

function Change({ value }) {
  return (
    <p
      className={`mt-1 text-xs ${value === null ? "text-muted" : value >= 0 ? "text-emerald-700" : "text-amber-700"}`}
    >
      {value === null
        ? "Sin base en el período anterior"
        : `${value > 0 ? "+" : ""}${number(value)}% frente al período anterior`}
    </p>
  );
}

export default function AnalyticsClient({
  options,
  initialFilters,
  timeZone = "America/La_Paz",
}) {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const { data, loading, error, refresh } = useAdminReport(
    "/api/pos/admin/analytics",
    filters,
  );
  const setField = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }));
  function preset(value) {
    const today = localReportDate(new Date(), timeZone);
    const dateFrom =
      value === "month"
        ? `${today.slice(0, 7)}-01`
        : shiftReportDate(today, 1 - Number(value));
    const next = { ...draft, dateFrom, dateTo: today };
    setDraft(next);
    setFilters(next);
  }
  const summary = data?.summary;
  const maxBranch = Math.max(
    ...(data?.branches || []).map((branch) => branch.total),
    1,
  );

  return (
    <section className="sie-page space-y-5">
      <header className="sie-top">
        <div>
          <h1>Analíticas de ventas</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Compara sucursales, identifica qué genera ingresos y revisa la
            actividad de cada cajero.
          </p>
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={refresh}
          disabled={loading}
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft });
        }}
        className="rounded-card border border-line bg-white p-3"
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {[
            ["1", "Hoy"],
            ["7", "Últimos 7 días"],
            ["30", "Últimos 30 días"],
            ["month", "Este mes"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={`${buttonClass} h-7 text-xs`}
              onClick={() => preset(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="text-xs text-neutral-600">
            Desde
            <input
              type="date"
              required
              value={draft.dateFrom}
              className={inputClass}
              onChange={(event) => setField("dateFrom", event.target.value)}
            />
          </label>
          <label className="text-xs text-neutral-600">
            Hasta
            <input
              type="date"
              required
              min={draft.dateFrom}
              value={draft.dateTo}
              className={inputClass}
              onChange={(event) => setField("dateTo", event.target.value)}
            />
          </label>
          <label className="text-xs text-neutral-600">
            Sucursal
            <select
              value={draft.branchId}
              className={inputClass}
              onChange={(event) => setField("branchId", event.target.value)}
            >
              <option value="">Todas las sucursales</option>
              {options.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                  {branch.isActive ? "" : " (inactiva)"}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-neutral-600">
            Cajero
            <select
              value={draft.cashierId}
              className={inputClass}
              onChange={(event) => setField("cashierId", event.target.value)}
            >
              <option value="">Todos los cajeros</option>
              {options.users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.isActive ? "" : " (inactivo)"}
                </option>
              ))}
            </select>
          </label>
          <button
            className={`${buttonClass} bg-ink text-white`}
            disabled={loading}
          >
            Aplicar filtros
          </button>
        </div>
      </form>
      <ReportState loading={loading} error={error} />
      {data ? (
        <>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-neutral-600">
            <span>
              {dateLabel(data.range.dateFrom)} – {dateLabel(data.range.dateTo)}{" "}
              · Comparado con {dateLabel(data.range.previousFrom)} –{" "}
              {dateLabel(data.range.previousTo)}
            </span>
            <span>
              Actualizado: {dateTime(data.generatedAt, timeZone)} · Hora
              configurada
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-line bg-subtle p-4">
              <p className="text-xs text-neutral-700">Ingresos cobrados</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {money(summary.total)}
              </p>
              <Change value={summary.revenueChange} />
            </div>
            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-xs text-neutral-600">Ventas completadas</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {number(summary.count)}
              </p>
              <Change value={summary.countChange} />
            </div>
            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-xs text-neutral-600">Ticket promedio</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {money(summary.averageTicket)}
              </p>
              <Change value={summary.ticketChange} />
            </div>
            <div className="rounded-card border border-line bg-white p-4">
              <p className="text-xs text-neutral-600">
                Ventas anuladas / devueltas
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {number(summary.reversals)}{" "}
                <span className="text-sm text-neutral-600">
                  ({number(summary.reversalRate)}%)
                </span>
              </p>
              <p className="mt-1 text-xs text-muted">
                {money(summary.reversedTotal)} excluidos de ingresos
              </p>
            </div>
          </div>
          {!summary.count ? (
            <p className="rounded-md border border-control bg-white p-4 text-sm text-neutral-600">
              No hay ventas completadas en este período con los filtros
              seleccionados.
            </p>
          ) : null}
          {summary.incompleteSales ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {summary.incompleteSales} ventas tienen detalle faltante o
              inconsistente. Los totales se toman de la venta; los importes sin
              detalle se muestran aparte.
            </p>
          ) : null}
          <Panel
            title="Evolución de los ingresos"
            description="Importes diarios en Bs. Pasa sobre una barra para ver su detalle."
          >
            <DailyChart rows={data.daily} />
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel
              title="Ingresos por tipo de cobro"
              description="Las ventas mixtas se reparten según los ítems cobrados."
            >
              <Distribution
                entries={categories.map((category) => ({
                  name: category.name,
                  color: category.color,
                  value: summary.categories[category.key],
                }))}
                total={summary.total}
              />
            </Panel>
            <Panel
              title="Métodos de pago"
              description="Efectivo neto de cambio y pagos digitales de ventas completadas."
            >
              <Distribution
                entries={[
                  {
                    name: "Efectivo",
                    value: summary.payments.cash,
                    color: "#15805b",
                  },
                  { name: "QR", value: summary.payments.qr, color: "#0369a1" },
                  {
                    name: "Tarjeta",
                    value: summary.payments.card,
                    color: "#7550b1",
                  },
                  ...(summary.payments.other
                    ? [
                        {
                          name: "Otros",
                          value: summary.payments.other,
                          color: "#666666",
                        },
                      ]
                    : []),
                ]}
                total={summary.total}
              />
            </Panel>
          </div>
          {summary.categories.custom > 0 && summary.customCharges && (
            <Panel
              title="Cobros personalizados por tipo"
              description="Los porcentajes se calculan sobre el total de cobros personalizados. Las mensualidades del Instituto se contabilizan aparte."
            >
              <Distribution
                entries={customChargeGroups
                  .filter(({ id }) => summary.customCharges[id] > 0)
                  .map(({ id, label }) => ({
                    name: label,
                    value: summary.customCharges[id],
                    color: "#0f766e",
                  }))}
                total={summary.categories.custom}
              />
            </Panel>
          )}
          <Panel
            title="Origen de los pagos"
            description="Distingue los cobros realizados directamente en caja de los pagados mediante un enlace compartido."
          >
            <Distribution
              entries={[
                {
                  name: "POS directo",
                  value: summary.channels.pos,
                  color: "#737373",
                },
                {
                  name: "Enlace de pago",
                  value: summary.channels.paymentLink,
                  color: "#b45309",
                },
              ]}
              total={summary.total}
            />
          </Panel>
          <Panel
            title="Comparación entre sucursales"
            description="Participación en los ingresos del período seleccionado. Incluye sucursales sin ventas."
          >
            <CategoryLegend />
            <div className="mt-3 overflow-x-auto">
              <table className="pos-responsive-table w-full sm:min-w-[1150px] text-right text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Sucursal</th>
                    {[
                      "Ventas",
                      "Ingresos",
                      "Participación",
                      "Ticket promedio",
                      "Efectivo",
                      "QR",
                      "Tarjeta / otros",
                      "Por enlace",
                      "Anuladas",
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="px-3 py-2 font-medium whitespace-nowrap"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.branches.map((branch) => (
                    <tr key={branch.id} className="border-t border-line">
                      <td data-label="Sucursal" className="sm:min-w-44 px-3 py-3 text-left">
                        <span className="mb-2 block font-medium">
                          {branch.name}
                        </span>
                        <CategoryBar
                          values={branch.categories}
                          max={maxBranch}
                        />
                      </td>
                      <td data-label="Ventas" className="px-3 py-3">{branch.count}</td>
                      <td data-label="Ingresos" className="px-3 py-3 font-semibold whitespace-nowrap">
                        {money(branch.total)}
                      </td>
                      <td data-label="Participación" className="px-3 py-3 text-neutral-600">
                        {summary.total
                          ? number((branch.total / summary.total) * 100)
                          : 0}
                        %
                      </td>
                      <td data-label="Ticket promedio" className="px-3 py-3 whitespace-nowrap">
                        {money(branch.averageTicket)}
                      </td>
                      <td data-label="Efectivo" className="px-3 py-3 whitespace-nowrap text-emerald-700">
                        {money(branch.payments.cash)}
                      </td>
                      <td data-label="QR" className="px-3 py-3 whitespace-nowrap text-neutral-700">
                        {money(branch.payments.qr)}
                      </td>
                      <td data-label="Tarjeta / otros" className="px-3 py-3 whitespace-nowrap">
                        {money(branch.payments.card + branch.payments.other)}
                      </td>
                      <td data-label="Por enlace" className="px-3 py-3 whitespace-nowrap text-amber-700">
                        {money(branch.channels.paymentLink)}
                      </td>
                      <td data-label="Anuladas" className="px-3 py-3 text-neutral-600">
                        {branch.reversals}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title="Productos con más ingresos"
              description="Los 10 principales del catálogo, ordenados por ingreso. Excluye mensualidades y cobros personalizados."
            >
              {!data.products.length ? (
                <p className="py-8 text-center text-sm text-muted">
                  No hay ventas de productos en este período.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="pb-2 text-left font-medium">Producto</th>
                        <th className="px-3 pb-2 font-medium">Cantidad</th>
                        <th className="pb-2 font-medium">Ingresos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.products.map((product) => (
                        <tr
                          className="border-t border-line"
                          key={product.id}
                        >
                          <td className="py-2 text-left">
                            <p className="font-medium">{product.name}</p>
                            <p className="text-xs text-muted">
                              {product.sku}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            {number(product.quantity)}
                          </td>
                          <td className="py-2 whitespace-nowrap text-emerald-700">
                            {money(product.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel
              title="Horas de mayor actividad"
              description="Número de ventas por hora, acumulado en el período. Ayuda a planificar turnos de caja."
            >
              <HourlyChart rows={data.hourly} />
            </Panel>
          </div>
          <Panel
            title="Actividad por cajero"
            description="Volumen de cobros e ingresos registrados por usuario. El volumen depende también de sus turnos y sucursales."
          >
            {!data.cashiers.length ? (
              <p className="text-sm text-muted">
                Sin actividad para mostrar.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="pos-responsive-table w-full sm:min-w-[760px] text-right text-sm">
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="px-2 py-2 text-left font-medium">
                        Cajero
                      </th>
                      {[
                        "Ventas",
                        "Ingresos",
                        "Ticket promedio",
                        "Productos",
                        "Mensualidades",
                        "Personalizados",
                        "Por enlace",
                      ].map((title) => (
                        <th key={title} className="px-2 py-2 font-medium">
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.cashiers.map((cashier) => (
                      <tr
                        key={cashier.id}
                        className="border-t border-line"
                      >
                        <td data-label="Cajero" className="px-2 py-2 text-left font-medium">
                          {cashier.name}
                        </td>
                        <td data-label="Ventas" className="px-2 py-2">{cashier.count}</td>
                        {[
                          cashier.total,
                          cashier.averageTicket,
                          cashier.categories.products,
                          cashier.categories.monthly,
                          cashier.categories.custom,
                          cashier.channels.paymentLink,
                        ].map((amount, index) => (
                          <td
                            data-label={["Ingresos", "Ticket promedio", "Productos", "Mensualidades", "Personalizados", "Por enlace"][index]}
                            className="px-2 py-2 whitespace-nowrap"
                            key={index}
                          >
                            {money(amount)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <p className="text-xs leading-relaxed text-muted">
            Los ingresos incluyen únicamente ventas completadas en el POS. Las
            anulaciones se agrupan por la fecha original de la venta. El ticket
            promedio es ingresos / ventas completadas. Estos importes no
            representan utilidad: no hay costos históricos guardados por venta.
            Los cobros de mensualidades corresponden a registros del POS, no a
            la deuda pendiente en Control Instituto.
          </p>
        </>
      ) : null}
    </section>
  );
}
