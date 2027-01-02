"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

export default function LoginCard({
  companyName,
  logoUrl,
  oauthClient = "",
  reviewBatch = false,
}) {
  const router = useRouter();
  const [logoFailed, setLogoFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "No se pudo iniciar sesión.");
      }

      if (oauthClient || reviewBatch) {
        window.location.reload();
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (error) {
      setError(error.message);
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-6">
      <section className="rounded-card border-line w-full max-w-[400px] border bg-white p-6 sm:p-8">
        <header className="mb-[22px] text-center">
          {logoUrl && !logoFailed && (
            <img
              src={logoUrl}
              alt=""
              width={80}
              height={80}
              loading="eager"
              onError={() => setLogoFailed(true)}
              className="rounded-card mx-auto mb-3 size-20 bg-[#fff] object-contain p-1.5"
            />
          )}
          <h1 className="text-lg leading-tight font-bold tracking-tight text-balance wrap-anywhere">
            {companyName}
          </h1>
          <p className="text-muted mt-1 text-xs font-medium">POS v. 2.0</p>
          <p className="text-muted mt-3 text-[13px]">
            {reviewBatch
              ? "Inicia sesión con la cuenta que solicitó el lote de productos."
              : oauthClient
                ? `Inicia sesión para revisar el acceso de ${oauthClient}.`
                : "Inicia sesión para acceder al punto de venta."}
          </p>
        </header>
        {isMounted ? (
          <form onSubmit={handleSubmit}>
            <div className="space-y-5">
              <label className="block">
                <span className="text-ink text-sm font-medium">
                  Correo electrónico
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                  className="border-control text-ink placeholder:text-muted mt-2 h-11 w-full rounded-md border bg-white px-3 py-2.5 text-sm"
                  placeholder="usuario@empresa.com"
                />
              </label>

              <label className="block">
                <span className="text-ink text-sm font-medium">Contraseña</span>
                <div className="relative mt-2">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                    className="border-control text-ink placeholder:text-muted h-11 w-full rounded-md border bg-white px-3 py-2.5 pr-24 text-sm"
                    placeholder="********"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    aria-pressed={showPassword}
                    className="text-ink hover:bg-subtle absolute inset-y-0 right-1 flex min-w-20 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" size={18} strokeWidth={1.8} />
                    ) : (
                      <Eye aria-hidden="true" size={18} strokeWidth={1.8} />
                    )}
                    {showPassword ? "Ocultar" : "Ver"}
                  </button>
                </div>
              </label>
            </div>

            {error && (
              <p className="mt-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-ink mt-[22px] h-11 w-full rounded-md px-4 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Ingresando..." : "Iniciar sesión"}
            </button>
          </form>
        ) : (
          <div aria-hidden="true" className="animate-pulse">
            <div className="space-y-5">
              <div className="bg-subtle h-[83px] rounded-md" />
              <div className="bg-subtle h-[83px] rounded-md" />
            </div>
            <div className="bg-subtle mt-6 h-10 rounded-md" />
          </div>
        )}
      </section>
    </main>
  );
}
