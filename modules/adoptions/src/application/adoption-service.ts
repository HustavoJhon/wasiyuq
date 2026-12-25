import type { AdoptionAnswers, AdoptionCheck } from "@wasiyuq/validation";
import { adoptionNotFound, conflict, forbidden, petUnavailable } from "../domain/errors";
import { assertAcceptsApplications, assertCanBeChosen, nextOutcome, PET_ADOPTED, type Step } from "../domain/process";
import type {
  Adoption,
  AdoptionAuthorizer,
  AdoptionFilters,
  AdoptionNotice,
  AdoptionNotifier,
  AdoptionRepository,
  Applicant,
  PetDirectory,
  PetSummary,
} from "./ports";

const DECIDE = "adoptions:update-status";

/**
 * Adoption use cases. Applicants only reach their own applications; the team needs `adoptions:view` to follow them and
 * `adoptions:update-status` to read personal data and decide.
 */
export class AdoptionService<Image = unknown> {
  constructor(
    private readonly repo: AdoptionRepository,
    private readonly pets: PetDirectory<Image>,
    private readonly authorizer: AdoptionAuthorizer,
    private readonly notifier: AdoptionNotifier,
    private readonly onWarning: (message: string, error: unknown) => void = () => {},
  ) {}

  /** Whether this person could apply now. Only informative: `submit` decides again, with the pet locked. */
  async check(applicantId: string, petId: string): Promise<AdoptionCheck> {
    const pet = (await this.pets.summaries([petId])).get(petId);
    if (!pet?.published) throw petUnavailable();
    if (await this.decides(applicantId, pet.organizationId)) return { blocked: "own_team", adoptionId: null };
    const adoptionId = await this.repo.findOpen(applicantId, petId);
    if (adoptionId) return { blocked: "already_applied", adoptionId };
    return { blocked: pet.status === "available" ? null : "not_available", adoptionId: null };
  }

  async submit(applicantId: string, petId: string, answers: AdoptionAnswers): Promise<Adoption> {
    const pet = (await this.pets.summaries([petId])).get(petId);
    if (!pet) throw petUnavailable();
    if (await this.decides(applicantId, pet.organizationId)) {
      throw conflict("Formas parte del equipo que decide esta adopción, así que no puedes postular", "own_team");
    }
    const adoption = await this.repo.withPet(petId, async (session) => {
      if (!session.pet.active) throw petUnavailable();
      assertAcceptsApplications(session.pet.status);
      if (await session.hasOpen(applicantId)) throw conflict("Ya tienes una solicitud activa para esta mascota", "already_applied");
      return session.add(applicantId, answers);
    });
    if (!adoption) throw petUnavailable();
    await this.announce([{ ...noticeOf(adoption, pet.name), type: "submitted" }]);
    return adoption;
  }

  async listMine(applicantId: string, filters: AdoptionFilters) {
    const { adoptions, total } = await this.repo.listOfApplicant(applicantId, filters);
    return { adoptions: await this.withPets(adoptions), total };
  }

  async getMine(applicantId: string, adoptionId: string) {
    const adoption = await this.repo.findOfApplicant(applicantId, adoptionId);
    if (!adoption) throw adoptionNotFound();
    return (await this.withPets([adoption]))[0];
  }

  async withdraw(applicantId: string, adoptionId: string): Promise<void> {
    const adoption = await this.repo.findOfApplicant(applicantId, adoptionId);
    if (!adoption) throw adoptionNotFound();
    await this.take("withdraw", adoption, applicantId, null);
  }

  /** `applicant` is null when the member cannot decide: following the process does not require personal data. */
  async list(userId: string, organizationId: string, filters: AdoptionFilters) {
    await this.authorizer.authorize(userId, organizationId, "adoptions:view");
    const [{ adoptions, total, statusCounts }, decides] = await Promise.all([this.repo.listOfOrganization(organizationId, filters), this.decides(userId, organizationId)]);
    const visible = adoptions.map((adoption) => ({ ...adoption, applicant: decides ? adoption.applicant : null }));
    return { adoptions: await this.withPets<Adoption & { applicant: Applicant | null }>(visible), total, statusCounts };
  }

