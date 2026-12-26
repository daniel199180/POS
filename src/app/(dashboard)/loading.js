import { Loader2 } from "lucide-react";

export default function DashboardLoading() {
  return (
    <div className="grid min-h-[65vh] place-items-center p-6" role="status">
      <div className="flex items-center gap-3 rounded-lg border border-line bg-white px-5 py-4 text-sm text-neutral-700 shadow-xl">
        <Loader2 className="size-5 animate-spin text-neutral-700" />
        Cargando información…
      </div>
    </div>
  );
}
