"use client";

import { useSyncExternalStore } from "react";

const query = "(display-mode: standalone)";

function subscribe(sync) {
  const mode = window.matchMedia(query);
  mode.addEventListener("change", sync);
  window.addEventListener("pageshow", sync);
  return () => {
    mode.removeEventListener("change", sync);
    window.removeEventListener("pageshow", sync);
  };
}

function isStandalone() {
  return navigator.standalone === true || window.matchMedia(query).matches;
}

export function useStandalone() {
  return useSyncExternalStore(subscribe, isStandalone, () => false);
}

// Only advertise installation to super admins. Already installed windows keep
// their display metadata even when the POS session expires or changes users.
export default function AppMetadata({ allowed = false, revision }) {
  const standalone = useStandalone();
  if (!allowed && !standalone) return null;
  return (
    <>
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="POS" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      <link rel="manifest" href="/pos.webmanifest" />
      <link
        rel="apple-touch-icon"
        sizes="180x180"
        href={
          "/api/public/app-icon/180.png?v=" +
          encodeURIComponent(revision || "1")
        }
      />
    </>
  );
}