  async get(userId: string, organizationId: string, adoptionId: string) {
    const adoption = await this.forDecision(userId, organizationId, adoptionId);
    const [[withPet], history, approved] = await Promise.all([this.withPets([adoption]), this.repo.history(adoptionId), this.repo.hasApproved(adoption.petId)]);
    return { ...withPet, history, onHold: adoption.status === "pending" && approved };
  }

  async decide(userId: string, organizationId: string, adoptionId: string, step: Exclude<Step, "withdraw">, note: string | null): Promise<void> {
    await this.take(step, await this.forDecision(userId, organizationId, adoptionId), userId, note);
  }

  private async decides(userId: string, organizationId: string): Promise<boolean> {
    return (await this.authorizer.permissionsIn(userId, organizationId)).includes(DECIDE);
  }

  /** Nobody reads the internal notes about their own application nor decides on it, even if they joined the team later. */
  private async forDecision(userId: string, organizationId: string, adoptionId: string) {
    await this.authorizer.authorize(userId, organizationId, DECIDE);
    const adoption = await this.repo.findOfOrganization(organizationId, adoptionId);
    if (!adoption) throw adoptionNotFound();
    if (adoption.applicantId === userId) throw forbidden("Es tu propia solicitud: debe revisarla otra persona del equipo", "own_application");
    return adoption;
  }

  private async take(step: Step, { id, petId }: Adoption, actorId: string, note: string | null): Promise<void> {
    const notices = await this.repo.withPet(petId, async (session): Promise<AdoptionNotice[]> => {
      // Read again with the pet locked: someone may have decided meanwhile.
      const adoption = await session.find(id);
      if (!adoption) throw adoptionNotFound();
      const outcome = nextOutcome(step, adoption.status);
      if (step === "approve") assertCanBeChosen(session.pet.status);
      await session.advance(id, outcome, actorId, note);
      if (outcome.pet) await session.movePet(outcome.pet);
      const notice = noticeOf(adoption, session.pet.name);
      switch (step) {
        case "withdraw":
          return [{ ...notice, type: "withdrawn", wasApproved: adoption.status === "approved" }];
        case "complete": {
          const others = await session.otherOpen(id);
          for (const other of others) await session.advance(other.id, PET_ADOPTED, actorId);
          return [{ ...notice, type: "completed" }, ...others.map((other) => ({ ...noticeOf(other, session.pet.name), type: "closed" as const }))];
        }
        case "approve":
          return [{ ...notice, type: "approved" }];
        case "reject":
          return [{ ...notice, type: "rejected" }];
        case "cancel":
          return [{ ...notice, type: "cancelled" }];
      }
    });
    if (!notices) throw adoptionNotFound();
    await this.announce(notices);
  }

  /** The decision is already saved: failing to announce it must not look like a failed decision. */
  private async announce(notices: AdoptionNotice[]): Promise<void> {
    for (const notice of notices) {
      await this.notifier.notify(notice).catch((error: unknown) => this.onWarning(`adoption notice not sent: ${notice.type}`, error));
    }
  }

  private async withPets<T extends Adoption>(adoptions: T[]): Promise<(T & { pet: PetSummary<Image> })[]> {
    const pets = await this.pets.summaries([...new Set(adoptions.map((adoption) => adoption.petId))]);
    // The foreign key guarantees that the pet exists.
    return adoptions.map((adoption) => ({ ...adoption, pet: pets.get(adoption.petId)! }));
  }
}

const noticeOf = ({ id, organizationId, applicantId }: Adoption, petName: string) => ({ adoptionId: id, organizationId, applicantId, petName });
