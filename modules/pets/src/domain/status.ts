import { petStatusLabels, type PetStatus } from "@wasiyuq/validation";
import { conflict } from "./errors";

/**
 * Pet state machine (docs/domain/STATE_MACHINES.md §1).
 *
 * `manual`: staff pausing or resuming the publication. `adoption`: transitions owned by the adoption workflow
 * (approved, handed over, fallen through). They are defined here because the rule belongs to the pet, and driven by
 * modules/adoptions through `PetAdoptionGateway`. A pet whose adoption falls through comes back reserved, not published.
 */
export type TransitionTrigger = "manual" | "adoption";

const transitions: Record<TransitionTrigger, Record<PetStatus, readonly PetStatus[]>> = {
  manual: { available: ["withheld"], withheld: ["available"], in_process: [], adopted: [] },
  adoption: { available: ["in_process"], withheld: ["in_process"], in_process: ["adopted", "withheld"], adopted: [] },
};

export function canTransition(from: PetStatus, to: PetStatus, trigger: TransitionTrigger): boolean {
  return transitions[trigger][from].includes(to);
}

export function assertTransition(from: PetStatus, to: PetStatus, trigger: TransitionTrigger): void {
  if (canTransition(from, to, trigger)) return;
  throw conflict(`No se puede pasar de «${petStatusLabels[from]}» a «${petStatusLabels[to]}»`, `invalid_transition:${from}->${to}`);
}

/**
 * Whether a pet has adoption processes still open. `unknown`: nobody can tell, which never counts as "none".
 */
export type AdoptionActivity = "none" | "active" | "unknown";

const ACTIVE_ADOPTION = "Tiene solicitudes de adopción abiertas. Ciérralas antes de continuar";

/** Decision 3B. Deleting loses the pet for the organization, so it needs proof that no adoption depends on it. */
export function assertCanDelete(status: PetStatus, activity: AdoptionActivity): void {
  if (status === "adopted") throw conflict("Una mascota adoptada no se puede eliminar: forma parte de una adopción. Puedes archivarla", "delete_adopted");
  if (status === "in_process" || activity === "active") throw conflict(ACTIVE_ADOPTION, "delete_active_adoption");
  if (activity === "unknown") {
    throw conflict("Todavía no se puede comprobar si tiene solicitudes de adopción, así que no se puede eliminar. Puedes archivarla", "delete_unverified");
  }
}

/** Archiving loses nothing and can be undone: it is only refused when an adoption is known to be open. */
export function assertCanArchive(status: PetStatus, activity: AdoptionActivity): void {
  if (status === "in_process" || activity === "active") throw conflict(ACTIVE_ADOPTION, "archive_active_adoption");
}

/** Archived pets are never `available`: once restored, publishing them again is a deliberate decision of the team. */
export const statusOnArchive = (status: PetStatus): PetStatus => (status === "available" ? "withheld" : status);

/** Only available pets are listed in the public catalog (legacy `PetRepository::searchPublished`). */
export const LISTED_STATUS: PetStatus = "available";
