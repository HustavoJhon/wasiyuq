import { adoptionEvents, adoptions, users, type Database, type Transaction } from "@wasiyuq/db";
import { adoptionStatuses, type AdoptionAction, type AdoptionAnswers, type AdoptionClosure, type AdoptionStatus, type HousingOwnership, type HousingType } from "@wasiyuq/validation";
import { and, asc, count, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import type { Adoption, AdoptionFilters, AdoptionRepository, AdoptionSession, LockedPet, PetGateway, StatusCounts } from "../application/ports";
import { OPEN_STATUSES } from "../domain/process";

type AdoptionRow = typeof adoptions.$inferSelect;

const core = {
  id: adoptions.id,
  petId: adoptions.petId,
  organizationId: adoptions.organizationId,
  applicantId: adoptions.applicantId,
  status: adoptions.status,
  closure: adoptions.closure,
  createdAt: adoptions.createdAt,
  updatedAt: adoptions.updatedAt,
};
type CoreRow = Pick<AdoptionRow, keyof typeof core>;
const applicant = { name: users.name, email: users.email, whatsapp: users.whatsapp };

const toAdoption = (row: CoreRow): Adoption => ({
  id: row.id,
  petId: row.petId,
  organizationId: row.organizationId,
  applicantId: row.applicantId,
  status: row.status as AdoptionStatus,
  closure: row.closure as AdoptionClosure | null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});
const toAnswers = (row: AdoptionRow): AdoptionAnswers => ({
  motivation: row.motivation,
  whyThisPet: row.whyThisPet,
  experienceWithPets: row.experienceWithPets,
  housingType: row.housingType as HousingType,
  housingOwnership: row.housingOwnership as HousingOwnership | null,
  hasYard: row.hasYard,
  familyComposition: row.familyComposition,
  hasChildren: row.hasChildren,
  otherPets: row.otherPets,
  hoursAlone: row.hoursAlone,
  veterinaryPlan: row.veterinaryPlan,
});

const isOpen = inArray(adoptions.status, OPEN_STATUSES);
const newestFirst = [desc(adoptions.createdAt), desc(adoptions.id)];
const filtered = (owner: SQL, { status, petId }: Pick<AdoptionFilters, "status" | "petId">) =>
  and(owner, status && eq(adoptions.status, status), petId ? eq(adoptions.petId, petId) : undefined);

/** `users` is only read here, for the name and contact of the applicant and the names in the history. */
export class DrizzleAdoptionRepository<Locked extends LockedPet> implements AdoptionRepository {
  constructor(
    private readonly db: Database,
    private readonly pets: PetGateway<Locked>,
  ) {}

  async withPet<T>(petId: string, work: (session: AdoptionSession) => Promise<T>): Promise<T | null> {
    return this.db.transaction(async (tx) => {
      const pet = await this.pets.lock(tx, petId);
      return pet ? work(this.session(tx, pet)) : null;
    });
  }

  private session(tx: Transaction, pet: Locked): AdoptionSession {
    const record = (adoptionId: string, action: AdoptionAction, actorId: string, note: string | null = null) => tx.insert(adoptionEvents).values({ adoptionId, action, actorId, note });
    const ofPet = eq(adoptions.petId, pet.id);
    return {
      pet,
      async find(adoptionId) {
        const [row] = await tx.select(core).from(adoptions).where(and(ofPet, eq(adoptions.id, adoptionId)));
        return row ? toAdoption(row) : null;
      },
      async hasOpen(applicantId) {
        const rows = await tx.select({ id: adoptions.id }).from(adoptions).where(and(ofPet, isOpen, eq(adoptions.applicantId, applicantId))).limit(1);
        return rows.length > 0;
      },
      async otherOpen(adoptionId) {
        return (await tx.select(core).from(adoptions).where(and(ofPet, isOpen, ne(adoptions.id, adoptionId)))).map(toAdoption);
      },
      async add(applicantId, answers) {
        const [row] = await tx.insert(adoptions).values({ ...answers, petId: pet.id, organizationId: pet.organizationId, applicantId, agreementAcceptedAt: new Date() }).returning(core);
        await record(row.id, "submitted", applicantId);
        return toAdoption(row);
      },
      async advance(adoptionId, { status, closure, action }, actorId, note) {
        await tx.update(adoptions).set({ status, closure }).where(eq(adoptions.id, adoptionId));
        await record(adoptionId, action, actorId, note);
      },
      movePet: (to) => this.pets.move(tx, pet, to),
    };
  }

  async findOfApplicant(applicantId: string, adoptionId: string) {
    const [row] = await this.db.select().from(adoptions).where(and(eq(adoptions.id, adoptionId), eq(adoptions.applicantId, applicantId)));
    return row ? { ...toAdoption(row), answers: toAnswers(row) } : null;
  }

  async findOpen(applicantId: string, petId: string) {
    const [row] = await this.db.select({ id: adoptions.id }).from(adoptions).where(and(eq(adoptions.petId, petId), eq(adoptions.applicantId, applicantId), isOpen));
    return row?.id ?? null;
  }

  async listOfApplicant(applicantId: string, filters: AdoptionFilters) {
    const where = filtered(eq(adoptions.applicantId, applicantId), filters);
    const [rows, [totals]] = await Promise.all([
      this.db.select(core).from(adoptions).where(where).orderBy(...newestFirst).limit(filters.perPage).offset((filters.page - 1) * filters.perPage),
      this.db.select({ total: count() }).from(adoptions).where(where),
    ]);
    return { adoptions: rows.map(toAdoption), total: totals.total };
  }

  async findOfOrganization(organizationId: string, adoptionId: string) {
    const [row] = await this.db
      .select({ adoption: adoptions, applicant })
      .from(adoptions)
      .innerJoin(users, eq(users.id, adoptions.applicantId))
      .where(and(eq(adoptions.id, adoptionId), eq(adoptions.organizationId, organizationId)));
    return row ? { ...toAdoption(row.adoption), answers: toAnswers(row.adoption), applicant: row.applicant } : null;
  }

  async listOfOrganization(organizationId: string, filters: AdoptionFilters) {
    const owner = eq(adoptions.organizationId, organizationId);
    const [rows, perStatus] = await Promise.all([
      this.db
        .select({ adoption: core, applicant })
        .from(adoptions)
        .innerJoin(users, eq(users.id, adoptions.applicantId))
        .where(filtered(owner, filters))
        .orderBy(...newestFirst)
        .limit(filters.perPage)
        .offset((filters.page - 1) * filters.perPage),
      this.db.select({ status: adoptions.status, total: count() }).from(adoptions).where(filtered(owner, { petId: filters.petId })).groupBy(adoptions.status),
    ]);
    const statusCounts = Object.fromEntries(adoptionStatuses.map((status) => [status, 0])) as StatusCounts;
    for (const { status, total } of perStatus) statusCounts[status as AdoptionStatus] = total;
    const total = filters.status ? statusCounts[filters.status] : Object.values(statusCounts).reduce((sum, amount) => sum + amount, 0);
    return { adoptions: rows.map((row) => ({ ...toAdoption(row.adoption), applicant: row.applicant })), total, statusCounts };
  }

  async history(adoptionId: string) {
    const rows = await this.db
      .select({ action: adoptionEvents.action, note: adoptionEvents.note, at: adoptionEvents.createdAt, by: users.name })
      .from(adoptionEvents)
      .leftJoin(users, eq(users.id, adoptionEvents.actorId))
      .where(eq(adoptionEvents.adoptionId, adoptionId))
      .orderBy(asc(adoptionEvents.createdAt), asc(adoptionEvents.id));
    return rows.map((row) => ({ ...row, action: row.action as AdoptionAction }));
  }

  async hasApproved(petId: string) {
    const rows = await this.db.select({ id: adoptions.id }).from(adoptions).where(and(eq(adoptions.petId, petId), eq(adoptions.status, "approved"))).limit(1);
    return rows.length > 0;
  }
}
