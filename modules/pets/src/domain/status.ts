import { petStatusLabels, type PetStatus } from "@wasiyuq/validation";
import { conflict } from "./errors";

/**
 * Pet state machine (docs/domain/STATE_MACHINES.md §1).
 *
 * `manual`: staff pausing or resuming the publication. `adoption`: transitions owned by the adoption workflow
 * (application submitted, approved, rejected, cancelled). The API only ever uses `manual`; the adoption transitions
 * are defined here because the rule belongs to the pet, and will be driven by modules/adoptions.
 */
export type TransitionTrigger = "manual" | "adoption";

const transitions: Record<TransitionTrigger, Record<PetStatus, readonly PetStatus[]>> = {
  manual: { available: ["withheld"], withheld: ["available"], in_process: [], adopted: [] },
  adoption: { available: ["in_process"], in_process: ["adopted", "available"], withheld: [], adopted: [] },
};

export function canTransition(from: PetStatus, to: PetStatus, trigger: TransitionTrigger): boolean {
  return transitions[trigger][from].includes(to);
}

export function assertTransition(from: PetStatus, to: PetStatus, trigger: TransitionTrigger): void {
  if (canTransition(from, to, trigger)) return;
  throw conflict(`No se puede pasar de «${petStatusLabels[from]}» a «${petStatusLabels[to]}»`, `invalid_transition:${from}->${to}`);
}

/** Only available pets are listed in the public catalog (legacy `PetRepository::searchPublished`). */
export const LISTED_STATUS: PetStatus = "available";
