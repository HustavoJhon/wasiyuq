import { and, asc, count, desc, eq, getTableColumns, ilike, inArray, isNotNull, isNull, like, ne, or, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn, type PgUpdateSetSource } from "drizzle-orm/pg-core";
import { organizations, petEvents, petImages, pets, petSlugs, users, type Database, type Transaction } from "@wasiyuq/db";
import { isUuid, petSpecies, petStatuses, type OrganizationKind, type PetGender, type PetImageType, type PetSize, type PetSpecies, type PetStatus } from "@wasiyuq/validation";
import {
  adoptionsUnavailable,
  SlugTakenError,
  type AdoptionProcesses,
  type CatalogFilters,
  type OrganizationPetFilters,
  type Page,
  type PetChanges,
  type PetRepository,
  type PublishedPet,
} from "../application/ports";
import type { Pet, PetImage, PetProfile } from "../domain/pet";
import { LISTED_STATUS, type AdoptionActivity } from "../domain/status";

// The internal health notes never leave the database unless asked for by name.
const { medicalNotes: _internal, ...petColumns } = getTableColumns(pets);
type PetRow = Omit<typeof pets.$inferSelect, "medicalNotes">;
type ImageRow = typeof petImages.$inferSelect;

const toImage = (row: ImageRow): PetImage => ({
  id: row.id,
  storageKey: row.storageKey,
  contentType: row.contentType as PetImageType,
  byteSize: row.byteSize,
  width: row.width,
  height: row.height,
});

const toPet = (row: PetRow, images: PetImage[], archivedBy: string | null = null): Pet => ({
  id: row.id,
  organizationId: row.organizationId,
  name: row.name,
  slug: row.slug,
  species: row.species as PetSpecies,
  breed: row.breed,
  ageYears: row.ageYears,
  ageMonths: row.ageMonths,
  gender: row.gender as PetGender | null,
  size: row.size as PetSize,
  color: row.color,
  description: row.description,
  healthSummary: row.healthSummary,
  status: row.status as PetStatus,
  images,
  archive: row.archivedAt && { at: row.archivedAt, by: archivedBy },
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const publisherColumns = {
  kind: organizations.kind,
  name: organizations.name,
  city: organizations.city,
  region: organizations.region,
  bio: organizations.bio,
  website: organizations.website,
  phone: organizations.phone,
};

const notDeleted = isNull(pets.deletedAt);
const notArchived = isNull(pets.archivedAt);
/** Visible to the public: neither the pet nor its organization is archived, and the pet is not deleted. */
const published = and(notDeleted, notArchived, isNull(organizations.archivedAt));
const ownPet = (organizationId: string, petId: string) => and(eq(pets.id, petId), eq(pets.organizationId, organizationId), notDeleted);

/** The only ones that accept changes. */
const activePet = (organizationId: string, petId: string) => and(ownPet(organizationId, petId), notArchived);

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);
/** Name or breed contains the text (legacy search). */
const matches = (search: string | undefined): SQL | undefined => {
  if (!search) return undefined;
  const pattern = `%${escapeLike(search)}%`;
  return or(ilike(pets.name, pattern), ilike(pets.breed, pattern));
};
/** Catalog filters except species, which the species counters leave open. */
const listed = ({ size, gender, search }: Pick<CatalogFilters, "size" | "gender" | "search">) =>
  and(published, eq(pets.status, LISTED_STATUS), size && eq(pets.size, size), gender && eq(pets.gender, gender), matches(search));
const newestFirst = (sort: "recent" | "oldest") => (sort === "oldest" ? [asc(pets.createdAt), asc(pets.id)] : [desc(pets.createdAt), desc(pets.id)]);
/** The first photo is the cover. */
const galleryOrder = (table: Record<"position" | "createdAt" | "id", AnyPgColumn>) => [asc(table.position), asc(table.createdAt), asc(table.id)];
const offsetOf = ({ page, perPage }: Page) => (page - 1) * perPage;

/**
 * Reserve the slug for this pet forever, or fail if it belongs, or ever belonged, to another one. A concurrent
 * transaction claiming the same slug makes the insert wait, so exactly one of them wins.
 */
async function claimSlug(tx: Transaction, slug: string, petId: string): Promise<void> {
  await tx.insert(petSlugs).values({ slug, petId }).onConflictDoNothing();
  const [owner] = await tx.select({ petId: petSlugs.petId }).from(petSlugs).where(eq(petSlugs.slug, slug));
  if (owner?.petId !== petId) throw new SlugTakenError();
}

async function translateSlugClash<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const cause = ((error as { cause?: unknown }).cause ?? error) as { code?: string; constraint_name?: string };
    if (cause.code === "23505" && cause.constraint_name === "pets_slug_unique") throw new SlugTakenError();
    throw error;
  }
}

