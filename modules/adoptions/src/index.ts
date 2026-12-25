// Public API of the adoptions module. Internal files must not be imported directly.
export { AdoptionError, type AdoptionErrorCode } from "./domain/errors";
export type { Step } from "./domain/process";
export type { Adoption, AdoptionAuthorizer, AdoptionEvent, AdoptionNotice, AdoptionNotifier, Applicant, PetDirectory, PetGateway, PetSummary } from "./application/ports";
export { AdoptionService } from "./application/adoption-service";
export { DrizzleAdoptionRepository } from "./infrastructure/drizzle-adoption-repository";
export { openAdoptions } from "./infrastructure/open-adoptions";
