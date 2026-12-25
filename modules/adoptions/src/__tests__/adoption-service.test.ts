/** Use cases against PostgreSQL (isolated test database, unique data per run), with the real pets module. */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  adoptionEvents,
  adoptions,
  assertMigrationTargetAllowed,
  checkDatabaseHealth,
  createDatabase,
  loadDatabaseConfig,
  organizations,
  pets,
  runMigrations,
  users,
  type DatabaseConfig,
  type DatabaseHandle,
} from "@wasiyuq/db";
import { BunImageResizer, DrizzlePetRepository, LocalImageStorage, PetAdoptionGateway, PetError, PetService } from "@wasiyuq/module-pets";
import type { AdoptionAnswers, OrganizationPermission, PetStatus } from "@wasiyuq/validation";
import { eq } from "drizzle-orm";
import { AdoptionService } from "../application/adoption-service";
import type { AdoptionNotice } from "../application/ports";
import { AdoptionError } from "../domain/errors";
import { DrizzleAdoptionRepository } from "../infrastructure/drizzle-adoption-repository";
import { openAdoptions } from "../infrastructure/open-adoptions";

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
const page = { page: 1, perPage: 20 };
const answers: AdoptionAnswers = {
  motivation: "Quiero darle un hogar. ".repeat(10).trim(),
  whyThisPet: null,
  experienceWithPets: true,
  housingType: "house",
  housingOwnership: "own",
  hasYard: true,
  familyComposition: "Dos adultos",
  hasChildren: false,
  otherPets: null,
  hoursAlone: 4,
  veterinaryPlan: null,
};

class Denied extends Error {}
async function outcome(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "ok";
  } catch (error) {
    if (error instanceof AdoptionError || error instanceof PetError) return error.reason ?? error.code;
    if (error instanceof Denied) return "DENIED";
    throw error;
  }
}