/** `organizations` is only read here, to publish the owner's name and to hide pets of archived organizations. */
export class DrizzlePetRepository implements PetRepository {
  constructor(
    private readonly db: Database,
    private readonly adoptions: AdoptionProcesses = adoptionsUnavailable,
  ) {}

  private async imagesOf(petIds: string[]): Promise<Map<string, PetImage[]>> {
    const byPet = new Map<string, PetImage[]>(petIds.map((id) => [id, []]));
    if (petIds.length === 0) return byPet;
    const rows = await this.db
      .select()
      .from(petImages)
      .where(inArray(petImages.petId, petIds))
      .orderBy(...galleryOrder(petImages));
    for (const row of rows) byPet.get(row.petId)!.push(toImage(row));
    return byPet;
  }

  async reservedSlugs(base: string, exceptPetId?: string) {
    const rows = await this.db
      .select({ slug: petSlugs.slug })
      .from(petSlugs)
      .where(and(like(petSlugs.slug, `${escapeLike(base)}%`), exceptPetId ? ne(petSlugs.petId, exceptPetId) : undefined));
    return rows.map((row) => row.slug);
  }

  async create(input: PetProfile & { organizationId: string; slug: string; status: PetStatus }) {
    return translateSlugClash(
      this.db.transaction(async (tx) => {
        const [row] = await tx.insert(pets).values(input).returning(petColumns);
        await claimSlug(tx, row.slug, row.id);
        return toPet(row, []);
      }),
    );
  }

  async find(organizationId: string, petId: string) {
    const [row] = await this.db
      .select({ pet: petColumns, archivedBy: users.name })
      .from(pets)
      .leftJoin(users, eq(users.id, pets.archivedBy))
      .where(ownPet(organizationId, petId))
      .limit(1);
    return row ? toPet(row.pet, (await this.imagesOf([row.pet.id])).get(row.pet.id)!, row.archivedBy) : null;
  }

  async list(organizationId: string, filters: OrganizationPetFilters) {
    const where = and(
      eq(pets.organizationId, organizationId),
      notDeleted,
      filters.archived ? isNotNull(pets.archivedAt) : notArchived,
      filters.species && eq(pets.species, filters.species),
      filters.status && eq(pets.status, filters.status),
      matches(filters.search),
    );
    const [rows, [totals]] = await Promise.all([
      this.db.select({ pet: petColumns, archivedBy: users.name }).from(pets).leftJoin(users, eq(users.id, pets.archivedBy)).where(where).orderBy(...newestFirst(filters.sort)).limit(filters.perPage).offset(offsetOf(filters)),
      this.db.select({ total: count() }).from(pets).where(where),
    ]);
    const images = await this.imagesOf(rows.map((row) => row.pet.id));
    return { pets: rows.map((row) => toPet(row.pet, images.get(row.pet.id)!, row.archivedBy)), total: totals.total };
  }

  async countByStatus(organizationId: string) {
    const rows = await this.db
      .select({ status: pets.status, total: count() })
      .from(pets)
      .where(and(eq(pets.organizationId, organizationId), notDeleted, notArchived))
      .groupBy(pets.status);
    const counts = Object.fromEntries(petStatuses.map((status) => [status, 0])) as Record<PetStatus, number>;
    for (const row of rows) counts[row.status as PetStatus] = row.total;
    return counts;
  }

  async countArchived(organizationId: string) {
    const [row] = await this.db.select({ total: count() }).from(pets).where(and(eq(pets.organizationId, organizationId), notDeleted, isNotNull(pets.archivedAt)));
    return row.total;
  }

  async update(organizationId: string, petId: string, changes: PetChanges) {
    const row = await translateSlugClash(
      this.db.transaction(async (tx) => {
        const [updated] = await tx.update(pets).set(changes).where(activePet(organizationId, petId)).returning(petColumns);
        if (updated && changes.slug !== undefined) await claimSlug(tx, changes.slug, petId);
        return updated;
      }),
    );
    return row ? toPet(row, (await this.imagesOf([row.id])).get(row.id)!) : null;
  }

