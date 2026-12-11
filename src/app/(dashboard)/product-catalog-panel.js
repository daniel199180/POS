"use client";

import { useEffect, useRef } from "react";
import { ShoppingCart, X } from "lucide-react";

export default function ProductCatalogPanel({
  children,
  isOpen,
  onClose,
  onCheckout,
  itemCount,
  formattedTotal,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    const desktop = window.matchMedia("(min-width: 768px)");
    if (desktop.matches) {
      onClose();
      return;
    }

    // Native modal behavior traps focus and makes the rest of the POS inert.
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleResize = (event) => {
      if (event.matches) onClose();
    };
    desktop.addEventListener("change", handleResize);

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener("change", handleResize);
    };
  }, [isOpen, onClose]);

  return (
    <>
      <div className="hidden min-h-0 min-w-0 flex-1 flex-col md:flex">
        {isOpen ? null : children}
      </div>
      <dialog
        ref={dialogRef}
        aria-labelledby="product-catalog-title"
        className="fixed inset-0 m-0 h-[100dvh] max-h-none w-full max-w-none border-0 bg-transparent p-0 text-neutral-100 backdrop:bg-black/65"
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        onClose={onClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {isOpen ? (
          <div className="ml-auto flex h-full w-full max-w-md flex-col border-l border-neutral-800 bg-neutral-950 pt-[env(safe-area-inset-top)] shadow-2xl">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
              <h2 id="product-catalog-title" className="font-semibold">
                Agregar productos
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar productos"
                className="grid size-11 place-items-center rounded-md text-neutral-300 hover:bg-neutral-800"
              >
                <X className="size-5" />
              </button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            <footer className="shrink-0 border-t border-neutral-800 px-3 pt-3 pb-[calc(.75rem+env(safe-area-inset-bottom))]">
              <p
                aria-live="polite"
                className="mb-2 text-center text-xs text-neutral-400"
              >
                {itemCount}{" "}
                {itemCount === 1
                  ? "producto en el carrito"
                  : "productos en el carrito"}
              </p>
              <button
                type="button"
                onClick={onCheckout}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-emerald-400 px-4 text-sm font-semibold text-emerald-950"
              >
                <span className="flex items-center gap-2">
                  <ShoppingCart className="size-5" />
                  Ver carrito
                </span>
                <span>{formattedTotal}</span>
              </button>
            </footer>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