describe.skipIf(!testDb)("AdoptionService (PostgreSQL)", () => {
  let handle: DatabaseHandle;
  let service: AdoptionService;
  let petService: PetService;
  const grants = new Map<string, OrganizationPermission[]>();
  let notices: AdoptionNotice[] = [];
  let failNotices = false;
  const warnings: string[] = [];

  beforeAll(() => {
    handle = createDatabase(testDb as DatabaseConfig);
    const permissionsIn = (userId: string, organizationId: string) => Promise.resolve(grants.get(`${userId}:${organizationId}`) ?? []);
    const authorizer = {
      permissionsIn,
      authorize: async (userId: string, organizationId: string, permission: OrganizationPermission) => {
        if (!(await permissionsIn(userId, organizationId)).includes(permission)) throw new Denied();
      },
    };
    petService = new PetService(new DrizzlePetRepository(handle.db, openAdoptions), new LocalImageStorage("/nonexistent"), new BunImageResizer(), authorizer);
    service = new AdoptionService(
      new DrizzleAdoptionRepository(handle.db, new PetAdoptionGateway()),
      petService,
      authorizer,
      {
        notify: (notice) => {
          if (failNotices) return Promise.reject(new Error("mail down"));
          notices.push(notice);
          return Promise.resolve();
        },
      },
      (message) => warnings.push(message),
    );
  });
  beforeEach(() => {
    notices = [];
    failNotices = false;
  });
  afterAll(async () => handle?.close());

  const person = async (name = "Persona") => (await handle.db.insert(users).values({ name, email: `adoptions-${run}-${++seq}@example.test` }).returning())[0].id;
  async function shelter() {
    const [org] = await handle.db.insert(organizations).values({ name: "Refugio", slug: `adoptions-${run}-${++seq}` }).returning();
    const staff = await person("Coordinación");
    grants.set(`${staff}:${org.id}`, ["pets:view", "pets:update", "pets:delete", "adoptions:view", "adoptions:update-status"]);
    return { org: org.id, staff };
  }
  async function newPet(organizationId: string, status: PetStatus = "available") {
    const [pet] = await handle.db.insert(pets).values({ organizationId, name: "Luna", slug: `luna-${run}-${++seq}`, species: "dog", size: "small", status }).returning();
    return pet.id;
  }
  const petStatus = async (id: string) => (await handle.db.select({ status: pets.status }).from(pets).where(eq(pets.id, id)))[0].status;
  const statusOf = async (id: string) => {
    const [row] = await handle.db.select({ status: adoptions.status, closure: adoptions.closure }).from(adoptions).where(eq(adoptions.id, id));
    return row.closure ? `${row.status}:${row.closure}` : row.status;
  };
  const apply = async (petId: string, who?: string) => {
    const applicant = who ?? (await person());
    return { applicant, id: (await service.submit(applicant, petId, answers)).id };
  };

  test("a pet receives many applications; one is chosen, the rest wait and are closed at the handover", async () => {
    const { org, staff } = await shelter();
    const pet = await newPet(org);
    const [first, second, third] = [await apply(pet), await apply(pet), await apply(pet)];
    expect(await petStatus(pet)).toBe("available");
    expect(await outcome(service.submit(first.applicant, pet, answers))).toBe("already_applied");

    await service.decide(staff, org, second.id, "approve", "Visita hecha");
    expect(await petStatus(pet)).toBe("in_process");
    expect([await statusOf(first.id), await statusOf(second.id)]).toEqual(["pending", "approved"]);
    expect((await service.get(staff, org, first.id)).onHold).toBe(true);
    expect(await outcome(service.decide(staff, org, first.id, "approve", null))).toBe("already_chosen");
    expect(await outcome(service.submit(await person(), pet, answers))).toBe("pet_in_process");
    await service.decide(staff, org, third.id, "reject", null);

    await service.decide(staff, org, second.id, "complete", null);
    expect(await petStatus(pet)).toBe("adopted");
    expect([await statusOf(first.id), await statusOf(second.id), await statusOf(third.id)]).toEqual(["rejected:pet_adopted", "completed", "rejected:team"]);
    expect(notices.map((notice) => notice.type)).toEqual(["submitted", "submitted", "submitted", "approved", "rejected", "completed", "closed"]);
    expect((await service.get(staff, org, second.id)).history).toMatchObject([
      { action: "submitted", by: "Persona", note: null },
      { action: "approved", by: "Coordinación", note: "Visita hecha" },
      { action: "completed", by: "Coordinación" },
    ]);
    // Closed for good.
    for (const step of ["approve", "reject", "cancel", "complete"] as const) expect(await outcome(service.decide(staff, org, second.id, step, null))).toBe(`invalid_step:${step}:completed`);
    expect(await outcome(service.withdraw(second.applicant, second.id))).toBe("invalid_step:withdraw:completed");
  });

  test("when an approved adoption falls through the pet comes back reserved and someone waiting can be chosen", async () => {
    const { org, staff } = await shelter();
    const pet = await newPet(org);
    const [first, second] = [await apply(pet), await apply(pet)];
    await service.decide(staff, org, first.id, "approve", null);
    await service.withdraw(first.applicant, first.id);
    expect([await statusOf(first.id), await petStatus(pet), await statusOf(second.id)]).toEqual(["cancelled:applicant", "withheld", "pending"]);
    expect(notices.at(-1)).toMatchObject({ type: "withdrawn", wasApproved: true });

    await service.decide(staff, org, second.id, "approve", null);
    await service.decide(staff, org, second.id, "cancel", null);
    expect([await statusOf(second.id), await petStatus(pet)]).toEqual(["cancelled:team", "withheld"]);
    // The same person may try again once the pet is published.
    await handle.db.update(pets).set({ status: "available" }).where(eq(pets.id, pet));
    await apply(pet, first.applicant);
  });

  test("applications are refused for pets that are not published, and for whoever decides", async () => {
    const { org, staff } = await shelter();
    for (const status of ["withheld", "in_process", "adopted"] as const) expect(await outcome(service.submit(await person(), await newPet(org, status), answers))).toBe(`pet_${status}`);
    expect(await outcome(service.submit(await person(), crypto.randomUUID(), answers))).toBe("NOT_FOUND");
    const pet = await newPet(org);
    expect(await outcome(service.submit(staff, pet, answers))).toBe("own_team");
    await handle.db.update(organizations).set({ archivedAt: new Date() }).where(eq(organizations.id, org));
    expect(await outcome(service.submit(await person(), pet, answers))).toBe("NOT_FOUND");
  });

  test("nobody decides on their own application, even if they join the team later", async () => {
    const { org } = await shelter();
    const { applicant, id } = await apply(await newPet(org));
    grants.set(`${applicant}:${org}`, ["adoptions:view", "adoptions:update-status"]);
    expect(await outcome(service.get(applicant, org, id))).toBe("own_application");
    expect(await outcome(service.decide(applicant, org, id, "approve", null))).toBe("own_application");
    expect(await statusOf(id)).toBe("pending");
  });

  test("personal data needs the permission to decide; other people and organizations reach nothing", async () => {
    const { org, staff } = await shelter();
    const { applicant, id } = await apply(await newPet(org));
    const viewer = await person();
    grants.set(`${viewer}:${org}`, ["adoptions:view"]);
    expect(await service.list(viewer, org, page)).toMatchObject({ adoptions: [{ id, applicant: null, pet: { name: "Luna" } }], total: 1, statusCounts: { pending: 1, approved: 0 } });
    expect((await service.list(staff, org, page)).adoptions[0].applicant).toMatchObject({ name: "Persona" });
    expect(await outcome(service.get(viewer, org, id))).toBe("DENIED");
    expect(await outcome(service.decide(viewer, org, id, "reject", null))).toBe("DENIED");

    const other = await shelter();
    expect(await outcome(service.get(other.staff, org, id))).toBe("DENIED");
    expect(await outcome(service.get(other.staff, other.org, id))).toBe("NOT_FOUND");
    expect(await outcome(service.decide(other.staff, other.org, id, "approve", null))).toBe("NOT_FOUND");
    expect(await outcome(service.getMine(viewer, id))).toBe("NOT_FOUND");
    expect(await outcome(service.withdraw(viewer, id))).toBe("NOT_FOUND");
    expect((await service.listMine(applicant, page)).adoptions.map((adoption) => adoption.id)).toEqual([id]);
    expect((await service.listMine(viewer, page)).total).toBe(0);
  });

  test("simultaneous attempts: one approval, one application per person, one final decision", async () => {
    const { org, staff } = await shelter();
    const pet = await newPet(org);
    const eager = await person();
    const repeated = await Promise.all(Array.from({ length: 5 }, () => outcome(service.submit(eager, pet, answers))));
    expect(repeated.filter((result) => result === "ok")).toHaveLength(1);
    expect(new Set(repeated)).toEqual(new Set(["ok", "already_applied"]));

    const candidates = await Promise.all(Array.from({ length: 4 }, () => apply(pet)));
    const approvals = await Promise.all(candidates.map(({ id }) => outcome(service.decide(staff, org, id, "approve", null))));
    expect([...approvals].sort()).toEqual(["already_chosen", "already_chosen", "already_chosen", "ok"]);

    const chosen = candidates[approvals.indexOf("ok")];
    const [completed, withdrawn] = await Promise.all([outcome(service.decide(staff, org, chosen.id, "complete", null)), outcome(service.withdraw(chosen.applicant, chosen.id))]);
    expect([completed, withdrawn].filter((result) => result === "ok")).toHaveLength(1);
    expect(await petStatus(pet)).toBe(completed === "ok" ? "adopted" : "withheld");
    const events = await handle.db.select().from(adoptionEvents).where(eq(adoptionEvents.adoptionId, chosen.id));
    expect(events).toHaveLength(3);
  });

  test("a pet is never archived or deleted with an open application, also at the same moment", async () => {
    const { org, staff } = await shelter();
    const busy = await newPet(org);
    const { applicant, id } = await apply(busy);
    expect(await outcome(petService.archive(staff, org, busy))).toBe("archive_active_adoption");
    expect(await outcome(petService.remove(staff, org, busy))).toBe("delete_active_adoption");
    await service.withdraw(applicant, id);
    expect(await outcome(petService.remove(staff, org, busy))).toBe("ok");
    // The applicant keeps the record.
    expect(await service.getMine(applicant, id)).toMatchObject({ status: "cancelled", pet: { name: "Luna", published: false } });

    for (let i = 0; i < 8; i++) {
      const pet = await newPet(org);
      const [who, remove] = [await person(), i % 2 === 0];
      const [applied, withdrawn] = await Promise.all([outcome(service.submit(who, pet, answers)), outcome(remove ? petService.remove(staff, org, pet) : petService.archive(staff, org, pet))]);
      expect([applied, withdrawn].filter((result) => result === "ok")).toHaveLength(1);
    }
  });

  test("a notice that fails does not undo nor hide the decision", async () => {
    const { org, staff } = await shelter();
    const { id } = await apply(await newPet(org));
    failNotices = true;
    await service.decide(staff, org, id, "approve", null);
    expect(await statusOf(id)).toBe("approved");
    expect(warnings).toContain("adoption notice not sent: approved");
  });
});
