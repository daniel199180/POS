import AppMetadata from "../app-metadata";

export default function AuthLayout({ children }) {
  return (
    <>
      <AppMetadata />
      {children}
    </>
  );
}
