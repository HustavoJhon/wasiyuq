// Public API of the pets module. Internal files must not be imported directly.
export { PetError, type PetErrorCode } from "./domain/errors";
export type { Pet, PetImage, PetProfile } from "./domain/pet";
export { assertTransition, canTransition, LISTED_STATUS, type TransitionTrigger } from "./domain/status";
export type { PetAuthorizer, PetImageStorage, PetRepository, Publisher, PublishedPet } from "./application/ports";
export { PetService, type PetInput } from "./application/pet-service";
export { DrizzlePetRepository } from "./infrastructure/drizzle-pet-repository";
export { LocalImageStorage } from "./infrastructure/local-image-storage";
