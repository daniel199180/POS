import "./app.css";
import { initialThemeScript } from "./theme";

export const metadata = {
  title: "POS V1",
  description: "Punto de venta con autenticacion Appwrite",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initialThemeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,100..900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className={"bg-canvas font-sans text-ink antialiased"}
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
