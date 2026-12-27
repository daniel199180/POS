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
      ios
        ? navigator.standalone === true
        : window.matchMedia("(display-mode: standalone)").matches,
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
      {children}
    </Installation.Provider>
  );
}
