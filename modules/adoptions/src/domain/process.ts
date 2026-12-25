import { adoptionStatusLabels, type AdoptionAction, type AdoptionClosure, type AdoptionStatus, type PetStatus } from "@wasiyuq/validation";
import { conflict } from "./errors";

/** Still waiting for something to happen. While one exists, its pet cannot be archived or deleted. */
export const OPEN_STATUSES = ["pending", "approved"] as const satisfies readonly AdoptionStatus[];

export type Step = "approve" | "reject" | "cancel" | "complete" | "withdraw";

interface Outcome {
  status: AdoptionStatus;
  closure: AdoptionClosure | null;
  action: AdoptionAction;
  /** Absent: the pet does not change. */
  pet?: PetStatus;
}

/**
 * Adoption state machine (docs/domain/STATE_MACHINES.md §2). A pet may receive many applications; approving one holds
 * the others, and only the handover makes the pet `adopted`. When an approved adoption falls through the pet comes back
 * reserved: the team decides whether to approve someone else or to publish it again.
 */
const process: Record<Step, Partial<Record<AdoptionStatus, Outcome>>> = {
  approve: { pending: { status: "approved", closure: null, action: "approved", pet: "in_process" } },
  reject: { pending: { status: "rejected", closure: "team", action: "rejected" } },
  cancel: { approved: { status: "cancelled", closure: "team", action: "cancelled", pet: "withheld" } },
  complete: { approved: { status: "completed", closure: null, action: "completed", pet: "adopted" } },
  withdraw: {
    pending: { status: "cancelled", closure: "applicant", action: "withdrawn" },
    approved: { status: "cancelled", closure: "applicant", action: "withdrawn", pet: "withheld" },
  },
};

/** What the other open applications become when the pet leaves with its new family. */
export const PET_ADOPTED: Outcome = { status: "rejected", closure: "pet_adopted", action: "closed" };

export function nextOutcome(step: Step, from: AdoptionStatus): Outcome {
  const outcome = process[step][from];
  if (outcome) return outcome;
  throw conflict(`Esta solicitud está «${adoptionStatusLabels[from]}» y ya no admite esa acción`, `invalid_step:${step}:${from}`);
}

/** Applications are only received while the pet is in the catalog. */
export function assertAcceptsApplications(status: PetStatus): void {
  if (status !== "available") throw conflict("Esta mascota no está recibiendo solicitudes en este momento", `pet_${status}`);
}

export function assertCanBeChosen(status: PetStatus): void {
  if (status === "in_process") throw conflict("Ya hay otra solicitud aprobada para esta mascota. Cancélala antes de aprobar esta", "already_chosen");
}
