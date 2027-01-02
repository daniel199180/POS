"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock3,
  Copy,
  Image,
  ImageUp,
  KeyRound,
  Loader2,
  Power,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import InstituteConnectionCard from "./institute-connection-card";
import ReceiptPrinterSettings from "./receipt-printer-settings";

function formatFileSize(bytes = 0) {
  if (!bytes) {
    return "-";
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SettingsClient({
  initialSettings,
  initialInstituteSettings,
  initialTimeZone,
  initialMcpSettings,
  canManage,
  canManageMcp,
  branches,
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [companyName, setCompanyName] = useState(
    initialSettings.companyName || "",
  );
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [timeZone, setTimeZone] = useState(
    initialTimeZone?.timeZone || "America/La_Paz",
  );
  const [isSavingTimeZone, setIsSavingTimeZone] = useState(false);
  const [mcpSettings, setMcpSettings] = useState(initialMcpSettings);
  const [mcpToken, setMcpToken] = useState("");
  const [mcpOrigin, setMcpOrigin] = useState("");
  const [isMcpBusy, setIsMcpBusy] = useState(false);
  const logo = settings.logo;
  const displayLogoUrl = previewUrl || logo?.url || "";
  const allowedTypes = useMemo(
    () =>
      settings.allowedLogoTypes?.join(",") || "image/png,image/jpeg,image/webp",
    [settings.allowedLogoTypes],
  );

  useEffect(
    () => () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );

  useEffect(() => {
    setMcpOrigin(window.location.origin);
  }, []);

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
    setMessage("");
    setError("");

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
    }

    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
    }
  }

  async function saveBrandSettings(event) {
    event.preventDefault();

    if (!canManage) {
      return;
    }

    setIsSaving(true);
    setMessage("");
    setError("");

    try {
      let nextSettings = settings;

      if (selectedFile) {
        const formData = new FormData();
        formData.append("logo", selectedFile);
        const uploadResponse = await fetch("/api/pos/settings/logo", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });
        const uploadPayload = await uploadResponse.json();
        if (!uploadResponse.ok) {
          throw new Error(
            uploadPayload.message || "No se pudo guardar el logo.",
          );
        }
        nextSettings = uploadPayload.settings;
      }

      const response = await fetch("/api/pos/settings/logo", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ companyName }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo guardar la identidad.");
      }

      nextSettings = payload.settings;
      setSettings(nextSettings);
      setCompanyName(nextSettings.companyName || "");
      setSelectedFile(null);
      setMessage("Nombre de empresa y logo guardados.");

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl("");
      }
    } catch (saveError) {
      setError(saveError.message || "No se pudo guardar la identidad.");
    } finally {
      setIsSaving(false);
    }
  }

  async function removeLogo() {
    if (!canManage || !logo) {
      return;
    }

    setIsDeleting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/pos/settings/logo", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo eliminar el logo.");
      }

      setSettings(payload.settings);
      setSelectedFile(null);
      setMessage("Logo eliminado.");

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl("");
      }
    } catch (deleteError) {
      setError(deleteError.message || "No se pudo eliminar el logo.");
    } finally {
      setIsDeleting(false);
    }
  }

  async function saveTimeZone(event) {
    event.preventDefault();

    if (!canManage) {
      return;
    }

    setIsSavingTimeZone(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/pos/settings/timezone", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ timeZone }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload.message || "No se pudo guardar la zona horaria.",
        );
      }

      setTimeZone(payload.settings.timeZone);
      setMessage("Zona horaria guardada.");
    } catch (saveError) {
      setError(saveError.message || "No se pudo guardar la zona horaria.");
    } finally {
      setIsSavingTimeZone(false);
    }
  }

  async function updateMcp({ enabled, rotateToken = false } = {}) {
    if (!canManageMcp) return;

    setIsMcpBusy(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/pos/settings/mcp", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled, rotateToken }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo actualizar el MCP.");
      }

      setMcpSettings(payload.settings);
      if (payload.token) {
        setMcpToken(payload.token);
        setMessage(
          "Token generado. Cópialo ahora; por seguridad no volverá a mostrarse.",
        );
      } else {
        setMessage(enabled ? "MCP activado." : "MCP desactivado.");
      }
    } catch (saveError) {
      setError(saveError.message || "No se pudo actualizar el MCP.");
    } finally {
      setIsMcpBusy(false);
    }
  }

  async function copyText(value, successMessage) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(successMessage);
      setError("");
    } catch {
      setError("No se pudo copiar. Selecciona el contenido manualmente.");
    }
  }

  const mcpEndpoint = `${mcpOrigin || "https://tu-dominio"}/api/mcp`;
  const mcpConfig = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            pos: {
              url: mcpEndpoint,
              headers: { Authorization: "Bearer ${AGENT_REPORT_TOKEN}" },
            },
          },
        },
        null,
        2,
      ),
    [mcpEndpoint],
  );

  return (
    <section className="sie-page space-y-5">
      <header className="sie-top">
        <div>
          <h1>Configuraciones</h1>
          <p className="mt-1 text-sm text-muted">
            Gestiona la identidad visual y las integraciones del punto de venta.
          </p>
        </div>
      </header>

      {!canManage ? (
        <div className="rounded-md border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          Solo un administrador puede editar configuraciones.
        </div>
      ) : null}

      {message ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <div className="rounded-card border border-line bg-white p-4">
          <p className="text-xs font-medium text-muted uppercase">
            Vista previa
          </p>
          <div className="mt-4 grid aspect-square place-items-center rounded-md border border-line bg-canvas p-6">
            {displayLogoUrl ? (
              <img
                src={displayLogoUrl}
                alt="Logo del POS"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="text-center text-muted">
                <Image className="mx-auto size-12" />
                <p className="mt-3 text-sm">Sin logo configurado</p>
              </div>
            )}
          </div>
          {logo ? (
            <div className="mt-4 space-y-1 text-sm text-neutral-600">
              <p className="truncate">Archivo: {logo.name}</p>
              <p>Tamano: {formatFileSize(logo.size)}</p>
            </div>
          ) : null}
        </div>

        <form
          onSubmit={saveBrandSettings}
          className="rounded-card border border-line bg-white p-4"
        >
          <div>
            <p className="text-xs font-medium text-muted uppercase">
              Identidad de la empresa
            </p>
            <h2 className="mt-1 text-lg font-semibold">Nombre y logo</h2>
          </div>

          <label className="mt-5 block text-sm font-medium text-neutral-700">
            Nombre de la empresa
            <input
              type="text"
              value={companyName}
              maxLength={100}
              required
              onChange={(event) => setCompanyName(event.target.value)}
              disabled={!canManage || isSaving || isDeleting}
              className="mt-2 block h-11 w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
              placeholder="Nombre que aparecerá en los recibos"
            />
          </label>

          <label className="mt-4 block text-sm font-medium text-neutral-700">
            Archivo de imagen
            <input
              type="file"
              accept={allowedTypes}
              onChange={handleFileChange}
              disabled={!canManage || isSaving || isDeleting}
              className="mt-2 block w-full rounded-md border border-control bg-white px-3 py-2 text-sm text-neutral-700 file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>

          <div className="mt-4 rounded-md border border-line bg-canvas px-3 py-3 text-sm text-muted">
            Formatos permitidos: PNG, JPG o WEBP. Tamano maximo:{" "}
            {formatFileSize(settings.maxLogoSize)}.
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <button
              type="submit"
              disabled={
                !canManage ||
                !companyName.trim() ||
                (!selectedFile &&
                  companyName.trim() === (settings.companyName || "")) ||
                isSaving ||
                isDeleting
              }
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-600"
            >
              {isSaving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : logo ? (
                <Save className="size-4" />
              ) : (
                <ImageUp className="size-4" />
              )}
              Guardar identidad
            </button>

            <button
              type="button"
              onClick={removeLogo}
              disabled={!canManage || !logo || isSaving || isDeleting}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-line px-4 text-sm font-semibold text-neutral-700 transition hover:border-red-300 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Eliminar logo
            </button>
          </div>
        </form>
      </div>

      <form
        onSubmit={saveTimeZone}
        className="rounded-card border border-line bg-white p-4"
      >
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-subtle text-neutral-700">
            <Clock3 className="size-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted uppercase">
              Reloj del POS
            </p>
            <h2 className="mt-1 text-lg font-semibold">Zona horaria</h2>
            <p className="mt-1 text-sm text-muted">
              Define la zona horaria que usará el reloj visible en el punto de
              venta.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1 text-sm font-medium text-neutral-700">
            Zona horaria
            <select
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
              disabled={!canManage || isSavingTimeZone}
              className="mt-2 block h-11 w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {(initialTimeZone?.options || []).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={!canManage || isSavingTimeZone}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-600"
          >
            {isSavingTimeZone ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            Guardar zona horaria
          </button>
        </div>
      </form>

      <ReceiptPrinterSettings
        canManage={canManage}
        branches={branches}
        companyName={settings.companyName || ""}
      />

      {canManageMcp && mcpSettings ? (
        <section className="rounded-card border border-line bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-md bg-subtle text-neutral-700">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted uppercase">
                  Integración segura
                </p>
                <h2 className="mt-1 text-lg font-semibold">MCP del POS</h2>
                <p className="mt-1 max-w-2xl text-sm text-muted">
                  Los administradores pueden conectar Antigravity, Claude o
                  ChatGPT para consultar reportes y gestionar productos en
                  sus sucursales asignadas. Los
                  superadministradores pueden consultar todas las sucursales
                  y gestionar el MCP.
                </p>
              </div>
            </div>
            <span
              className={
                mcpSettings.active
                  ? "inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800"
                  : "inline-flex items-center gap-2 rounded-md border border-control bg-canvas px-3 py-1.5 text-xs font-medium text-neutral-600"
              }
            >
              <span className="size-2 rounded-full bg-current" />
              {mcpSettings.active ? "Activo" : "Inactivo"}
            </span>
          </div>

          <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_auto]">
            <div className="rounded-md border border-line bg-canvas px-3 py-3">
              <p className="text-xs font-medium text-muted uppercase">
                Endpoint
              </p>
              <p className="mt-1 font-mono text-sm break-all text-ink">
                {mcpEndpoint}
              </p>
              <p className="mt-2 text-sm text-muted">
                Elige OAuth con detección automática (CIMD). Vuelve a conectar
                la aplicación para autorizar cambios de productos. El token
                manual solo permite consultas. Al desactivar el MCP o rotar
                el token tendrás
                que volver a autorizar la conexión.
              </p>
              <p className="mt-2 text-xs text-muted">
                Fuente actual: {mcpSettings.source}. Token:{" "}
                {mcpSettings.tokenPrefix || "sin configurar"}.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
              <button
                type="button"
                onClick={() => updateMcp({ enabled: !mcpSettings.enabled })}
                disabled={
                  isMcpBusy || (!mcpSettings.enabled && !mcpSettings.configured)
                }
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-control px-4 text-sm font-semibold text-ink transition hover:border-neutral-700 hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isMcpBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Power className="size-4" />
                )}
                {mcpSettings.enabled ? "Desactivar" : "Activar"}
              </button>
              <button
                type="button"
                onClick={() => updateMcp({ enabled: true, rotateToken: true })}
                disabled={isMcpBusy}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-600"
              >
                {isMcpBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RefreshCw className="size-4" />
                )}
                Generar/rotar token
              </button>
            </div>
          </div>

          {mcpToken ? (
            <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-800">
                Token nuevo: cópialo ahora
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  readOnly
                  type="text"
                  value={mcpToken}
                  className="h-11 min-w-0 flex-1 rounded-md border border-amber-200 bg-white px-3 font-mono text-xs text-amber-800 outline-none"
                />
                <button
                  type="button"
                  onClick={() => copyText(mcpToken, "Token copiado.")}
                  className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md border border-amber-200 px-3 text-sm font-semibold text-amber-800 transition hover:bg-amber-100"
                >
                  <Copy className="size-4" />
                  Copiar
                </button>
              </div>
              <p className="mt-2 text-xs text-amber-800">
                Después de salir o recargar esta pantalla, el token completo no
                volverá a estar disponible.
              </p>
            </div>
          ) : null}

          <div className="mt-3 rounded-md border border-line bg-canvas p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-neutral-600" />
                <p className="text-sm font-medium text-ink">
                  Configuración para el agente
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(mcpConfig, "Configuración copiada.")}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-control px-3 text-xs font-semibold text-neutral-700 transition hover:border-neutral-700 hover:text-ink"
              >
                <Copy className="size-3.5" />
                Copiar configuración
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-card border border-line bg-white p-3 text-xs break-all whitespace-pre-wrap text-neutral-600">
              {mcpConfig}
            </pre>
            <p className="mt-2 flex items-center gap-2 text-xs text-muted">
              <Check className="size-3.5 text-emerald-700" />
              La configuración usa la variable segura AGENT_REPORT_TOKEN y no
              expone el token en este bloque.
            </p>
          </div>
        </section>
      ) : null}

      <InstituteConnectionCard
        initialSettings={initialInstituteSettings}
        canManage={canManage}
      />
    </section>
  );
}
