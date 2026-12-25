import type { Transaction } from "@wasiyuq/db";
import type { OrganizationKind, OrganizationPermission, PetGender, PetSize, PetSpecies, PetStatus } from "@wasiyuq/validation";
import type { AdoptionActivity } from "../domain/status";
import type { Pet, PetImage, PetProfile } from "../domain/pet";

/** Raised by the repository when another pet took the slug concurrently. */
export class SlugTakenError extends Error {}

export interface Page {
  page: number;
  perPage: number;
}

export interface CatalogFilters extends Page {
  species?: PetSpecies;
  size?: PetSize;
  gender?: PetGender;
  search?: string;
  sort: "recent" | "oldest";
}

export interface OrganizationPetFilters extends Page {
  species?: PetSpecies;
  status?: PetStatus;
  /** true: only archived pets. Otherwise they are left out. */
  archived?: boolean;
  search?: string;
  sort: "recent" | "oldest";
}

/** The organization as the public sees it next to a pet. */
export interface Publisher {
  kind: OrganizationKind;
  name: string;
  city: string | null;
  region: string | null;
  bio: string | null;
  website: string | null;
  phone: string | null;
}

export interface PublishedPet extends Pet {
  publisher: Publisher;
}

/** To name a pet next to something else (an adoption...), whatever its state: also archived or deleted. */
export interface PetSummary {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  species: PetSpecies;
  cover: PetImage | null;
  /** Whether it still has a public page. */
  published: boolean;
  status: PetStatus;
  /** Name that may be shown to the public. */
  publisher: string;
}

/** What anyone with the link may see of a pet whose publication is paused. */
export interface ReservedPet {
  slug: string;
  name: string;
  species: PetSpecies;
  status: "withheld";
  cover: PetImage | null;
}

export type PublicPet = PublishedPet & { status: Exclude<PetStatus, "withheld"> };

export type PetChanges = Partial<PetProfile & { slug: string }>;

/**
 * Persistence port. Every organization-scoped method takes the organization id and applies it in the query itself, so
 * a pet id from another organization behaves like a missing pet. Deleted pets are invisible everywhere.
 */
export interface PetRepository {
  /** Slugs starting with `base` that any pet has or had, except those of `exceptPetId`, which may take its own back. */
  reservedSlugs(base: string, exceptPetId?: string): Promise<string[]>;
  create(input: PetProfile & { organizationId: string; slug: string; status: PetStatus }): Promise<Pet>;
  find(organizationId: string, petId: string): Promise<Pet | null>;
  list(organizationId: string, filters: OrganizationPetFilters): Promise<{ pets: Pet[]; total: number }>;
  countByStatus(organizationId: string): Promise<Record<PetStatus, number>>;
  update(organizationId: string, petId: string, changes: PetChanges): Promise<Pet | null>;
  /** Internal health notes: the only two methods that touch them. */
  findHealthNotes(organizationId: string, petId: string): Promise<{ notes: string | null } | null>;
  updateHealthNotes(organizationId: string, petId: string, notes: string | null): Promise<boolean>;
  /** Archived pets of the organization. */
  countArchived(organizationId: string): Promise<number>;
  /** Compare-and-set: false when the pet is no longer in `from`. */
  changeStatus(organizationId: string, petId: string, from: PetStatus, to: PetStatus): Promise<boolean>;
  /**
   * These three record who did it in the same transaction. `decide` and `guard` receive the current status and adoption
   * activity while the pet is locked, and may throw. False when there is no such pet (or nothing to restore).
   */
  archive(organizationId: string, petId: string, actorId: string, decide: (status: PetStatus, activity: AdoptionActivity) => PetStatus): Promise<boolean>;
  restore(organizationId: string, petId: string, actorId: string): Promise<boolean>;
  softDelete(organizationId: string, petId: string, actorId: string, guard: (status: PetStatus, activity: AdoptionActivity) => void): Promise<boolean>;

  /** Appends the image. `guard` receives the current image count while the pet is locked and may throw. */
  addImage(organizationId: string, petId: string, image: Omit<PetImage, "id">, guard: (imageCount: number) => void): Promise<PetImage | null>;
  findImage(organizationId: string, petId: string, imageId: string): Promise<PetImage | null>;
  /** Returns the storage key of the removed image. */
  removeImage(organizationId: string, petId: string, imageId: string): Promise<string | null>;
  /** `guard` receives the current image ids while the pet is locked and may throw. */
  reorderImages(organizationId: string, petId: string, imageIds: string[], guard: (current: string[]) => void): Promise<boolean>;

  /** Public reads: only pets of non-archived organizations. */
  searchCatalog(filters: CatalogFilters): Promise<{ pets: PublishedPet[]; total: number }>;
  /** Listed pets of each species that match every other filter. */
  countCatalogBySpecies(filters: Omit<CatalogFilters, "species">): Promise<Record<PetSpecies, number>>;
  /** In any state. Unknown ids are left out. */
  findSummaries(petIds: string[]): Promise<(PublishedPet & { published: boolean })[]>;
  /** By current slug, previous slug or id. */
  findPublished(reference: string): Promise<PublishedPet | null>;
  /** Photos follow the page they belong to: of a reserved pet, only the cover. */
  findPublishedImage(imageId: string): Promise<PetImage | null>;
}

/**
 * What the pets module needs to know about adoptions, implemented by modules/adoptions.
 *
 * - `active`: at least one application of this pet is not closed.
 * - `none`: the implementation looked, and there is none.
 * - `unknown`: it could not look. Pets are not deleted.
 *
 * It is asked with the pet locked, inside the transaction that will change it. Whoever opens an application locks the
 * pet first too, so none can appear between the answer and the change.
 */
export interface AdoptionProcesses {
  activityOf(petId: string, tx: Transaction): Promise<AdoptionActivity>;
}

/** For compositions without modules/adoptions: saying "none" would be a guess, so no pet can be deleted. */
export const adoptionsUnavailable: AdoptionProcesses = { activityOf: () => Promise.resolve("unknown") };

/** Object storage for image bytes. Keys are generated by the module, never by clients. */
export interface PetImageStorage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

/** Produces a smaller copy of a stored photo, with its orientation applied. Throws when the image cannot be decoded. */
export interface PetImageResizer {
  toWebp(bytes: Uint8Array, width: number): Promise<Uint8Array>;
}

/** Authorization port, implemented by the organizations module. Throws when the user lacks the permission. */
export interface PetAuthorizer {
  authorize(userId: string, organizationId: string, permission: OrganizationPermission): Promise<unknown>;
}
