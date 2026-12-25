import { nextAvailableSlug, slugify } from "@wasiyuq/core";
import { isUuid, PET_IMAGE_MAX_BYTES, petImageWidths, type ManualPetStatus, type OrganizationPermission, type PetImageType, type PetImageWidth } from "@wasiyuq/validation";
import { conflict, imageNotFound, PetError, petNotFound } from "../domain/errors";
import { sanitizeImage } from "../domain/image-file";
import { assertCanAddImage, assertSameImages, normalizeAge, type Pet, type PetImage, type PetProfile } from "../domain/pet";
import { assertCanArchive, assertCanDelete, assertTransition, statusOnArchive } from "../domain/status";
import {
  SlugTakenError,
  type CatalogFilters,
  type OrganizationPetFilters,
  type PetAuthorizer,
  type PetChanges,
  type PetImageResizer,
  type PetImageStorage,
  type PetRepository,
  type PublicPet,
  type PetSummary,
  type PublishedPet,
  type ReservedPet,
} from "./ports";

type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type PetInput = Optional<PetProfile, "breed" | "ageYears" | "ageMonths" | "gender" | "color" | "description" | "healthSummary"> & {
  slug?: string;
};

const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/**
 * Pet use cases. Management operations authorize the caller in the owning organization on every call; public
 * operations expose only what an anonymous visitor may see.
 */
export class PetService {
  constructor(
    private readonly repo: PetRepository,
    private readonly storage: PetImageStorage,
    private readonly resizer: PetImageResizer,
    private readonly authorizer: PetAuthorizer,
    /** Harmless problems that should still be noticed (a leftover file, a photo that cannot be resized). */
    private readonly onWarning: (message: string, error: unknown) => void = () => {},
  ) {}

  // --- Public catalog ---

  async searchCatalog(filters: CatalogFilters) {
    const [result, speciesCounts] = await Promise.all([this.repo.searchCatalog(filters), this.repo.countCatalogBySpecies(filters)]);
    return { pets: result.pets.map(withSafePublisher), total: result.total, speciesCounts };
  }

  /**
   * Any non-deleted pet can be opened by its link, but a reserved one only shows what identifies it (decision 1B). Links
   * use the current slug, a previous one or the permanent id: compare `slug` with the reference to know if it is canonical.
   */
  async getPublished(reference: string): Promise<PublicPet | ReservedPet> {
    const pet = await this.repo.findPublished(reference);
    if (!pet) throw petNotFound();
    if (pet.status === "withheld") return { slug: pet.slug, name: pet.name, species: pet.species, status: pet.status, cover: pet.images[0] ?? null };
    return { ...withSafePublisher(pet), status: pet.status };
  }

  /** For other modules, which authorize their own readers. */
  async summaries(petIds: string[]): Promise<Map<string, PetSummary>> {
    const found = await this.repo.findSummaries(petIds);
    return new Map(
      found.map((pet) => [
        pet.id,
        {
          id: pet.id,
          organizationId: pet.organizationId,
          name: pet.name,
          slug: pet.slug,
          species: pet.species,
          cover: pet.images[0] ?? null,
          published: pet.published,
          status: pet.status,
          publisher: withSafePublisher(pet).publisher.name,
        },
      ]),
    );
  }

  /** The photo, if anyone may see it now. Its bytes are read apart, so a cached copy can be confirmed without them. */
  async getPublishedImage(imageId: string): Promise<PetImage> {
    const image = await this.repo.findPublishedImage(imageId);
    if (!image) throw imageNotFound();
    return image;
  }

  /** The photo as stored, or a smaller WebP copy when `width` is given and the photo is wider. */
  async readImage(image: PetImage, width?: PetImageWidth): Promise<{ contentType: PetImageType; bytes: Uint8Array }> {
    const small = width && width < image.width ? await this.resized(image.storageKey, width) : null;
    if (small) return { contentType: "image/webp", bytes: small };
    const bytes = await this.storage.get(image.storageKey);
    if (!bytes) throw imageNotFound();
    return { contentType: image.contentType, bytes };
  }

  // --- Organization management ---

  async list(userId: string, organizationId: string, filters: OrganizationPetFilters) {
    await this.authorizer.authorize(userId, organizationId, "pets:view");
    const [result, statusCounts, archivedCount] = await Promise.all([
      this.repo.list(organizationId, filters),
      this.repo.countByStatus(organizationId),
      this.repo.countArchived(organizationId),
    ]);
    return { ...result, statusCounts, archivedCount };
  }

  async get(userId: string, organizationId: string, petId: string): Promise<Pet> {
    return this.requirePet(userId, organizationId, petId, "pets:view");
  }

  /** Members see every photo, whatever the public may see. */
  async getImage(userId: string, organizationId: string, petId: string, imageId: string): Promise<PetImage> {
    await this.authorizer.authorize(userId, organizationId, "pets:view");
    const image = await this.repo.findImage(organizationId, petId, imageId);
    if (!image) throw imageNotFound();
    return image;
  }

