"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  Download,
  EllipsisVertical,
  Share,
  SquarePlus,
  Smartphone,
} from "lucide-react";
import { useInstallation } from "../install-provider";

const guides = {
  android: {
    label: "Android",
    browser: "Chrome",
    steps: [
      [
        EllipsisVertical,
        "Abre el menú de Chrome",
        "En esta página, toca los tres puntos de la esquina superior derecha.",
      ],
      [
        SquarePlus,
        "Añade POS a la pantalla de inicio",
        "Elige «Añadir a pantalla de inicio» y después «Instalar». En algunas versiones verás «Instalar aplicación» directamente.",
      ],
      [
        Smartphone,
        "Abre POS",
        "Confirma la instalación y toca el icono de POS en tu teléfono.",
      ],
    ],
  },
  ios: {
    label: "iPhone",
    browser: "Safari",
    steps: [
      [
        Share,
        "Abre el punto de venta en Safari",
        "Usa el botón de esta guía para ir al punto de venta. Allí toca Compartir, el cuadrado con una flecha hacia arriba.",
      ],
      [
        SquarePlus,
        "Agrega POS a la pantalla de inicio",
        "Desliza hacia arriba y toca «Agregar a pantalla de inicio». Si no aparece, busca la opción en «Editar acciones».",
      ],
      [
        Smartphone,
        "Confirma y abre POS",
        "Si aparece «Abrir como app web», actívalo. Comprueba el logo, toca «Agregar» y abre POS desde el nuevo icono.",
      ],
    ],
  },
};

export default function InstallGuide() {
  const { platform, standalone, install } = useInstallation();
  const [choice, setChoice] = useState(null);
  const [message, setMessage] = useState("");
  const [qr, setQr] = useState("");
  const selected = choice || (platform === "ios" ? "ios" : "android");
  const guide = guides[selected];
  useEffect(() => {
    if (platform !== "desktop" || location.protocol !== "https:") return;
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(location.origin + "/instalar", {
          width: 360,
          margin: 3,
        }),
      )
      .then(setQr)
      .catch(() => setQr(""));
  }, [platform]);
  async function requestInstall() {
    try {
      const outcome = await install();
      setMessage(
        outcome === "accepted"
          ? "Instalación aceptada. Busca el icono de POS en tu teléfono."
          : "Cancelaste la instalación. Puedes volver a intentarlo desde el menú de Chrome.",
      );
    } catch {
      setMessage("Usa el menú de Chrome y sigue los pasos de abajo.");
    }
  }
  return (
    <section className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6 flex items-center gap-4">
        <img
          src="/api/public/app-icon/192.png"
          alt=""
          width="60"
          height="60"
          className="rounded-card size-14"
        />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Instalar app
          </h1>
          <p className="text-muted mt-1 text-sm">
            Abre POS desde la pantalla de inicio de tu teléfono.
          </p>
        </div>
      </header>
      <div
        className={qr ? "grid items-start gap-5 md:grid-cols-[1fr_15rem]" : ""}
      >
        <div className="border-line rounded-card border bg-white p-4 sm:p-6">
          <div
            className="bg-subtle flex rounded-lg p-1"
            role="group"
            aria-label="Sistema operativo"
          >
            {Object.entries(guides).map(([id, item]) => (
              <button
                key={id}
                type="button"
                aria-pressed={selected === id}
                onClick={() => setChoice(id)}
                className={`min-h-11 flex-1 rounded-md text-sm font-semibold ${selected === id ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {(selected === "ios" || standalone) && (
            <div className="mt-5 space-y-3">
              {standalone && platform === "ios" && (
                <p className="text-sm">
                  Si ves las barras del navegador, abre el punto de venta en
                  Safari y agrégalo de nuevo desde allí.
                </p>
              )}
              <a
                href="/"
                className="bg-ink flex min-h-12 items-center justify-center rounded-lg text-sm font-semibold text-white"
              >
                Ir al punto de venta
              </a>
            </div>
          )}
          {selected === "android" &&
            platform === "android" &&
            !standalone &&
            install && (
              <button
                type="button"
                className="bg-ink mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-white"
                onClick={requestInstall}
              >
                <Download size={18} />
                Instalar POS en Android
              </button>
            )}
          {message && selected === "android" && !standalone && (
            <p role="status" className="mt-4 text-sm">
              {message}
            </p>
          )}
          <h2 className="mt-6 text-base font-semibold">
            Instalación desde {guide.browser}
          </h2>
          <ol className="divide-line divide-y">
            {guide.steps.map(([Icon, title, body], index) => (
              <li key={title} className="flex gap-3 py-5">
                <span className="bg-subtle grid size-9 shrink-0 place-items-center rounded-lg">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">
                    {index + 1}. {title}
                  </h3>
                  <p className="text-muted mt-1 text-sm leading-6">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="bg-subtle rounded-lg p-4 text-sm leading-6">
            <h3 className="flex items-center gap-2 font-semibold">
              <Bell size={16} />
              Avisos en el teléfono
            </h3>
            <p className="text-muted mt-1">
              En la app, abre Menú → Notificaciones y toca «Activar avisos en
              este dispositivo». Acepta el permiso.
              {selected === "ios" && " Necesitas iOS 16.4 o posterior."}
            </p>
          </div>
        </div>
        {qr && (
          <aside className="border-line rounded-card border bg-white p-5 text-center">
            <h2 className="text-sm font-semibold">Abrir en el teléfono</h2>
            <img
              className="mx-auto my-3 size-44 rounded-md"
              src={qr}
              alt="Código QR para abrir la guía de instalación de POS"
            />
            <p className="text-muted text-sm leading-5">
              Escanea el código con la cámara. Si te pide iniciar sesión, entra
              como súper admin y abre Menú → Instalar app.
            </p>
          </aside>
        )}
      </div>
      <p className="text-muted mt-4 text-xs">
        POS necesita conexión a internet para registrar operaciones.
      </p>
    </section>
  );
}
