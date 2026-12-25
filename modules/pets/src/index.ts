// Public API of the pets module. Internal files must not be imported directly.
export { PetError, type PetErrorCode } from "./domain/errors";
export type { Pet, PetImage, PetProfile } from "./domain/pet";
export { assertTransition, canTransition, LISTED_STATUS, type AdoptionActivity, type TransitionTrigger } from "./domain/status";
export type { PetAuthorizer, PetImageResizer, PetImageStorage, PetRepository, PetSummary, PublicPet, Publisher, PublishedPet, ReservedPet } from "./application/ports";
export { adoptionsUnavailable, type AdoptionProcesses } from "./application/ports";
export { PetService, type PetInput } from "./application/pet-service";
export { DrizzlePetRepository } from "./infrastructure/drizzle-pet-repository";
export { PetAdoptionGateway, type AdoptablePet } from "./infrastructure/pet-adoption-gateway";
export { BunImageResizer } from "./infrastructure/bun-image-resizer";
export { LocalImageStorage } from "./infrastructure/local-image-storage";
