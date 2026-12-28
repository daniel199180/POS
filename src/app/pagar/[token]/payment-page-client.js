"use client";

import { displaySku } from "@/lib/pos/custom-charges";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Loader2,
  MapPin,
  QrCode,
  UserRound,
  TriangleAlert,
} from "lucide-react";
import PaymentQr from "./payment-qr";
import styles from "./payment.module.css";

function money(value) {
  return new Intl.NumberFormat("es-BO", {
    style: "currency",
    currency: "BOB",
  }).format(value || 0);
}

function terminalMessage(link) {
  if (link?.status === "cancelled") return "Este enlace fue cancelado.";
  if (link?.status === "expired") return "Este enlace de pago venció.";
  if (link?.status === "failed") return "No se pudo procesar este enlace.";
  return "";
}

export default function PaymentPageClient({ token, companyName }) {
  const [link, setLink] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const successAudioRef = useRef(null);
  const announcedPaymentRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const request = useCallback(
    async (method = "GET", action = "") => {
      const response = await fetch(
        `/api/public/payment-links/${encodeURIComponent(token)}`,
        {
          method,
          cache: "no-store",
          headers:
            method === "POST" ? { "content-type": "application/json" } : {},
          body: method === "POST" ? JSON.stringify({ action }) : undefined,
        },
      );
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo abrir el enlace.");
      }

      setLink(payload.link);
      setError("");
      return payload.link;
    },
    [token],
  );

  useEffect(() => {
    let active = true;
    request()
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  useEffect(() => {
    if (
      !link ||
      !["qr_pending", "processing", "payment_received"].includes(link.status)
    ) {
      return undefined;
    }

    const interval = window.setInterval(async () => {
      if (isChecking) return;
      setIsChecking(true);
      try {
        await request("POST", "status");
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setIsChecking(false);
      }
    }, 3500);

    return () => window.clearInterval(interval);
  }, [isChecking, link, request]);

  useEffect(() => {
    if (link?.status !== "paid" || announcedPaymentRef.current) return;
    announcedPaymentRef.current = true;
    const audio = successAudioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    audio.play()?.catch?.(() => {});
  }, [link?.status]);

  async function unlockSuccessSound() {
    const audio = successAudioRef.current;
    if (!audio) return;
    audio.muted = true;
    try {
      await audio.play();
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // The visual confirmation remains available when media is blocked.
    } finally {
      audio.muted = false;
    }
  }

  async function generateQr() {
    await unlockSuccessSound();
    setIsGenerating(true);
    setError("");
    try {
      await request("POST", "generate");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsGenerating(false);
    }
  }

  if (isLoading) {
    return (
      <main className="grid min-h-[100dvh] place-items-center px-5">
        <Loader2 className="size-9 animate-spin text-neutral-700" />
      </main>
    );
  }

  if (!link) {
    return (
      <main className="grid min-h-[100dvh] place-items-center px-5">
        <div className="max-w-md rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <TriangleAlert className="mx-auto size-10 text-red-700" />
          <h1 className="mt-4 text-xl font-semibold">Enlace no disponible</h1>
          <p className="mt-2 text-sm text-red-800">{error}</p>
        </div>
      </main>
    );
  }

  return (
    <PaymentView
      link={link}
      token={token}
      companyName={companyName}
      now={now}
      error={error}
      logoFailed={logoFailed}
      onLogoError={() => setLogoFailed(true)}
      isGenerating={isGenerating}
      generateQr={generateQr}
      audioRef={successAudioRef}
    />
  );
}

export function PaymentView({
  link,
  token,
  companyName,
  now,
  error,
  logoFailed,
  onLogoError,
  isGenerating,
  generateQr,
  audioRef,
}) {
  const isPaid = link.status === "paid";
  const paymentReceived = link.status === "payment_received";
  const expiredLocally = Date.parse(link.expiresAt) <= now;
  const unavailable =
    terminalMessage(link) ||
    (expiredLocally
      ? "La vigencia del enlace finalizó. Estamos verificando su estado."
      : "");
  const cashier = link.createdByName?.trim();
  const showCashier = cashier && !cashier.includes("@") && cashier !== "Cajero";

  return (
    <main className={styles.page}>
      <audio
        ref={audioRef}
        src="/sounds/payment-success.mp3"
        preload="auto"
        playsInline
      />
      <div className={styles.sheet}>
        <div className={styles.summary}>
          <header className="border-line flex items-center gap-3 border-b px-3 py-4 sm:px-6 sm:py-6">
            {!logoFailed && (
              <img
                src={`/api/public/payment-links/${encodeURIComponent(token)}/logo`}
                alt=""
                className="size-12 shrink-0 rounded-xl bg-[#fff] object-contain p-1 sm:size-16"
                onError={onLogoError}
              />
            )}
            <div className="min-w-0">
              <h1 className="text-[17px] leading-tight font-bold tracking-tight text-balance wrap-anywhere sm:text-xl">
                {companyName}
              </h1>
              <p className="text-muted mt-1 text-[10px] font-semibold tracking-[0.14em] uppercase sm:text-xs">
                Cobro por enlace
              </p>
            </div>
          </header>

          <div
            className={styles.details}
            role="region"
            aria-label="Detalle del cobro"
            tabIndex={0}
          >
            <div className="border-line space-y-1.5 border-b px-4 py-3 text-[13px] wrap-anywhere sm:px-6 sm:py-5 sm:text-sm">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <p className="flex items-center gap-1.5">
                  <MapPin
                    size={15}
                    className="text-muted shrink-0"
                    aria-hidden="true"
                  />
                  {link.branchName}
                </p>
                {showCashier && (
                  <p className="flex min-w-0 items-center gap-1.5">
                    <UserRound
                      size={15}
                      className="text-muted shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      <span className="text-muted">Cajero · </span>
                      {cashier}
                    </span>
                  </p>
                )}
              </div>
              {!isPaid && !paymentReceived && (
                <p className="text-muted flex items-center gap-1.5 text-xs">
                  <Clock3 size={15} className="shrink-0" aria-hidden="true" />
                  Válido hasta{" "}
                  {new Date(link.expiresAt).toLocaleString("es-BO")}
                </p>
              )}
              {link.notes && (
                <p className="border-line border-l-2 pl-2 whitespace-pre-line text-neutral-700">
                  {link.notes}
                </p>
              )}
            </div>

            <div className="divide-line divide-y px-4 sm:px-6">
              {link.items.map((item, index) => (
                <article
                  key={`${item.productId}-${index}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3 text-sm sm:py-4 sm:text-base"
                >
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-semibold">{item.name}</p>
                    <p className="text-muted mt-0.5 text-xs">
                      {item.quantity} × {money(item.unitPrice)}
                      {item.sku ? ` · ${displaySku(item.sku)}` : ""}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">
                    {money(item.subtotal)}
                  </p>
                </article>
              ))}
            </div>
          </div>

          <div className="border-line bg-subtle flex items-center justify-between gap-3 border-y px-4 py-2.5 font-semibold sm:px-6 sm:py-4 md:border-b-0">
            <span className="text-base">
              Total
              {link.items.length > 1 && (
                <span className="text-muted ml-2 text-xs font-normal">
                  {link.items.length} conceptos
                </span>
              )}
            </span>
            <span className="text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
              {money(link.total)}
            </span>
          </div>
        </div>

        {isPaid ? (
          <section className={styles.paid} role="status">
            <CheckCircle2
              aria-hidden="true"
              className="size-16 sm:size-20"
              strokeWidth={1.7}
            />
            <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
              Pago confirmado
            </h2>
            <p className="mt-2 text-sm font-medium wrap-anywhere sm:text-base">
              {link.saleNumber
                ? `Venta ${link.saleNumber}`
                : "Gracias por tu pago."}
            </p>
          </section>
        ) : (
          <section className={styles.action} aria-label="Pago por QR">
            {paymentReceived ? (
              <p
                role="status"
                className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800"
              >
                Pago recibido. El comercio está terminando de registrar la
                venta.
              </p>
            ) : unavailable ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                {unavailable}
              </p>
            ) : link.qrImage ? (
              <PaymentQr key={link.qrId} image={link.qrImage} />
            ) : link.status === "processing" || link.status === "qr_pending" ? (
              <div role="status">
                <Loader2 className="mx-auto mb-3 size-6 animate-spin" />
                <p className="font-semibold">Esperando confirmación</p>
                <p className="text-muted mt-1 text-sm">
                  No cierre esta ventana hasta la confirmación del pago.
                </p>
              </div>
            ) : (
              <div className="w-full max-w-sm">
                <p className="text-muted mb-4 text-sm">
                  El QR se genera al confirmar que deseas pagar.
                </p>
                <button
                  type="button"
                  onClick={generateQr}
                  disabled={isGenerating}
                  className="bg-ink inline-flex h-12 w-full items-center justify-center gap-2 rounded-md text-base font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {isGenerating ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : (
                    <QrCode className="size-5" />
                  )}
                  {isGenerating ? "Generando QR…" : "Pagar"}
                </button>
              </div>
            )}
            {error && !unavailable && (
              <p
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {error}
              </p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
