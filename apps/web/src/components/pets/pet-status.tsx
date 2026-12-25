import { petStatusLabels, type Pet, type PetStatus } from "@wasiyuq/validation";
import { Archive } from "lucide-react";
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

/** For the team, which also sees archived pets. */
export const PetStateLabel = ({ pet, className }: { pet: Pick<Pet, "status" | "archive">; className?: string }) =>
  pet.archive ? (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-muted-foreground", className)}>
      <Archive aria-hidden className="-ml-0.5 h-3 w-3" /> {pet.status === "adopted" ? "Adoptado, archivado" : "Archivado"}
    </span>
  ) : (
    <PetStatusLabel status={pet.status} className={className} />
  );