  async create(userId: string, organizationId: string, input: PetInput & { status: ManualPetStatus }): Promise<Pet> {
    await this.authorizer.authorize(userId, organizationId, "pets:create");
    const { slug: requestedSlug, status, ...profile } = input;
    return this.withSlug(input.name, requestedSlug, (slug) =>
      this.repo.create({
        organizationId,
        slug,
        status,
        name: profile.name,
        species: profile.species,
        size: profile.size,
        breed: profile.breed ?? null,
        gender: profile.gender ?? null,
        color: profile.color ?? null,
        description: profile.description ?? null,
        healthSummary: profile.healthSummary ?? null,
        ...normalizeAge(profile.ageYears, profile.ageMonths),
      }),
    );
  }

  async update(userId: string, organizationId: string, petId: string, input: Partial<PetInput>): Promise<Pet> {
    const pet = await this.requireActivePet(userId, organizationId, petId, "pets:update");
    const { slug: requestedSlug, ...rest } = input;
    const changes: PetChanges = { ...rest };
    if (input.ageYears !== undefined || input.ageMonths !== undefined) {
      Object.assign(
        changes,
        normalizeAge(
          input.ageYears === undefined ? pet.ageYears : input.ageYears,
          input.ageMonths === undefined ? pet.ageMonths : input.ageMonths,
        ),
      );
    }
    const save = async (slug: string) => {
      const updated = await this.repo.update(organizationId, petId, { ...changes, slug });
      if (!updated) throw petNotFound();
      return updated;
    };
    // Legacy behaviour: renaming regenerates the slug unless one is given.
    const renamed = input.name !== undefined && input.name !== pet.name;
    if (requestedSlug === pet.slug || (requestedSlug === undefined && !renamed)) return save(pet.slug);
    return this.withSlug(input.name ?? pet.name, requestedSlug, save, petId);
  }

  /** Internal observations of the team. They are not part of `Pet`, so no other operation can reveal them. */
  async getHealthNotes(userId: string, organizationId: string, petId: string): Promise<string | null> {
    await this.authorizer.authorize(userId, organizationId, "pets:view-health-notes");
    const found = await this.repo.findHealthNotes(organizationId, petId);
    if (!found) throw petNotFound();
    return found.notes;
  }

  async updateHealthNotes(userId: string, organizationId: string, petId: string, notes: string | null): Promise<string | null> {
    await this.requireActivePet(userId, organizationId, petId, "pets:update-health-notes");
    if (!(await this.repo.updateHealthNotes(organizationId, petId, notes))) throw petNotFound();
    return notes;
  }

  /** Pause (`withheld`) or resume (`available`) the publication. Adoption statuses are not reachable from here. */
  async changeStatus(userId: string, organizationId: string, petId: string, to: ManualPetStatus): Promise<Pet> {
    const pet = await this.requireActivePet(userId, organizationId, petId, "pets:update");
    if (pet.status === to) return pet;
    assertTransition(pet.status, to, "manual");
    if (!(await this.repo.changeStatus(organizationId, petId, pet.status, to))) throw statusChanged();
    return this.reload(organizationId, petId);
  }

  /** Withdraw a pet without losing anything. Whoever may delete pets may archive and restore them. */
  async archive(userId: string, organizationId: string, petId: string): Promise<Pet> {
    const pet = await this.requirePet(userId, organizationId, petId, "pets:delete");
    if (pet.archive) return pet;
    await this.repo.archive(organizationId, petId, userId, (status, activity) => {
      assertCanArchive(status, activity);
      return statusOnArchive(status);
    });
    return this.reload(organizationId, petId);
  }

  async restore(userId: string, organizationId: string, petId: string): Promise<Pet> {
    const pet = await this.requirePet(userId, organizationId, petId, "pets:delete");
    if (pet.archive) await this.repo.restore(organizationId, petId, userId);
    return this.reload(organizationId, petId);
  }

  /** Soft delete: the row, its slugs, its images and its history are kept, but nobody can recover it from the application. */
  async remove(userId: string, organizationId: string, petId: string): Promise<void> {
    await this.authorizer.authorize(userId, organizationId, "pets:delete");
    if (!(await this.repo.softDelete(organizationId, petId, userId, assertCanDelete))) throw petNotFound();
  }

