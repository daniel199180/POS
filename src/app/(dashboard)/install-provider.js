"use client";

import { createContext, useContext, useEffect, useState } from "react";

const Installation = createContext(null);

export function useInstallation() {
  return useContext(Installation);
}

// Chrome may offer installation before the user navigates to /instalar.
export default function InstallProvider({ allowed, children }) {
  const [prompt, setPrompt] = useState(null);
  const [standalone, setStandalone] = useState(false);
  const [platform, setPlatform] = useState(null);
  useEffect(() => {
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setPlatform(
      ios
        ? "ios"
        : /Android/i.test(navigator.userAgent)
          ? "android"
          : "desktop",
    );
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        !!navigator.standalone,
    );
    function capture(event) {
      event.preventDefault();
      if (allowed) setPrompt(event);
    }
    function installed() {
      setPrompt(null);
      setStandalone(true);
    }
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
    };
  }, [allowed]);

  async function install() {
    setPrompt(null);
    await prompt.prompt();
    return (await prompt.userChoice).outcome;
  }
  return (
    <Installation.Provider
      value={{
        ios: platform === "ios",
        platform,
        standalone,
        install: allowed && prompt ? install : null,
      }}
    >
      {allowed && (
        <>
          <link
            rel="manifest"
            href="/api/pos/manifest"
            crossOrigin="use-credentials"
          />
          <link rel="apple-touch-icon" href="/pos-180.png" />
        </>
      )}
      {children}
    </Installation.Provider>
  );
}