  async findHealthNotes(organizationId: string, petId: string) {
    const [row] = await this.db.select({ notes: pets.medicalNotes }).from(pets).where(ownPet(organizationId, petId)).limit(1);
    return row ?? null;
  }

  async updateHealthNotes(organizationId: string, petId: string, notes: string | null) {
    const rows = await this.db.update(pets).set({ medicalNotes: notes }).where(activePet(organizationId, petId)).returning({ id: pets.id });
    return rows.length > 0;
  }

  async changeStatus(organizationId: string, petId: string, from: PetStatus, to: PetStatus) {
    const rows = await this.db
      .update(pets)
      .set({ status: to })
      .where(and(activePet(organizationId, petId), eq(pets.status, from)))
      .returning({ id: pets.id });
    return rows.length > 0;
  }

  /** Lock the pet, decide the change knowing its adoptions, and leave a record of who made it. */
  private async withEvent(
    action: "archived" | "restored" | "deleted",
    petId: string,
    actorId: string,
    where: SQL | undefined,
    change: (status: PetStatus, activity: AdoptionActivity) => PgUpdateSetSource<typeof pets>,
  ) {
    return this.db.transaction(async (tx) => {
      const [pet] = await tx.select({ status: pets.status }).from(pets).where(where).for("update");
      if (!pet) return false;
      await tx.update(pets).set(change(pet.status as PetStatus, await this.adoptions.activityOf(petId, tx))).where(eq(pets.id, petId));
      await tx.insert(petEvents).values({ petId, action, actorId });
      return true;
    });
  }

  async archive(organizationId: string, petId: string, actorId: string, decide: (status: PetStatus, activity: AdoptionActivity) => PetStatus) {
    return this.withEvent("archived", petId, actorId, activePet(organizationId, petId), (status, activity) => ({
      status: decide(status, activity),
      archivedAt: new Date(),
      archivedBy: actorId,
    }));
  }

  async restore(organizationId: string, petId: string, actorId: string) {
    const archived = and(ownPet(organizationId, petId), isNotNull(pets.archivedAt));
    return this.withEvent("restored", petId, actorId, archived, () => ({ archivedAt: null, archivedBy: null }));
  }

  async softDelete(organizationId: string, petId: string, actorId: string, guard: (status: PetStatus, activity: AdoptionActivity) => void) {
    return this.withEvent("deleted", petId, actorId, ownPet(organizationId, petId), (status, activity) => {
      guard(status, activity);
      return { deletedAt: new Date() };
    });
  }

  async addImage(organizationId: string, petId: string, image: Omit<PetImage, "id">, guard: (imageCount: number) => void) {
    return this.db.transaction(async (tx) => {
      const [pet] = await tx.select({ id: pets.id }).from(pets).where(activePet(organizationId, petId)).for("update");
      if (!pet) return null;
      const [current] = await tx
        .select({ total: count(), last: sql<number>`coalesce(max(${petImages.position}), -1)`.mapWith(Number) })
        .from(petImages)
        .where(eq(petImages.petId, petId));
      guard(current.total);
      const [row] = await tx.insert(petImages).values({ ...image, petId, position: current.last + 1 }).returning();
      return toImage(row);
    });
  }

  async removeImage(organizationId: string, petId: string, imageId: string) {
    return this.db.transaction(async (tx) => {
      const [pet] = await tx.select({ id: pets.id }).from(pets).where(activePet(organizationId, petId)).for("update");
      if (!pet) return null;
      const [row] = await tx
        .delete(petImages)
        .where(and(eq(petImages.id, imageId), eq(petImages.petId, petId)))
        .returning({ storageKey: petImages.storageKey });
      return row?.storageKey ?? null;
    });
  }

  async reorderImages(organizationId: string, petId: string, imageIds: string[], guard: (current: string[]) => void) {
    return this.db.transaction(async (tx) => {
      const [pet] = await tx.select({ id: pets.id }).from(pets).where(activePet(organizationId, petId)).for("update");
      if (!pet) return false;
      const rows = await tx.select({ id: petImages.id }).from(petImages).where(eq(petImages.petId, petId));
      guard(rows.map((row) => row.id));
      for (const [position, id] of imageIds.entries()) {
        await tx.update(petImages).set({ position }).where(and(eq(petImages.id, id), eq(petImages.petId, petId)));
      }
      return true;
    });
  }

