import { adoptionStatusLabels, type AdoptionStatus } from "@wasiyuq/validation";
import { cn } from "../../lib/utils";

const tone: Record<AdoptionStatus, { dot: string; text: string }> = {
  pending: { dot: "bg-warning", text: "text-warning" },
  approved: { dot: "bg-success", text: "text-success" },
  completed: { dot: "bg-foreground/60", text: "text-foreground/80" },
  rejected: { dot: "border-[1.5px] border-muted-foreground", text: "text-muted-foreground" },
  cancelled: { dot: "border-[1.5px] border-muted-foreground", text: "text-muted-foreground" },
};

/** Color is never the only cue: the label is always written. */
export const AdoptionStatusLabel = ({ status, className }: { status: AdoptionStatus; className?: string }) => (
  <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium", tone[status].text, className)}>
    <span aria-hidden className={cn("h-2 w-2 rounded-full", tone[status].dot)} />
    {adoptionStatusLabels[status]}
  </span>
);
