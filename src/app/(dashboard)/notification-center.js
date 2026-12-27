"use client";

import { useEffect, useRef, useState } from "react";
import { useInstallation } from "./install-provider";
import { Bell, X } from "lucide-react";

const endpoint = "/api/pos/notifications";
const button =
  "hover:bg-subtle border-line flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50";

async function saveDevice(subscription, disable = false) {
  const result = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription, disable }),
  });
  if (!result.ok) throw new Error();
}

export default function NotificationCenter({ profile, open, onClose }) {
  const dialog = useRef(null);
  const { ios, standalone } = useInstallation();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(null);
  const [message, setMessage] = useState("");
  const [offline, setOffline] = useState(false);
  const [history, setHistory] = useState([]);
  const [toast, setToast] = useState(null);
  const superAdmin = profile.role === "super_admin";
  const storageKey = "pos-push-" + profile.userId;

  useEffect(() => {
    if (open) dialog.current.showModal();
    else dialog.current.close();
  }, [open]);

  useEffect(() => {
    let active = true;
    const supported =
      window.isSecureContext &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(supported);
    if (supported || (superAdmin && "serviceWorker" in navigator)) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then(async () => {
          if (
            !supported ||
            Notification.permission !== "granted" ||
            localStorage.getItem(storageKey) !== "1"
          )
            return;
          const registration = await navigator.serviceWorker.ready;
          const subscription = await registration.pushManager.getSubscription();
          if (active && subscription) {
            await saveDevice(subscription);
            if (active) setEnabled(true);
          }
        })
        .catch(() => {
          setSupported(false);
          setMessage(
            "No se pudo conectar este dispositivo. Vuelve a activar los avisos.",
          );
        });
    }
    return () => {
      active = false;
    };
  }, [storageKey, superAdmin]);

  useEffect(() => {
    let active = true,
      timer,
      start;
    const seen = new Set();
    async function poll() {
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        if (!active || [401, 403].includes(response.status)) return;
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!active) return;
        setKey(data.key);
        setOffline(false);
        if (start === undefined) {
          start = data.now;
          setHistory(data.events.slice(-30).reverse());
          for (const item of data.events) seen.add(item.id);
        }
        const fresh = data.events.filter(
          (item) => item.at >= start && !seen.has(item.id),
        );
        for (const item of fresh) seen.add(item.id);
        if (fresh.length) {
          setHistory((current) =>
            [...fresh.reverse(), ...current].slice(0, 30),
          );
          const payments = fresh.filter(
            (item) => item.title === "Pago realizado",
          );
          const primary = payments[0] || fresh[0];
          setToast({
            ...primary,
            extra: fresh.length - 1,
          });
        }
        const ids = new Set(data.events.map((item) => item.id));
        for (const id of seen) if (!ids.has(id)) seen.delete(id);
      } catch {
        if (active) setOffline(true);
      }
      if (active) timer = setTimeout(poll, 10000);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (!enabled && (await Notification.requestPermission()) !== "granted") {
        setMessage(
          "Permite las notificaciones en los ajustes del navegador o del teléfono.",
        );
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (enabled) {
        if (subscription) {
          await saveDevice(subscription, true);
          await subscription.unsubscribe();
        }
        localStorage.removeItem(storageKey);
      } else {
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await saveDevice(subscription);
        localStorage.setItem(storageKey, "1");
      }
      setEnabled(!enabled);
    } catch {
      setMessage(
        "No se pudo actualizar el permiso. Verifica la conexión y los ajustes del dispositivo.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {toast && !open && !enabled && (
        <div
          role="status"
          className="border-line text-ink fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-sm items-start gap-3 rounded-xl border bg-white p-4 text-sm shadow-lg"
        >
          <Bell size={18} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            <strong>{toast.title}</strong>
            <p>{toast.body}</p>
            {toast.extra > 0 && (
              <p className="text-muted mt-1 text-xs">
                +{toast.extra} en Notificaciones
              </p>
            )}
          </div>
          <button aria-label="Descartar aviso" onClick={() => setToast(null)}>
            <X size={18} />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        onClose={onClose}
        aria-labelledby="notice-title"
        className="text-ink m-auto max-h-[88dvh] w-[min(26rem,92vw)] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/45"
      >
        <div className="flex items-center justify-between">
          <h2 id="notice-title" className="text-lg font-bold">
            Notificaciones
          </h2>
          <button
            className="sie-icon-button"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
        <p className="text-muted my-3 text-sm">
          Recibirás avisos de pagos confirmados
          {profile.role !== "cashier" &&
            " y de cambios de inventario de otros usuarios"}
          .
        </p>
        {ios && !standalone ? (
          <p className="text-sm">
            En iPhone, los avisos en segundo plano requieren abrir POS desde la
            pantalla de inicio con iOS 16.4 o posterior.
          </p>
        ) : !supported ? (
          <p className="text-sm">
            Este navegador solo admite avisos dentro de POS.
          </p>
        ) : key === "" ? (
          <p className="text-sm">
            Los avisos en segundo plano aún no están configurados en el
            servidor.
          </p>
        ) : (
          <button className={button} disabled={busy || !key} onClick={toggle}>
            <Bell size={16} />
            {busy
              ? "Actualizando…"
              : enabled
                ? "Desactivar avisos en este dispositivo"
                : "Activar avisos en este dispositivo"}
          </button>
        )}
        {message && (
          <p role="alert" className="mt-2 text-sm">
            {message}
          </p>
        )}
        <h3 className="mt-5 mb-2 text-sm font-semibold">Avisos recientes</h3>
        {offline && (
          <p role="status" className="text-sm">
            Sin conexión con los avisos. Reintentando…
          </p>
        )}
        {!history.length && !offline && (
          <p className="text-muted text-sm">No hay avisos recientes.</p>
        )}
        {history.map((item) => (
          <div key={item.id} className="border-line border-t py-3 text-sm">
            <div className="flex justify-between gap-2">
              <strong>{item.title}</strong>
              <time className="text-muted">
                {new Date(item.at).toLocaleTimeString("es-BO", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
            <p>{item.body}</p>
          </div>
        ))}
      </dialog>
    </>
  );
}