  async searchCatalog(filters: CatalogFilters) {
    const where = and(listed(filters), filters.species && eq(pets.species, filters.species));
    const [rows, [totals]] = await Promise.all([
      this.db
        .select({ pet: petColumns, publisher: publisherColumns })
        .from(pets)
        .innerJoin(organizations, eq(organizations.id, pets.organizationId))
        .where(where)
        .orderBy(...newestFirst(filters.sort))
        .limit(filters.perPage)
        .offset(offsetOf(filters)),
      this.db.select({ total: count() }).from(pets).innerJoin(organizations, eq(organizations.id, pets.organizationId)).where(where),
    ]);
    const images = await this.imagesOf(rows.map((row) => row.pet.id));
    return { pets: rows.map((row) => toPublished(row, images.get(row.pet.id)!)), total: totals.total };
  }

  async countCatalogBySpecies(filters: Omit<CatalogFilters, "species">) {
    const rows = await this.db
      .select({ species: pets.species, total: count() })
      .from(pets)
      .innerJoin(organizations, eq(organizations.id, pets.organizationId))
      .where(listed(filters))
      .groupBy(pets.species);
    const counts = Object.fromEntries(petSpecies.map((species) => [species, 0])) as Record<PetSpecies, number>;
    for (const row of rows) counts[row.species as PetSpecies] = row.total;
    return counts;
  }

  async findSummaries(petIds: string[]) {
    if (petIds.length === 0) return [];
    const [rows, images] = await Promise.all([
      this.db
        .select({ pet: petColumns, publisher: publisherColumns, published: sql<boolean>`${published}` })
        .from(pets)
        .innerJoin(organizations, eq(organizations.id, pets.organizationId))
        .where(inArray(pets.id, petIds)),
      this.imagesOf(petIds),
    ]);
    return rows.map((row) => ({ ...toPublished(row, images.get(row.pet.id)!), published: row.published }));
  }

  async findPublished(reference: string) {
    // One hop from any slug to the pet, never from slug to slug: there are no chains or cycles to follow.
    const petId = isUuid(reference) ? reference : this.db.select({ id: petSlugs.petId }).from(petSlugs).where(eq(petSlugs.slug, reference));
    const [row] = await this.db
      .select({ pet: petColumns, publisher: publisherColumns })
      .from(pets)
      .innerJoin(organizations, eq(organizations.id, pets.organizationId))
      .where(and(published, typeof petId === "string" ? eq(pets.id, petId) : inArray(pets.id, petId)))
      .limit(1);
    return row ? toPublished(row, (await this.imagesOf([row.pet.id])).get(row.pet.id)!) : null;
  }

  async findImage(organizationId: string, petId: string, imageId: string) {
    const [row] = await this.db
      .select({ image: petImages })
      .from(petImages)
      .innerJoin(pets, eq(pets.id, petImages.petId))
      .where(and(ownPet(organizationId, petId), eq(petImages.id, imageId)))
      .limit(1);
    return row ? toImage(row.image) : null;
  }

  async findPublishedImage(imageId: string) {
    const others = alias(petImages, "others");
    const cover = this.db
      .select({ id: others.id })
      .from(others)
      .where(eq(others.petId, petImages.petId))
      .orderBy(...galleryOrder(others))
      .limit(1);
    const [row] = await this.db
      .select({ image: petImages })
      .from(petImages)
      .innerJoin(pets, eq(pets.id, petImages.petId))
      .innerJoin(organizations, eq(organizations.id, pets.organizationId))
      .where(and(published, eq(petImages.id, imageId), or(ne(pets.status, "withheld"), eq(petImages.id, cover))))
      .limit(1);
    return row ? toImage(row.image) : null;
  }
}

type PublisherRow = Omit<PublishedPet["publisher"], "kind"> & { kind: string };
const toPublished = (row: { pet: PetRow; publisher: PublisherRow }, images: PetImage[]): PublishedPet => ({
  ...toPet(row.pet, images),
  publisher: { ...row.publisher, kind: row.publisher.kind as OrganizationKind },
});
