export const themeKey = "pos.theme";

// Run before first paint, including on the login and public payment pages.
export const initialThemeScript = `
  try {
    if (localStorage.getItem("${themeKey}") === "dark") {
      document.documentElement.dataset.theme = "dark";
    }
  } catch {}
`;
