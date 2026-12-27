import { Badge } from "@/components/ui/badge";
import type { Status } from "./api";

const styles: Record<Status, { label: string; className: string }> = {
  PLANNED: { label: "Planned", className: "bg-slate-100 text-slate-700" },
  ONGOING: { label: "Ongoing", className: "bg-amber-100 text-amber-900" },
  DONE: { label: "Done", className: "bg-emerald-100 text-emerald-900" },
};

export function StatusBadge({ status }: { status: Status }) {
  const { label, className } = styles[status];
  return <Badge className={className}>{label}</Badge>;
}
