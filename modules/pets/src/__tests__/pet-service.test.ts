/** Use cases against PostgreSQL (isolated test database) with real files in a temporary folder. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import {
  assertMigrationTargetAllowed,
  checkDatabaseHealth,
  createDatabase,
  loadDatabaseConfig,
  organizations,
  petEvents,
  pets,
  runMigrations,
  users,
  type DatabaseConfig,
  type DatabaseHandle,
  type Transaction,
} from "@wasiyuq/db";
import { PET_MAX_IMAGES, type OrganizationPermission } from "@wasiyuq/validation";
import { PetService, type PetInput } from "../application/pet-service";
import { adoptionsUnavailable } from "../application/ports";
import { PetError } from "../domain/errors";
import type { AdoptionActivity } from "../domain/status";
import { PetAdoptionGateway } from "../infrastructure/pet-adoption-gateway";
import { DrizzlePetRepository } from "../infrastructure/drizzle-pet-repository";
import { BunImageResizer } from "../infrastructure/bun-image-resizer";
import { LocalImageStorage } from "../infrastructure/local-image-storage";
import { jpeg, png } from "./fixtures";

async function resolveTestDatabase(): Promise<DatabaseConfig | null> {
  if (!process.env.TEST_DATABASE_URL) return null;
  const config = loadDatabaseConfig("test");
  assertMigrationTargetAllowed(config);
  const probe = createDatabase({ ...config, connectTimeoutSeconds: 2 });
  const health = await checkDatabaseHealth(probe, 3000);
  await probe.close();
  if (health.status !== "up") return null;
  await runMigrations(config);
  return config;
}

const testDb = await resolveTestDatabase();
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0;
const page = { page: 1, perPage: 48, sort: "recent" as const };

class Denied extends Error {}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof PetError) return error.reason ? `${error.code}:${error.reason}` : error.code;
    if (error instanceof Denied) return "DENIED";
    throw error;
  }
}

describe.skipIf(!testDb)("PetService (PostgreSQL)", () => {
  let handle: DatabaseHandle;
  let root: string;
  let service: PetService;
  let repo: DrizzlePetRepository;
  /** What the adoptions module would answer. */
  let activity: AdoptionActivity = "none";
  /** `user:organization` → permissions. The real policy is tested in modules/organizations and apps/api. */
  const grants = new Map<string, OrganizationPermission[]>();
  const all: OrganizationPermission[] = ["pets:view", "pets:create", "pets:update", "pets:delete", "pets:view-health-notes", "pets:update-health-notes"];

  beforeAll(async () => {
    handle = createDatabase(testDb as DatabaseConfig);
    root = await mkdtemp(join(tmpdir(), "wasiyuq-pets-"));
    repo = new DrizzlePetRepository(handle.db, { activityOf: () => Promise.resolve(activity) });
    service = new PetService(repo, new LocalImageStorage(root), new BunImageResizer(), {
      async authorize(userId, organizationId, permission) {
        if (!grants.get(`${userId}:${organizationId}`)?.includes(permission)) throw new Denied();
      },
    });
  });
  afterEach(() => void (activity = "none"));
  afterAll(async () => {
    await handle?.close();
    if (root) await rm(root, { recursive: true, force: true });
  });

  const newOrg = async (values: Partial<typeof organizations.$inferInsert> = {}) => {
    const [row] = await handle.db.insert(organizations).values({ name: "Refugio", slug: `pets-${run}-${++seq}`, ...values }).returning();
    return row.id;
  };
  const member = async (organizationId: string, permissions = all) => {
    const [{ id: userId }] = await handle.db.insert(users).values({ name: "Persona", email: `pets-${run}-${++seq}@example.test` }).returning({ id: users.id });
    grants.set(`${userId}:${organizationId}`, permissions);
    return userId;
  };
  const setup = async () => {
    const org = await newOrg();
    return { org, user: await member(org) };
  };
  const input = (values: Partial<PetInput> = {}) => ({ name: `Luna ${run} ${++seq}`, species: "dog", size: "medium", status: "available", ...values }) as const;

  /** What an anonymous visitor gets for a photo address. */
  const showImage = async (imageId: string, width?: 160 | 480 | 960) => service.readImage(await service.getPublishedImage(imageId), width);
  /** The full public page; fails if the pet is reserved. */
  const fullPage = async (reference: string) => {
    const pet = await service.getPublished(reference);
    if (pet.status === "withheld") throw new Error("reserved");
    return pet;
  };

  test("creates, reads, updates and soft-deletes a pet", async () => {
    const { org, user } = await setup();
    const created = await service.create(user, org, input({ ageMonths: 5, breed: "Mestizo" }));
    expect(created).toMatchObject({ organizationId: org, status: "available", ageYears: 0, ageMonths: 5, gender: null, images: [] });
    expect(await service.get(user, org, created.id)).toEqual(created);

    const updated = await service.update(user, org, created.id, { color: "Negro", ageYears: 1 });
    expect(updated).toMatchObject({ color: "Negro", breed: "Mestizo", ageYears: 1, ageMonths: 5, slug: created.slug });
    expect(await service.update(user, org, created.id, { ageYears: null, ageMonths: null })).toMatchObject({ ageYears: null, ageMonths: null });

    await service.remove(user, org, created.id);
    expect(await failure(service.get(user, org, created.id))).toBe("NOT_FOUND");
    expect(await failure(service.getPublished(created.slug))).toBe("NOT_FOUND");
    expect(await failure(service.remove(user, org, created.id))).toBe("NOT_FOUND");
    const [row] = await handle.db.select().from(pets).where(eq(pets.id, created.id));
    expect(row.deletedAt).toBeInstanceOf(Date);
  });

  test("slugs: derived from the name, unique across organizations and deleted pets, regenerated on rename", async () => {
    const a = await setup();
    const b = await setup();
    const name = `Ñusta ${run}`;
    const first = await service.create(a.user, a.org, input({ name }));
    expect(first.slug).toBe(`nusta-${run}`);
    await service.remove(a.user, a.org, first.id);
    const second = await service.create(b.user, b.org, input({ name }));
    expect(second.slug).toBe(`nusta-${run}-1`);

    expect((await service.update(b.user, b.org, second.id, { name, color: "Gris" })).slug).toBe(second.slug);
    expect((await service.update(b.user, b.org, second.id, { name: `Killa ${run}` })).slug).toBe(`killa-${run}`);
    expect((await service.update(b.user, b.org, second.id, { slug: `propio-${run}` })).slug).toBe(`propio-${run}`);
    expect(await failure(service.create(a.user, a.org, input({ slug: `propio-${run}` })))).toBe("CONFLICT:slug_taken");
    expect((await service.create(a.user, a.org, input({ name: "🐾" }))).slug).toStartWith("mascota");
  });

  /** Take a pet to a status that only the adoption workflow reaches. */
  const force = (id: string, status: "in_process" | "adopted") => handle.db.update(pets).set({ status }).where(eq(pets.id, id));
  const eventsOf = async (id: string) =>
    (await handle.db.select().from(petEvents).where(eq(petEvents.petId, id)).orderBy(petEvents.createdAt)).map((event) => [event.action, event.actorId]);

  test("deleting needs proof that no adoption depends on the pet", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const refused = async () => failure(service.remove(user, org, pet.id));
    // Without the adoptions module.
    activity = await adoptionsUnavailable.activityOf(pet.id, handle.db as unknown as Transaction);
    expect(await refused()).toBe("CONFLICT:delete_unverified");
    activity = "active";
    expect(await refused()).toBe("CONFLICT:delete_active_adoption");
    activity = "none";
    await force(pet.id, "in_process");
    expect(await refused()).toBe("CONFLICT:delete_active_adoption");
    await force(pet.id, "adopted");
    expect(await refused()).toBe("CONFLICT:delete_adopted");
    expect(await eventsOf(pet.id)).toEqual([]);
    expect((await service.get(user, org, pet.id)).status).toBe("adopted");
  });

  test("the pet stays locked from the adoption check to the change", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    let waiting: Promise<unknown> | undefined;
    let finished = false;
    const racing = new DrizzlePetRepository(handle.db, {
      activityOf: async () => {
        // Someone else wants the same pet right after the check.
        waiting = handle.db.transaction((tx) => new PetAdoptionGateway().lock(tx, pet.id)).then((locked) => ((finished = true), locked));
        await Bun.sleep(80);
        expect(finished).toBe(false);
        return "none";
      },
    });
    expect(await racing.archive(org, pet.id, user, () => "withheld")).toBe(true);
    expect(await waiting).toMatchObject({ status: "withheld", active: false });
  });

  test("archiving hides and freezes a pet without losing anything; restoring never republishes it", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input({ healthSummary: "Vacunas al día" }));
    const image = await service.addImage(user, org, pet.id, jpeg);
    const other = await service.addImage(user, org, pet.id, jpeg);
    await service.updateHealthNotes(user, org, pet.id, "Interno");
    activity = "unknown"; // Archiving loses nothing, so it does not need the adoptions module.
    const archived = await service.archive(user, org, pet.id);
    expect(archived).toMatchObject({ status: "withheld", archive: { by: "Persona", at: expect.any(Date) } });
    expect(await service.archive(user, org, pet.id)).toEqual(archived);

    for (const reference of [pet.slug, pet.id]) expect(await failure(service.getPublished(reference))).toBe("NOT_FOUND");
    for (const { id } of [image, other]) expect(await failure(service.getPublishedImage(id))).toBe("NOT_FOUND");
    expect((await service.searchCatalog({ ...page, search: pet.name })).total).toBe(0);
    const listing = await service.list(user, org, page);
    expect([listing.total, listing.statusCounts.withheld, listing.archivedCount]).toEqual([0, 0, 1]);
    expect((await service.list(user, org, { ...page, archived: true })).pets).toEqual([archived]);
    expect(await service.getHealthNotes(user, org, pet.id)).toBe("Interno");
    expect((await service.getImage(user, org, pet.id, other.id)).id).toBe(other.id);

    const changes = [
      service.update(user, org, pet.id, { color: "Negro" }),
      service.changeStatus(user, org, pet.id, "available"),
      service.updateHealthNotes(user, org, pet.id, "x"),
      service.addImage(user, org, pet.id, jpeg),
      service.removeImage(user, org, pet.id, image.id),
      service.reorderImages(user, org, pet.id, [other.id, image.id]),
    ];
    expect(await Promise.all(changes.map(failure))).toEqual(Array(6).fill("CONFLICT:archived"));
    // The database itself refuses an archived pet that is available.
    expect(await handle.db.update(pets).set({ status: "available" }).where(eq(pets.id, pet.id)).then(() => "ok", () => "refused")).toBe("refused");
    // Its address stays taken.
    expect(await failure(service.create(user, org, input({ slug: pet.slug })))).toBe("CONFLICT:slug_taken");

    const restored = await service.restore(user, org, pet.id);
    expect(restored).toMatchObject({ status: "withheld", archive: null, slug: pet.slug, healthSummary: "Vacunas al día", images: [{ id: image.id }, { id: other.id }] });
    expect((await service.getPublished(pet.slug)).status).toBe("withheld");
    await service.restore(user, org, pet.id);
    expect(await eventsOf(pet.id)).toEqual([["archived", user], ["restored", user]]);
  });

  test("adopted pets can be archived and stay adopted; open adoptions prevent it", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    activity = "active";
    expect(await failure(service.archive(user, org, pet.id))).toBe("CONFLICT:archive_active_adoption");
    activity = "none";
    await force(pet.id, "in_process");
    expect(await failure(service.archive(user, org, pet.id))).toBe("CONFLICT:archive_active_adoption");
    await force(pet.id, "adopted");
    expect((await service.archive(user, org, pet.id)).status).toBe("adopted");
    expect((await service.restore(user, org, pet.id)).status).toBe("adopted");
  });

  test("only who may delete pets can archive and restore them, and only in their organization", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const editor = await member(org, ["pets:view", "pets:create", "pets:update"]);
    const outsider = await setup();
    for (const action of ["archive", "restore"] as const) {
      expect(await failure(service[action](editor, org, pet.id))).toBe("DENIED");
      expect(await failure(service[action](outsider.user, org, pet.id))).toBe("DENIED");
      expect(await failure(service[action](outsider.user, outsider.org, pet.id))).toBe("NOT_FOUND");
    }
    expect((await service.get(user, org, pet.id)).archive).toBeNull();
  });

  test("history survives the account that made it", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    await service.archive(user, org, pet.id);
    await handle.db.delete(users).where(eq(users.id, user));
    expect((await repo.find(org, pet.id))?.archive).toEqual({ at: expect.any(Date), by: null });
    expect(await eventsOf(pet.id)).toEqual([["archived", null]]);
  });

  test("links survive any number of renames, also going back to an old name", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input({ name: `Uno ${run}` }));
    const names = ["Dos", "Tres", "Uno", "Dos"].map((name) => `${name} ${run}`);
    const slugs = [pet.slug];
    for (const name of names) slugs.push((await service.update(user, org, pet.id, { name })).slug);
    // Taking an own name back reuses its address instead of numbering it.
    expect(slugs).toEqual(["uno", "dos", "tres", "uno", "dos"].map((base) => `${base}-${run}`));
    for (const reference of [...slugs, pet.id]) {
      expect(await service.getPublished(reference)).toMatchObject({ id: pet.id, slug: `dos-${run}` });
    }
  });

  test("an address is never reused by another pet, even if its owner was renamed or deleted", async () => {
    const [a, b] = [await setup(), await setup()];
    const pet = await service.create(a.user, a.org, input({ name: `Reserva ${run}` }));
    await service.update(a.user, a.org, pet.id, { name: `Otra ${run}` });
    const taken = `reserva-${run}`;
    expect((await service.create(b.user, b.org, input({ name: `Reserva ${run}` }))).slug).toBe(`${taken}-1`);
    expect(await failure(service.create(b.user, b.org, input({ slug: taken })))).toBe("CONFLICT:slug_taken");
    const other = await service.create(b.user, b.org, input());
    expect(await failure(service.update(b.user, b.org, other.id, { slug: taken, color: "Gris" }))).toBe("CONFLICT:slug_taken");
    // The rejected change left nothing behind.
    expect(await service.get(b.user, b.org, other.id)).toMatchObject({ slug: other.slug, color: null });
    await handle.db.update(pets).set({ deletedAt: new Date() }).where(eq(pets.id, pet.id));
    expect(await failure(service.create(b.user, b.org, input({ slug: taken })))).toBe("CONFLICT:slug_taken");
    expect(await failure(service.getPublished(taken))).toBe("NOT_FOUND");
    // Nor can a name imitate another pet's permanent id.
    expect((await service.create(b.user, b.org, input({ name: crypto.randomUUID() }))).slug).toStartWith("mascota");
  });

  test("two pets renamed to the same name at once get different addresses", async () => {
    const { org, user } = await setup();
    const created = await Promise.all(Array.from({ length: 4 }, () => service.create(user, org, input())));
    const renamed = await Promise.all(created.map((pet) => service.update(user, org, pet.id, { name: `Carrera ${run}` })));
    expect(new Set(renamed.map((pet) => pet.slug)).size).toBe(4);
  });

  test("concurrent pets with the same name all get different slugs", async () => {
    const { org, user } = await setup();
    const created = await Promise.all(Array.from({ length: 4 }, () => service.create(user, org, input({ name: `Gemelo ${run}` }))));
    expect(new Set(created.map((pet) => pet.slug)).size).toBe(4);
  });

  test("publication can be paused and resumed; adoption statuses are out of reach", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const listed = async () => (await service.searchCatalog({ ...page, search: pet.name })).pets.length;
    expect(await listed()).toBe(1);
    expect((await service.changeStatus(user, org, pet.id, "withheld")).status).toBe("withheld");
    expect((await service.changeStatus(user, org, pet.id, "withheld")).status).toBe("withheld");
    expect(await listed()).toBe(0);
    // Still reachable by link, reduced to what identifies it.
    expect(await service.getPublished(pet.slug)).toEqual({ slug: pet.slug, name: pet.name, species: pet.species, status: "withheld", cover: null });
    await service.changeStatus(user, org, pet.id, "available");

    expect(await repo.changeStatus(org, pet.id, "available", "in_process")).toBe(true);
    expect(await failure(service.changeStatus(user, org, pet.id, "available"))).toBe("CONFLICT:invalid_transition:in_process->available");
    // Compare-and-set: a stale status never overwrites a newer one.
    expect(await repo.changeStatus(org, pet.id, "available", "withheld")).toBe(false);
  });

  test("another organization can neither read nor change a pet, even with full permissions in its own", async () => {
    const owner = await setup();
    const other = await setup();
    const pet = await service.create(owner.user, owner.org, input());
    const image = await service.addImage(owner.user, owner.org, pet.id, jpeg);

    // Through its own organization, a foreign pet id does not exist.
    const attempts = (user: string, org: string) => [
      service.get(user, org, pet.id),
      service.update(user, org, pet.id, { name: "Robado" }),
      service.changeStatus(user, org, pet.id, "withheld"),
      service.remove(user, org, pet.id),
      service.addImage(user, org, pet.id, jpeg),
      service.removeImage(user, org, pet.id, image.id),
      service.reorderImages(user, org, pet.id, [image.id]),
    ];
    for (const result of await Promise.all(attempts(other.user, other.org).map(failure))) expect(result).toBe("NOT_FOUND");
    // Through the owner's organization, it is not authorized.
    for (const result of await Promise.all(attempts(other.user, owner.org).map(failure))) expect(result).toBe("DENIED");
    expect((await service.list(other.user, other.org, page)).total).toBe(0);
    expect(await failure(service.list(other.user, owner.org, page))).toBe("DENIED");
    expect(await service.get(owner.user, owner.org, pet.id)).toEqual({ ...pet, images: [image] });
  });

  test("each operation requires its own permission", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const viewer = await member(org, ["pets:view"]);
    expect(await failure(service.get(viewer, org, pet.id))).toBe("ok");
    expect(await failure(service.create(viewer, org, input()))).toBe("DENIED");
    expect(await failure(service.update(viewer, org, pet.id, { color: "x" }))).toBe("DENIED");
    expect(await failure(service.changeStatus(viewer, org, pet.id, "withheld"))).toBe("DENIED");
    expect(await failure(service.addImage(viewer, org, pet.id, jpeg))).toBe("DENIED");
    expect(await failure(service.remove(viewer, org, pet.id))).toBe("DENIED");
    expect(await failure(service.get(await member(org, ["pets:update"]), org, pet.id))).toBe("DENIED");
  });

  test("gallery: append, reorder, read and delete images together with their files", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const a = await service.addImage(user, org, pet.id, jpeg);
    const b = await service.addImage(user, org, pet.id, png);
    expect(a).toMatchObject({ contentType: "image/jpeg", width: 3, height: 2, byteSize: jpeg.length });
    const files = () => readdir(join(root, "pets", pet.id));
    expect(await files()).toHaveLength(2);

    expect(await failure(service.reorderImages(user, org, pet.id, [b.id]))).toBe("VALIDATION_FAILED:image_set_mismatch");
    expect((await service.reorderImages(user, org, pet.id, [b.id, a.id])).images.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(new Uint8Array((await showImage(a.id)).bytes)).toEqual(jpeg);

    await service.removeImage(user, org, pet.id, a.id);
    expect(await files()).toHaveLength(1);
    expect(await failure(showImage(a.id))).toBe("NOT_FOUND");
    expect(await failure(service.removeImage(user, org, pet.id, a.id))).toBe("NOT_FOUND");

    // Images disappear from public view with the pet, but the files are retained (soft delete).
    await service.remove(user, org, pet.id);
    expect(await failure(showImage(b.id))).toBe("NOT_FOUND");
    expect(await files()).toHaveLength(1);
  });

  test("gallery: smaller copies are created once, and removed with the photo", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const large = await new Bun.Image(jpeg).resize(1000, 700).jpeg().bytes();
    const photo = await service.addImage(user, org, pet.id, large);
    const files = () => readdir(join(root, "pets", pet.id));

    const copies = await Promise.all([1, 2, 3, 4].map(() => showImage(photo.id, 480)));
    for (const { contentType, bytes } of copies) {
      expect(contentType).toBe("image/webp");
      expect(await new Bun.Image(bytes).metadata()).toMatchObject({ width: 480, height: 336 });
    }
    expect((await files()).filter((name) => name.endsWith(".w480.webp"))).toHaveLength(1);
    expect(await files()).toHaveLength(2);

    // Never enlarged: a 3 px photo is served as it is.
    const tiny = await service.addImage(user, org, pet.id, png);
    expect(await showImage(tiny.id, 160)).toEqual({ contentType: "image/png", bytes: expect.anything() });
    expect(await files()).toHaveLength(3);

    await service.removeImage(user, org, pet.id, photo.id);
    expect(await files()).toHaveLength(1);
    expect(await failure(showImage(photo.id, 480))).toBe("NOT_FOUND");
  });

  test("gallery: invalid files are rejected and concurrent uploads cannot exceed the limit", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    expect(await failure(service.addImage(user, org, pet.id, new TextEncoder().encode("<svg/>")))).toBe("UNSUPPORTED_MEDIA_TYPE:invalid_image");
    expect(await failure(service.addImage(user, org, pet.id, new Uint8Array(5 * 1024 * 1024 + 1)))).toBe("PAYLOAD_TOO_LARGE:image_too_large");
    const results = await Promise.all(Array.from({ length: PET_MAX_IMAGES + 3 }, () => failure(service.addImage(user, org, pet.id, jpeg))));
    expect(results.filter((r) => r === "ok")).toHaveLength(PET_MAX_IMAGES);
    expect(results.filter((r) => r === "CONFLICT:image_limit")).toHaveLength(3);
    // Rejected uploads leave no files behind.
    expect(await readdir(join(root, "pets", pet.id))).toHaveLength(PET_MAX_IMAGES);
  });

  test("catalog: filters, search, order and pagination", async () => {
    const { org, user } = await setup();
    const tag = `cat${run}`;
    const make = (name: string, values: Partial<PetInput>) => service.create(user, org, input({ name: `${name} ${tag}`, ...values }));
    const nina = await make("Nina", { species: "cat", size: "small", gender: "female" });
    const max = await make("Max", { species: "dog", size: "large", gender: "male" });
    const breed = await service.create(user, org, input({ name: "Sin etiqueta", breed: `Mestizo 100% ${tag}` }));
    const ids = async (filters: object) => (await service.searchCatalog({ ...page, search: tag, ...filters })).pets.map((pet) => pet.id);

    expect(await ids({})).toEqual([breed.id, max.id, nina.id]);
    expect(await ids({ sort: "oldest" })).toEqual([nina.id, max.id, breed.id]);
    expect(await ids({ species: "cat" })).toEqual([nina.id]);
    expect(await ids({ size: "large", gender: "male" })).toEqual([max.id]);
    expect(await ids({ search: tag.toUpperCase() })).toHaveLength(3);
    // LIKE wildcards are literal text.
    expect(await ids({ search: `100% ${tag}` })).toEqual([breed.id]);
    expect(await ids({ search: `___ ${tag}` })).toEqual([]);

    const second = await service.searchCatalog({ search: tag, sort: "recent", page: 2, perPage: 2 });
    expect(second).toMatchObject({ total: 3, pets: [{ id: nina.id }] });
    // Species counters answer "how many would I see if I chose this one?": they follow every other filter.
    const counts = async (filters: object) => (await service.searchCatalog({ ...page, search: tag, ...filters })).speciesCounts;
    expect(await counts({ species: "cat" })).toMatchObject({ cat: 1, dog: 2, bird: 0 });
    expect(await counts({ size: "large", gender: "male" })).toMatchObject({ cat: 0, dog: 1 });

    await service.changeStatus(user, org, max.id, "withheld");
    const managed = await service.list(user, org, { ...page, status: "withheld" });
    expect(managed.pets.map((pet) => pet.id)).toEqual([max.id]);
    expect(managed.statusCounts).toEqual({ available: 2, in_process: 0, adopted: 0, withheld: 1 });
  });

  test("archived organizations vanish from public view; personal spaces never reveal their owner", async () => {
    const { org, user } = await setup();
    const pet = await service.create(user, org, input());
    const image = await service.addImage(user, org, pet.id, jpeg);
    expect((await fullPage(pet.slug)).publisher.name).toBe("Refugio");
    await handle.db.update(organizations).set({ archivedAt: new Date() }).where(eq(organizations.id, org));
    expect(await failure(service.getPublished(pet.slug))).toBe("NOT_FOUND");
    expect(await failure(showImage(image.id))).toBe("NOT_FOUND");
    expect((await service.searchCatalog({ ...page, search: pet.name })).total).toBe(0);

    const [person] = await handle.db.insert(users).values({ name: "Ana Quispe", email: `pets-${run}@example.test` }).returning();
    const personal = await newOrg({ kind: "personal", personalOwnerId: person.id, name: "Ana Quispe (personal)", phone: "+51999999999", city: "Cusco" });
    const own = await service.create(await member(personal), personal, input());
    const expected = { kind: "personal", name: "Particular", city: "Cusco", region: null, bio: null, website: null, phone: null } as const;
    expect((await fullPage(own.slug)).publisher).toEqual(expected);
    expect((await service.searchCatalog({ ...page, search: own.name })).pets[0].publisher).toEqual(expected);
  });
});

describe("LocalImageStorage", () => {
  test("keys cannot escape the storage root", async () => {
    const storage = new LocalImageStorage(join(tmpdir(), "wasiyuq-root"));
    await expect(storage.get("../secret")).rejects.toThrow("escapes");
    await expect(storage.put("/etc/x", new Uint8Array())).rejects.toThrow("escapes");
    expect(await storage.get("pets/missing.jpg")).toBeNull();
  });
});
