"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import styles from "./payment.module.css";

function qrSource(value) {
  if (value.startsWith("data:") || value.startsWith("http")) return value;
  if (value.startsWith("<svg")) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  }
  return `data:image/png;base64,${value}`;
}

// Prepare the bank's image before the click so sharing keeps user activation.
// Never put the link, token or customer details in the exported file.
function prepareImage(image, onReady) {
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.max(1, Math.ceil(640 / image.naturalWidth));
    canvas.width = image.naturalWidth * scale;
    canvas.height = image.naturalHeight * scale;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      onReady(blob && new File([blob], "QR-pago.png", { type: "image/png" }));
    }, "image/png");
  } catch {
    // A remote image without CORS can still be saved with a long press.
    onReady(null);
  }
}

function isMobileDevice() {
  return (
    navigator.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    window.matchMedia("(pointer: coarse) and (hover: none)").matches
  );
}

export default function PaymentQr({ image }) {
  const [file, setFile] = useState();
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState("");

  async function saveQr() {
    setHint("");
    if (isMobileDevice()) {
      try {
        if (
          file &&
          navigator.share &&
          navigator.canShare?.({ files: [file] })
        ) {
          await navigator.share({ files: [file] });
          return;
        }
      } catch (error) {
        if (error.name === "AbortError") return;
      }
      setHint(
        "Mantén pulsado el QR y elige Guardar imagen o Añadir a Fotos. Si no aparece, haz una captura de pantalla.",
      );
      return;
    }
    if (!file) {
      setHint("Haz clic derecho sobre el QR y elige Guardar imagen como.");
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(file);
    anchor.download = file.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }

  return (
    <>
      <p className="text-muted hidden text-sm md:block">
        Escanea el QR desde la app de tu banco.
      </p>
      <div className={styles.code}>
        {failed ? (
          <p role="alert" className="text-sm text-red-700">
            No se pudo mostrar el QR. Vuelve a abrir el enlace.
          </p>
        ) : (
          <img
            src={qrSource(image)}
            alt="Código QR para pagar con la app de tu banco"
            className="rounded-md bg-[#fff] object-contain"
            onLoad={(event) => prepareImage(event.currentTarget, setFile)}
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {!failed && (
        <div className="w-full max-w-sm">
          <button
            type="button"
            onClick={saveQr}
            disabled={file === undefined}
            className="bg-ink flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
          >
            <Download size={17} aria-hidden="true" /> Descargar QR
          </button>
          {hint ? (
            <p role="status" className="text-muted mt-1.5 text-xs">
              {hint}
            </p>
          ) : (
            <p className={styles.saveHint}>
              Para guardarlo en Fotos, elige «Guardar imagen».
            </p>
          )}
        </div>
      )}
      <div className={styles.waiting} role="status">
        <p className="flex items-center justify-center gap-2 text-sm font-semibold">
          <span className="size-2 rounded-full bg-amber-500 motion-safe:animate-pulse" />
          Esperando confirmación
        </p>
        <p className="text-muted mt-0.5 text-[13px] leading-snug">
          No cierre esta ventana hasta la confirmación del pago.
        </p>
      </div>
    </>
  );
}
