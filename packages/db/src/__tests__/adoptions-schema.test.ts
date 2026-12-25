/** Constraint tests for the adoptions schema on the isolated test database (unique per-run data, nothing truncated). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createDatabase, type DatabaseHandle } from "../client";
import { loadDatabaseConfig, type DatabaseConfig } from "../config";
import { checkDatabaseHealth } from "../health";
import { runMigrations } from "../migrate";
import { assertMigrationTargetAllowed } from "../safety";
import { adoptionEvents, adoptions, organizations, pets, users } from "../schema";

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

async function pgCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code ?? "unknown";
  }
}

describe.skipIf(!testConfig)("adoptions schema", () => {
  let handle: DatabaseHandle;
  let organizationId: string;
  let petId: string;

  beforeAll(async () => {
    await runMigrations(testConfig as DatabaseConfig);
    handle = createDatabase(testConfig as DatabaseConfig);
    [{ id: organizationId }] = await handle.db.insert(organizations).values({ name: "Org", slug: `adoption-org-${run}` }).returning();
    petId = await newPet();
  });
  afterAll(async () => handle?.close());

  const newPet = async () => (await handle.db.insert(pets).values({ organizationId, name: "Luna", slug: `adoption-${run}-${++seq}`, species: "dog", size: "small" }).returning())[0].id;
  const newUser = async () => (await handle.db.insert(users).values({ name: "Persona", email: `adoption-${run}-${++seq}@example.test` }).returning())[0].id;
  const add = async (values: Partial<typeof adoptions.$inferInsert> = {}) => {
    const applicantId = values.applicantId ?? (await newUser());
    const base = { petId, organizationId, motivation: "m", experienceWithPets: true, housingType: "house", hasYard: true, familyComposition: "f", agreementAcceptedAt: new Date() };
    const [row] = await handle.db.insert(adoptions).values({ ...base, ...values, applicantId }).returning();
    return row;
  };

  test("one open application per person and pet, one chosen adopter per pet", async () => {
    const pet = await newPet();
    const first = await add({ petId: pet });
    expect(await pgCode(add({ petId: pet, applicantId: first.applicantId }))).toBe("23505");
    await handle.db.update(adoptions).set({ status: "rejected", closure: "team" }).where(eq(adoptions.id, first.id));
    expect(await pgCode(add({ petId: pet, applicantId: first.applicantId, status: "approved" }))).toBe("ok");
    expect(await pgCode(add({ petId: pet, status: "approved" }))).toBe("23505");
    expect(await pgCode(add({ petId: pet, status: "completed" }))).toBe("23505");
    expect(await pgCode(add({ petId: pet }))).toBe("ok");
  });

  test("statuses, closures and answers are enforced", async () => {
    const invalid: Partial<typeof adoptions.$inferInsert>[] = [
      { status: "sold" }, { housingType: "castle" }, { housingOwnership: "x" }, { hoursAlone: 25 }, { closure: "team" },
      { status: "rejected" }, { status: "cancelled" }, { status: "rejected", closure: "applicant" }, { status: "cancelled", closure: "pet_adopted" },
    ];
    for (const values of invalid) expect([values, await pgCode(add({ petId: await newPet(), ...values }))]).toEqual([values, "23514"]);
  });

  test("nothing removes an application implicitly", async () => {
    const adoption = await add();
    await handle.db.insert(adoptionEvents).values({ adoptionId: adoption.id, action: "submitted", actorId: adoption.applicantId });
    expect(await pgCode(handle.db.delete(users).where(eq(users.id, adoption.applicantId)))).toBe("23503");
    expect(await pgCode(handle.db.delete(pets).where(eq(pets.id, petId)))).toBe("23503");
    expect(await pgCode(handle.db.delete(adoptions).where(eq(adoptions.id, adoption.id)))).toBe("23503");
  });
});
