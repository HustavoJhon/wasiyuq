import { petStatusLabels, type PetStatus } from "@wasiyuq/validation";
import { cn } from "../../lib/utils";

const tone: Record<PetStatus, { dot: string; text: string }> = {
  available: { dot: "bg-success", text: "text-success" },
  in_process: { dot: "bg-warning", text: "text-warning" },
  adopted: { dot: "bg-foreground/60", text: "text-foreground/80" },
  withheld: { dot: "border-[1.5px] border-muted-foreground", text: "text-muted-foreground" },
};

/** Color is never the only cue: the label is always written. */
export const PetStatusLabel = ({ status, className }: { status: PetStatus; className?: string }) => (
  <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium", tone[status].text, className)}>
    <span aria-hidden className={cn("h-2 w-2 rounded-full", tone[status].dot)} />
    {petStatusLabels[status]}
  </span>
);
