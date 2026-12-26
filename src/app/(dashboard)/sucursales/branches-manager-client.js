"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Edit3, ExternalLink, Search, Store, Trash2, X } from "lucide-react";
import {
  CATALOG_BRANCH_CODES,
  publicCatalogPath,
} from "@/lib/pos/public-catalog-core";

const emptyForm = {
  id: "",
  name: "",
  code: "",
  address: "",
  city: "",
  phone: "",
  whatsappNumber: "",
  isActive: true,
};

function toForm(branch) {
  return {
    ...emptyForm,
    ...branch,
  };
}

export default function BranchesManagerClient({ initialBranches, canManage }) {
  const [branches, setBranches] = useState(initialBranches);
  const [searchTerm, setSearchTerm] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.isActive),
    [branches],
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      refreshBranches(searchTerm);
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [searchTerm]);

  async function refreshBranches(search = "") {
    const params = new URLSearchParams({ search });
    const response = await fetch(`/api/pos/manage/branches?${params}`, {
      credentials: "same-origin",
    });
    const payload = await response.json();

    if (!response.ok) {
      setError(payload.message || "No se pudieron cargar sucursales.");
      return;
    }

    setBranches(payload.branches);
  }

  function resetForm() {
    setForm(emptyForm);
    setMessage("");
    setError("");
  }

  function editBranch(branch) {
    setForm(toForm(branch));
    setMessage("");
    setError("");
  }

  function updateField(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveBranch(event) {
    event.preventDefault();

    if (!canManage) {
      return;
    }

    setIsSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(
        form.id
          ? `/api/pos/manage/branches/${form.id}`
          : "/api/pos/manage/branches",
        {
          method: form.id ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo guardar la sucursal.");
      }

      await refreshBranches(searchTerm);
      resetForm();
      setMessage("Sucursal guardada.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteBranch(branchId) {
    if (!canManage) {
      return;
    }

    setIsSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`/api/pos/manage/branches/${branchId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.message || "No se pudo desactivar.");
      }

      await refreshBranches(searchTerm);
      if (form.id === branchId) {
        resetForm();
      }
      setMessage("Sucursal desactivada.");
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="sie-page sie-columns grid gap-5">
      <header className="sie-top">
        <div>
          <h1>Sucursales</h1>
          <p className="mt-1 text-sm text-muted">
            {activeBranches.length} sucursales activas
          </p>
        </div>

        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Nombre, código o ciudad"
            className="h-11 w-full rounded-md border border-control bg-white px-10 pr-11 text-sm text-ink transition outline-none placeholder:text-muted focus:border-ink"
          />
          {searchTerm ? (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-neutral-600 transition hover:bg-subtle hover:text-ink"
              aria-label="Limpiar búsqueda"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
      </header>
      <div className="space-y-4">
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

        <div className="overflow-hidden rounded-card border border-line bg-white">
          <div className="overflow-x-auto">
            <div className="responsive-records min-w-[606px]">
              <div className="record-heading grid grid-cols-[minmax(150px,1fr)_80px_104px_92px_134px] border-b border-line bg-canvas px-4 py-3 text-xs font-medium text-muted uppercase">
                <span>Sucursal</span>
                <span>Código</span>
                <span>Ciudad</span>
                <span>Estado</span>
                <span className="text-right">Acciones</span>
              </div>

              <div className="max-h-[calc(100vh-260px)] overflow-y-auto">
                {branches.map((branch) => (
                  <div
                    key={branch.id}
                    className="record-row grid grid-cols-[minmax(150px,1fr)_80px_104px_92px_134px] items-center border-b border-line px-4 py-3 text-sm last:border-b-0 hover:bg-subtle"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {branch.name}
                      </p>
                      <p className="mt-1 truncate text-xs text-muted">
                        {branch.address || "Sin direccion"}
                      </p>
                    </div>
                    <span data-label="Código" className="font-medium text-neutral-700">
                      {branch.code}
                    </span>
                    <span data-label="Ciudad" className="text-neutral-700">{branch.city}</span>
                    <span
                      className={`w-fit rounded-md border px-2 py-1 text-xs font-medium ${
                        branch.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-control bg-canvas text-neutral-600"
                      }`}
                    >
                      {branch.isActive ? "Activa" : "Inactiva"}
                    </span>
                    <div className="record-actions flex justify-end gap-2">
                      {branch.isActive &&
                      CATALOG_BRANCH_CODES.has(
                        String(branch.code).toUpperCase(),
                      ) ? (
                        <Link
                          href={publicCatalogPath(branch.code)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="grid size-9 place-items-center rounded-md border border-control text-neutral-700 transition hover:border-emerald-300 hover:text-emerald-800"
                          title="Abrir catálogo público"
                          aria-label={`Abrir catálogo público de ${branch.name}`}
                        >
                          <ExternalLink className="size-4" />
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => editBranch(branch)}
                        className="grid size-9 place-items-center rounded-md border border-control text-neutral-700 transition hover:border-ink hover:text-ink"
                        title={canManage ? "Editar" : "Ver"}
                      >
                        <Edit3 className="size-4" />
                      </button>
                      {canManage && branch.isActive ? (
                        <button
                          type="button"
                          onClick={() => deleteBranch(branch.id)}
                          className="grid size-9 place-items-center rounded-md border border-control text-neutral-700 transition hover:border-red-300 hover:text-red-800"
                          title="Desactivar"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}

                {branches.length === 0 ? (
                  <div className="px-4 py-12 text-center text-sm text-muted">
                    No hay sucursales para mostrar.
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={saveBranch}
        className="h-fit rounded-card border border-line bg-white p-5"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="text-xs font-medium text-muted uppercase">
              {form.id ? "Edición" : "Nueva"}
            </p>
            <h2 className="mt-1 text-base font-semibold">Sucursal</h2>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-control px-3 text-sm text-neutral-700 transition hover:border-ink hover:text-ink"
            >
              <Store className="size-4" />
              Nueva
            </button>
          ) : null}
        </div>

        {!canManage ? (
          <p className="mt-4 rounded-md border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            Tu usuario solo puede consultar sucursales asignadas.
          </p>
        ) : null}

        <div className="mt-4 grid gap-3">
          <label className="text-xs font-medium text-neutral-600">
            Nombre
            <input
              value={form.name}
              onChange={(event) => updateField("name", event.target.value)}
              disabled={!canManage}
              className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-neutral-600">
              Código
              <input
                value={form.code}
                onChange={(event) => updateField("code", event.target.value)}
                disabled={!canManage}
                className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
              />
            </label>
            <label className="text-xs font-medium text-neutral-600">
              Ciudad
              <input
                value={form.city}
                onChange={(event) => updateField("city", event.target.value)}
                disabled={!canManage}
                className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
              />
            </label>
          </div>

          <label className="text-xs font-medium text-neutral-600">
            Dirección
            <input
              value={form.address}
              onChange={(event) => updateField("address", event.target.value)}
              disabled={!canManage}
              className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
            />
          </label>

          <label className="text-xs font-medium text-neutral-600">
            Teléfono
            <input
              value={form.phone}
              onChange={(event) => updateField("phone", event.target.value)}
              disabled={!canManage}
              className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
            />
          </label>

          <label className="text-xs font-medium text-neutral-600">
            WhatsApp de la sucursal para catálogo y recibos (con código de país)
            <input
              value={form.whatsappNumber}
              onChange={(event) =>
                updateField("whatsappNumber", event.target.value)
              }
              disabled={!canManage}
              type="tel"
              inputMode="tel"
              placeholder="5917XXXXXXX"
              className="mt-1 h-11 w-full rounded-md border border-control bg-white px-3 text-sm text-ink transition outline-none focus:border-ink disabled:opacity-60"
            />
          </label>

          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input
              checked={form.isActive}
              onChange={(event) =>
                updateField("isActive", event.target.checked)
              }
              disabled={!canManage}
              type="checkbox"
              className="size-4 accent-ink"
            />
            Sucursal activa
          </label>
        </div>

        {canManage ? (
          <button
            type="submit"
            disabled={isSaving}
            className="mt-5 h-12 w-full rounded-md bg-ink text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-600"
          >
            {isSaving ? "Guardando..." : "Guardar sucursal"}
          </button>
        ) : null}
      </form>
    </section>
  );
}
