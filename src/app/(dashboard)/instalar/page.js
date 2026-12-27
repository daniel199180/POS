import { redirect } from "next/navigation";
import { getCurrentUserContext } from "@/lib/pos/auth";
import InstallGuide from "./install-guide";

export const metadata = { title: "Instalar app · POS" };

export default async function InstallPage(){
  const {isSuperAdmin}=await getCurrentUserContext();
  if(!isSuperAdmin) redirect("/");
  return <InstallGuide/>;
}