  async addImage(userId: string, organizationId: string, petId: string, file: Uint8Array): Promise<PetImage> {
    const pet = await this.requireActivePet(userId, organizationId, petId, "pets:update");
    assertCanAddImage(pet.images.length);
    if (file.byteLength > PET_IMAGE_MAX_BYTES) throw new PetError("PAYLOAD_TOO_LARGE", "La foto supera los 5 MB", "image_too_large");
    const image = sanitizeImage(file);
    if (!image) throw new PetError("UNSUPPORTED_MEDIA_TYPE", "Sube una foto JPEG, PNG o WebP válida", "invalid_image");

    const storageKey = `pets/${petId}/${crypto.randomUUID()}.${extensions[image.contentType]}`;
    const { contentType, width, height, bytes } = image;
    await this.storage.put(storageKey, bytes, contentType);
    try {
      const saved = await this.repo.addImage(
        organizationId,
        petId,
        { storageKey, contentType, byteSize: bytes.byteLength, width, height },
        assertCanAddImage,
      );
      if (!saved) throw petNotFound();
      return saved;
    } catch (error) {
      await this.discardFile(storageKey);
      throw error;
    }
  }

  async removeImage(userId: string, organizationId: string, petId: string, imageId: string): Promise<void> {
    await this.requireActivePet(userId, organizationId, petId, "pets:update");
    const storageKey = await this.repo.removeImage(organizationId, petId, imageId);
    if (!storageKey) throw imageNotFound();
    await this.discardFile(storageKey);
  }

  async reorderImages(userId: string, organizationId: string, petId: string, imageIds: string[]): Promise<Pet> {
    await this.requireActivePet(userId, organizationId, petId, "pets:update");
    const found = await this.repo.reorderImages(organizationId, petId, imageIds, (current) => assertSameImages(current, imageIds));
    if (!found) throw petNotFound();
    return this.reload(organizationId, petId);
  }

  // --- Internals ---

  private async requirePet(userId: string, organizationId: string, petId: string, permission: OrganizationPermission): Promise<Pet> {
    await this.authorizer.authorize(userId, organizationId, permission);
    return this.reload(organizationId, petId);
  }

  private async requireActivePet(userId: string, organizationId: string, petId: string, permission: OrganizationPermission): Promise<Pet> {
    const pet = await this.requirePet(userId, organizationId, petId, permission);
    if (pet.archive) throw conflict("Esta mascota está archivada. Restáurala para poder cambiarla", "archived");
    return pet;
  }

  private async reload(organizationId: string, petId: string): Promise<Pet> {
    const pet = await this.repo.find(organizationId, petId);
    if (!pet) throw petNotFound();
    return pet;
  }

  /** Generated once per photo and width, then served from storage. Simultaneous requests share the work. */
  private readonly resizing = new Map<string, Promise<Uint8Array | null>>();

  private async resized(storageKey: string, width: PetImageWidth): Promise<Uint8Array | null> {
    const key = variantKey(storageKey, width);
    const stored = await this.storage.get(key);
    if (stored) return stored;
    let work = this.resizing.get(key);
    if (!work) {
      work = this.createVariant(storageKey, key, width).finally(() => this.resizing.delete(key));
      this.resizing.set(key, work);
    }
    return work;
  }

  /** null: serve the original instead (missing, or not decodable by the server even if browsers may show it). */
  private async createVariant(storageKey: string, key: string, width: PetImageWidth): Promise<Uint8Array | null> {
    const original = await this.storage.get(storageKey);
    if (!original) return null;
    try {
      const bytes = await this.resizer.toWebp(original, width);
      await this.storage.put(key, bytes, "image/webp");
      return bytes;
    } catch (error) {
      this.onWarning("pet image could not be resized", error);
      return null;
    }
  }

  private async discardFile(storageKey: string): Promise<void> {
    try {
      await Promise.all([storageKey, ...petImageWidths.map((width) => variantKey(storageKey, width))].map((key) => this.storage.delete(key)));
    } catch (error) {
      this.onWarning("pet image file could not be deleted", error);
    }
  }

  /** Use the requested slug (conflict if taken) or derive a free one from the name, retrying on concurrent clashes. */
  private async withSlug<T>(name: string, requested: string | undefined, save: (slug: string) => Promise<T>, petId?: string): Promise<T> {
    const fromName = slugify(name);
    const base = fromName && !isUuid(fromName) ? fromName : "mascota";
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = requested ?? nextAvailableSlug(base, await this.repo.reservedSlugs(base, petId));
      try {
        return await save(slug);
      } catch (error) {
        if (!(error instanceof SlugTakenError)) throw error;
        if (requested) throw conflict("Esa dirección ya está en uso", "slug_taken");
      }
    }
    throw conflict("No se pudo generar una dirección única, inténtalo de nuevo", "slug_retry_exhausted");
  }
}

const variantKey = (storageKey: string, width: PetImageWidth) => storageKey.replace(/\.\w+$/, `.w${width}.webp`);

const statusChanged = () => conflict("El estado de la mascota cambió mientras tanto. Actualiza e inténtalo de nuevo", "status_changed");

/** Personal spaces are named after their owner: never publish that name nor their contact details. */
function withSafePublisher(pet: PublishedPet): PublishedPet {
  if (pet.publisher.kind !== "personal") return pet;
  return { ...pet, publisher: { ...pet.publisher, name: "Particular", bio: null, website: null, phone: null } };
}
