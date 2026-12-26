"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { paymentLinkDisplayStatus } from "@/lib/pos/payment-link-view";
import PaymentLinksHistory from "./payment-links-history";
import {
  CalendarClock,
  Check,
  Clipboard,
  ExternalLink,
  Loader2,
  Printer,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { printPaymentLinkReceipt } from "@/lib/pos/payment-link-receipt-client";
import { setActiveReceiptBranchId } from "@/lib/pos/receipt-printing";

function money(value) {
  return new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency: "BOB",
  }).format(value || 0);
}

const statusLabel = {
  open: "Listo para pagar",
  qr_pending: "QR pendiente",
  processing: "Confirmando",
  payment_received: "Pago recibido",
  paid: "Pagado",
  expired: "Vencido",
  cancelled: "Cancelado",
  failed: "Con error",
};

function fullUrl(path) {
  if (!path || typeof window === "undefined") return "";
  return new URL(path, window.location.origin).toString();
}

export default function PaymentLinksClient({
  branchId,
  branchName,
  refreshKey = 0,
  onCancelled,
  showHistoryButton = false,
  branchOptions = [],
  isAdmin = false,
  timeZone = "America/La_Paz",
}) {
  const [selectedBranchId, setSelectedBranchId] = useState(branchId);
  const [links, setLinks] = useState([]);
  const [copiedId, setCopiedId] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState("");
  const [printingId, setPrintingId] = useState("");
  const [message, setMessage] = useState("");
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const requestSequence = useRef(0);
  const [summary, setSummary] = useState({
    ready: 0,
    expired: 0,
    cancelled: 0,
  });
  const [activeFilter, setActiveFilter] = useState("all");
  const [totalLinks, setTotalLinks] = useState(0);
  const [mainPage, setMainPage] = useState(1);
  const [mainNextCursor, setMainNextCursor] = useState("");
  const [mainCursors, setMainCursors] = useState({});
  const [history, setHistory] = useState({
    links: [],
    page: 1,
    nextCursor: "",
    cursors: {},
    total: 0,
  });
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchPage = useCallback(
    async (cursor = "", filter = "all") => {
      if (!selectedBranchId) return;
      const params = new URLSearchParams({
        branchId: selectedBranchId,
        limit: "50",
        filter,
      });
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`/api/pos/payment-links?${params}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload.message || "No se pudieron cargar los enlaces.",
        );
      }
      return payload;
    },
    [selectedBranchId],
  );

  const loadLinks = useCallback(
    async (page = 1, cursor = "", filter = activeFilter) => {
      const sequence = ++requestSequence.current;
      setIsLoading(true);
      setError("");
      try {
        const payload = await fetchPage(cursor, filter);
        if (sequence !== requestSequence.current) return;
        setLinks(payload.links || []);
        setSummary(payload.summary || { ready: 0, expired: 0, cancelled: 0 });
        setTotalLinks(payload.total || 0);
        setMainPage(page);
        setMainNextCursor(payload.nextCursor || "");
      } catch (requestError) {
        if (sequence === requestSequence.current)
          setError(requestError.message);
      } finally {
        if (sequence === requestSequence.current) setIsLoading(false);
      }
    },
    [activeFilter, fetchPage],
  );

  const loadHistoryPage = useCallback(
    async (page, cursor = "") => {
      const sequence = ++requestSequence.current;
      setHistoryLoading(true);
      setError("");
      try {
        const payload = await fetchPage(cursor);
        if (sequence !== requestSequence.current) return;
        setHistory((current) => ({
          ...current,
          links: payload.links || [],
          page,
          nextCursor: payload.nextCursor || "",
          total: payload.total || 0,
        }));
        setSummary(payload.summary || { ready: 0, expired: 0, cancelled: 0 });
        setTotalLinks(payload.total || 0);
      } catch (requestError) {
        if (sequence === requestSequence.current)
          setError(requestError.message);
      } finally {
        if (sequence === requestSequence.current) setHistoryLoading(false);
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    setLinks([]);
    setSummary({ ready: 0, expired: 0, cancelled: 0 });
    setActiveFilter("all");
    setTotalLinks(0);
    setMainPage(1);
    setMainNextCursor("");
    setMainCursors({});
    setHistory({ links: [], page: 1, nextCursor: "", cursors: {}, total: 0 });
    setIsHistoryOpen(false);
    return () => {
      requestSequence.current++;
    };
  }, [branchId, selectedBranchId]);

  useEffect(() => {
    if (selectedBranchId) setActiveReceiptBranchId(selectedBranchId);
  }, [selectedBranchId]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks, refreshKey]);

  useEffect(() => {
    const refresh = () => loadLinks();
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("pos:payment-link-receipt", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pos:payment-link-receipt", refresh);
    };
  }, [loadLinks]);

  useEffect(() => {
    if (!isHistoryOpen) return;
    const interval = window.setInterval(() => {
      const cursor =
        history.page === 1 ? "" : history.cursors[history.page] || "";
      loadHistoryPage(history.page, cursor);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [history.cursors, history.page, isHistoryOpen, loadHistoryPage]);

  function openHistory() {
    setIsHistoryOpen(true);
    loadHistoryPage(1);
  }

  function nextHistoryPage() {
    if (!history.nextCursor) return;
    const nextPage = history.page + 1;
    setHistory((current) => ({
      ...current,
      cursors: { ...current.cursors, [nextPage]: current.nextCursor },
    }));
    loadHistoryPage(nextPage, history.nextCursor);
  }

  function previousHistoryPage() {
    if (history.page <= 1) return;
    const previousPage = history.page - 1;
    loadHistoryPage(previousPage, history.cursors[previousPage] || "");
  }

  function nextMainPage() {
    if (!mainNextCursor) return;
    const nextPage = mainPage + 1;
    setMainCursors((current) => ({
      ...current,
      [nextPage]: mainNextCursor,
    }));
    loadLinks(nextPage, mainNextCursor);
  }

  function previousMainPage() {
    if (mainPage <= 1) return;
    const previousPage = mainPage - 1;
    loadLinks(previousPage, mainCursors[previousPage] || "");
  }

  function changeFilter(filter) {
    setActiveFilter(filter);
    setLinks([]);
    setMainPage(1);
    setMainNextCursor("");
    setMainCursors({});
  }

  async function copyLink(link) {
    const url = fullUrl(link.sharePath);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId(""), 1800);
    } catch {
      setError(
        "No se pudo copiar. Abre el enlace y copialo desde el navegador.",
      );
    }
  }

  async function cancelLink(link) {
    setCancellingId(link.id);
    setError("");
    try {
      const response = await fetch(`/api/pos/payment-links/${link.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "No se pudo cancelar el enlace.");
      }
      setLinks((current) =>
        current.map((candidate) =>
          candidate.id === link.id ? payload.link : candidate,
        ),
      );
      onCancelled?.(payload.link);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCancellingId("");
    }
  }

  async function printLinkReceipt(link) {
    setPrintingId(link.id);
    setError("");
    setMessage("");
    try {
      const { result, receiptState } = await printPaymentLinkReceipt(link.id);
      const updatedState = receiptState || {
        receiptPrintStatus: link.receiptPrintStatus || "printed",
        receiptPrintedAt: link.receiptPrintedAt || "",
        receiptPrintError: "",
      };
      const update = (candidate) =>
        candidate.id === link.id
          ? { ...candidate, ...updatedState }
          : candidate;
      setLinks((current) => current.map(update));
      setHistory((current) => ({
        ...current,
        links: current.links.map(update),
      }));
      setMessage(
        result.mode === "browser"
          ? `Recibo ${link.saleNumber} preparado para imprimir.`
          : `Recibo ${link.saleNumber} enviado a ${result.printerName}.`,
      );
    } catch (printError) {
      setError(
        printError.message ||
          "No se pudo imprimir. Revisa QZ Tray y la impresora.",
      );
      await loadLinks();
    } finally {
      setPrintingId("");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="link-toolbar flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          {isAdmin && branchOptions.length > 0 ? (
            <label className="flex min-w-0 max-w-full flex-[0_1_250px] items-center gap-2 text-xs text-neutral-600">
              <span className="sr-only sm:not-sr-only">Sucursal</span>
              <select
                value={selectedBranchId}
                onChange={(event) => setSelectedBranchId(event.target.value)}
                className="min-w-0 flex-1 rounded-md border border-control bg-white px-2 py-2 text-xs text-ink outline-none focus:border-neutral-700"
              >
                {branchOptions.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div
            className="link-filters flex min-w-0 flex-1 gap-1 overflow-x-auto"
            aria-live="polite"
          >
            {[
              ["all", "Todos", totalLinks],
              ["ready", "Listos para pagar", summary.ready],
              ["expired", "Vencidos", summary.expired],
              ["cancelled", "Cancelados", summary.cancelled],
            ].map(([filter, label, count]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={activeFilter === filter}
                onClick={() => changeFilter(filter)}
                className={`shrink-0 rounded-md px-3 py-2 text-xs transition ${activeFilter === filter ? "bg-ink text-white" : "text-neutral-600 hover:bg-subtle hover:text-ink"}`}
              >
                {label} <strong className="ml-1 text-base">{count}</strong>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {showHistoryButton ? (
              <button
                type="button"
                onClick={openHistory}
                className="rounded-md border border-control px-3 py-2 text-xs text-ink hover:bg-subtle"
              >
                Historial
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => loadLinks()}
              disabled={isLoading}
              className="grid size-9 place-items-center rounded-md border border-line text-neutral-600 hover:text-ink disabled:opacity-50"
              aria-label="Actualizar enlaces"
            >
              <RefreshCw
                className={`size-4 ${isLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {error ? (
          <p className="m-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="m-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {message}
          </p>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto">
          {!isLoading && !error && links.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted">
              Todavia no hay enlaces.
            </p>
          ) : null}
          {links.length ? (
            <table className="pos-responsive-table w-full sm:min-w-[760px] text-left text-sm">
              <caption className="sr-only">Enlaces de pago recientes</caption>
              <thead className="sticky top-0 z-10 bg-white text-[11px] tracking-wide text-muted uppercase">
                <tr>
                  {["Acciones", "Creación", "Monto", "Estado", "Detalle"].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="px-4 py-2 font-medium"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {links.map((link) => {
                  const displayStatus = paymentLinkDisplayStatus(link);
                  const canCancel = !["paid", "cancelled", "expired"].includes(
                    link.status,
                  );
                  return (
                    <tr
                      key={link.id}
                      className="border-t border-line align-middle hover:bg-subtle"
                    >
                      <td data-label="Acciones" className="px-4 py-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => copyLink(link)}
                            className="grid size-7 place-items-center rounded text-neutral-600 hover:bg-subtle hover:text-ink"
                            aria-label="Copiar enlace"
                          >
                            {copiedId === link.id ? (
                              <Check className="size-3.5" />
                            ) : (
                              <Clipboard className="size-3.5" />
                            )}
                          </button>
                          <a
                            href={link.sharePath}
                            target="_blank"
                            rel="noreferrer"
                            className="grid size-7 place-items-center rounded text-neutral-600 hover:bg-subtle hover:text-ink"
                            aria-label="Abrir enlace"
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                          {canCancel ? (
                            <button
                              type="button"
                              onClick={() => cancelLink(link)}
                              disabled={cancellingId === link.id}
                              className="grid size-7 place-items-center rounded text-muted hover:bg-red-100 hover:text-red-700 disabled:opacity-50"
                              aria-label="Cancelar enlace"
                            >
                              {cancellingId === link.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="size-3.5" />
                              )}
                            </button>
                          ) : null}
                          {link.status === "paid" && link.saleId ? (
                            <button
                              type="button"
                              onClick={() => printLinkReceipt(link)}
                              disabled={printingId === link.id}
                              className="grid size-7 place-items-center rounded text-neutral-700 hover:bg-neutral-200 disabled:opacity-50"
                              aria-label={`Imprimir recibo ${link.saleNumber}`}
                              title={
                                link.receiptPrintStatus === "failed"
                                  ? "Reintentar impresión"
                                  : "Imprimir recibo"
                              }
                            >
                              {printingId === link.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Printer className="size-3.5" />
                              )}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td data-label="Creación" className="px-4 py-2 text-xs whitespace-nowrap text-muted">
                        <div className="flex items-center gap-1">
                          <CalendarClock className="size-3" />
                          {new Intl.DateTimeFormat("es-BO", {
                            timeZone,
                          }).format(new Date(link.createdAt))}
                        </div>
                        <div className="pl-4 text-[10px] text-muted">
                          {new Intl.DateTimeFormat("es-BO", {
                            timeZone,
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(link.createdAt))}
                        </div>
                      </td>
                      <td data-label="Monto" className="px-4 py-2 font-semibold whitespace-nowrap">
                        {money(link.total)}
                      </td>
                      <td data-label="Estado" className="px-4 py-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${displayStatus === "paid" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : displayStatus === "expired" ? "border-red-200 bg-red-50 text-red-700" : displayStatus === "cancelled" ? "border-control bg-white text-neutral-600" : "border-amber-200 bg-amber-50 text-amber-700"}`}
                        >
                          {statusLabel[displayStatus] || displayStatus}
                        </span>
                        {link.status === "paid" ? (
                          <p
                            className={`mt-1 text-[10px] ${
                              link.receiptPrintStatus === "failed"
                                ? "text-red-700"
                                : link.receiptPrintStatus === "printed"
                                  ? "text-emerald-700"
                                  : "text-muted"
                            }`}
                          >
                            Recibo:{" "}
                            {link.receiptPrintStatus === "printed"
                              ? "impreso"
                              : link.receiptPrintStatus === "failed"
                                ? "error, reintentar"
                                : link.receiptPrintStatus === "processing"
                                  ? "imprimiendo"
                                  : "pendiente"}
                          </p>
                        ) : null}
                      </td>
                      <td data-label="Detalle" className="max-w-[300px] px-4 py-2 text-xs text-neutral-700">
                        <p className="truncate">
                          {link.items
                            .map((item) => `${item.quantity}× ${item.name}`)
                            .join(" · ")}
                        </p>
                        {link.notes ? (
                          <p className="truncate text-muted">
                            {link.notes}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-muted">
          <span>
            {links.length
              ? `${(mainPage - 1) * 50 + 1}–${(mainPage - 1) * 50 + links.length} de ${totalLinks}`
              : "0 enlaces"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={previousMainPage}
              disabled={mainPage === 1 || isLoading}
              className="rounded border border-line px-2 py-1 disabled:opacity-30"
            >
              Anterior
            </button>
            <span>Página {mainPage}</span>
            <button
              type="button"
              onClick={nextMainPage}
              disabled={!mainNextCursor || isLoading}
              className="rounded border border-line px-2 py-1 disabled:opacity-30"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
      {isHistoryOpen ? (
        <PaymentLinksHistory
          links={history.links}
          branchName={branchName}
          total={history.total}
          page={history.page}
          hasNext={Boolean(history.nextCursor)}
          isLoading={historyLoading}
          error={error}
          onRefresh={() =>
            loadHistoryPage(
              history.page,
              history.page === 1 ? "" : history.cursors[history.page] || "",
            )
          }
          onNext={nextHistoryPage}
          onPrevious={previousHistoryPage}
          onClose={() => setIsHistoryOpen(false)}
          onPrint={printLinkReceipt}
          printingId={printingId}
          timeZone={timeZone}
        />
      ) : null}
    </div>
  );
}
