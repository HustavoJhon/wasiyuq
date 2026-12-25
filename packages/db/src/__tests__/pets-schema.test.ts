/** Constraint tests for the pets schema on the isolated test database (unique per-run data, nothing truncated). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createDatabase, type DatabaseHandle } from "../client";
import { loadDatabaseConfig, type DatabaseConfig } from "../config";
import { checkDatabaseHealth } from "../health";
import { runMigrations } from "../migrate";
import { assertMigrationTargetAllowed } from "../safety";
import { organizations, petImages, pets } from "../schema";

async function resolveTestConfig(): Promise<DatabaseConfig | null> {
  if (!process.env.TEST_DATABASE_URL) return null;
  const config = loadDatabaseConfig("test");
  assertMigrationTargetAllowed(config);
  const probe = createDatabase({ ...config, connectTimeoutSeconds: 2 });
  const health = await checkDatabaseHealth(probe, 3000);
  await probe.close();
  return health.status === "up" ? config : null;
}

const testConfig = await resolveTestConfig();
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let seq = 0;
const unique = (prefix: string) => `${prefix}-${run}-${++seq}`;

async function pgCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code ?? "unknown";
  }
}

describe.skipIf(!testConfig)("pets schema", () => {
  let handle: DatabaseHandle;
  let organizationId: string;

  beforeAll(async () => {
    await runMigrations(testConfig as DatabaseConfig);
    handle = createDatabase(testConfig as DatabaseConfig);
    const [org] = await handle.db.insert(organizations).values({ name: "Org", slug: unique("org") }).returning();
    organizationId = org!.id;
  });
  afterAll(async () => handle?.close());

  const newPet = async (overrides: Partial<typeof pets.$inferInsert> = {}) => {
    const [row] = await handle.db
      .insert(pets)
      .values({ organizationId, name: "Luna", slug: unique("luna"), species: "dog", size: "small", ...overrides })
      .returning();
    return row!;
  };

  test("defaults to available and keeps optional data null", async () => {
    expect(await newPet()).toMatchObject({ status: "available", breed: null, ageYears: null, ageMonths: null, gender: null, deletedAt: null });
  });

  test("slugs stay unique even after a soft delete", async () => {
    const pet = await newPet({ deletedAt: new Date() });
    expect(await pgCode(newPet({ slug: pet.slug }))).toBe("23505");
    expect(await pgCode(newPet({ slug: "Bad Slug" }))).toBe("23514");
  });

  test("enumerations, name and age are enforced", async () => {
    const invalid: Partial<typeof pets.$inferInsert>[] = [
      { species: "dragon" }, { size: "huge" }, { status: "sold" }, { gender: "x" }, { name: "  " },
      { ageYears: 51, ageMonths: 0 }, { ageYears: 1, ageMonths: 12 }, { ageYears: 1 }, { ageMonths: 3 },
    ];
    for (const values of invalid) expect([values, await pgCode(newPet(values))]).toEqual([values, "23514"]);
    expect(await pgCode(newPet({ ageYears: 0, ageMonths: 3 }))).toBe("ok");
  });

  test("an organization with pets cannot be hard-deleted, nor a pet with images", async () => {
    const pet = await newPet();
    expect(await pgCode(handle.db.delete(organizations).where(eq(organizations.id, organizationId)))).toBe("23503");
    const image = { petId: pet.id, storageKey: unique("key"), contentType: "image/webp", byteSize: 1, width: 1, height: 1, position: 0 };
    expect(await pgCode(handle.db.insert(petImages).values(image))).toBe("ok");
    expect(await pgCode(handle.db.insert(petImages).values(image))).toBe("23505");
    expect(await pgCode(handle.db.insert(petImages).values({ ...image, storageKey: unique("key"), contentType: "image/svg+xml" }))).toBe("23514");
    expect(await pgCode(handle.db.delete(pets).where(eq(pets.id, pet.id)))).toBe("23503");
  });
});
