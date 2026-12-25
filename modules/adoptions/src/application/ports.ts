import type { AdoptionAction, AdoptionAnswers, AdoptionClosure, AdoptionStatus, OrganizationPermission, PetSpecies, PetStatus } from "@wasiyuq/validation";
import type { Transaction } from "@wasiyuq/db";

export interface Adoption {
  id: string;
  petId: string;
  organizationId: string;
  applicantId: string;
  status: AdoptionStatus;
  closure: AdoptionClosure | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface Applicant {
  name: string;
  email: string;
  whatsapp: string | null;
}
export interface AdoptionEvent {
  action: AdoptionAction;
  /** null when that account no longer exists. */
  by: string | null;
  note: string | null;
  at: Date;
}
export interface AdoptionFilters {
  status?: AdoptionStatus;
  petId?: string;
  page: number;
  perPage: number;
}
export type StatusCounts = Record<AdoptionStatus, number>;

/** One pet, locked until the work ends, and its applications. Everything done here is saved together or not at all. */
export interface AdoptionSession {
  readonly pet: { name: string; status: PetStatus; /** Neither archived nor deleted, nor its organization. */ active: boolean };
  find(adoptionId: string): Promise<Adoption | null>;
  hasOpen(applicantId: string): Promise<boolean>;
  otherOpen(adoptionId: string): Promise<Adoption[]>;
  add(applicantId: string, answers: AdoptionAnswers): Promise<Adoption>;
  /** Change the status and record who did it. */
  advance(adoptionId: string, change: { status: AdoptionStatus; closure: AdoptionClosure | null; action: AdoptionAction }, actorId: string, note?: string | null): Promise<void>;
  movePet(to: PetStatus): Promise<void>;
}

export interface AdoptionRepository {
  /** null when there is no such pet. */
  withPet<T>(petId: string, work: (session: AdoptionSession) => Promise<T>): Promise<T | null>;
  findOfApplicant(applicantId: string, adoptionId: string): Promise<(Adoption & { answers: AdoptionAnswers }) | null>;
  /** The open application of this person for this pet. */
  findOpen(applicantId: string, petId: string): Promise<string | null>;
  listOfApplicant(applicantId: string, filters: AdoptionFilters): Promise<{ adoptions: Adoption[]; total: number }>;
  findOfOrganization(organizationId: string, adoptionId: string): Promise<(Adoption & { answers: AdoptionAnswers; applicant: Applicant }) | null>;
  listOfOrganization(organizationId: string, filters: AdoptionFilters): Promise<{ adoptions: (Adoption & { applicant: Applicant })[]; total: number; statusCounts: StatusCounts }>;
  history(adoptionId: string): Promise<AdoptionEvent[]>;
  hasApproved(petId: string): Promise<boolean>;
}

/** What this module needs from modules/pets to change a pet inside its own transaction. */
export interface PetGateway<Locked extends LockedPet = LockedPet> {
  lock(tx: Transaction, petId: string): Promise<Locked | null>;
  move(tx: Transaction, pet: Locked, to: PetStatus): Promise<void>;
}
export interface LockedPet {
  id: string;
  organizationId: string;
  name: string;
  status: PetStatus;
  active: boolean;
}

/** How a pet is shown next to an application, whatever its state. */
export interface PetSummary<Image = unknown> {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  species: PetSpecies;
  cover: Image | null;
  /** Whether it still has a public page. */
  published: boolean;
  status: PetStatus;
  /** Name that may be shown to the public. */
  publisher: string;
}
export interface PetDirectory<Image = unknown> {
  summaries(petIds: string[]): Promise<Map<string, PetSummary<Image>>>;
}

/** Organization-scoped permissions, implemented by modules/organizations. */
export interface AdoptionAuthorizer {
  /** Throws unless the user has the permission in that organization. */
  authorize(userId: string, organizationId: string, permission: OrganizationPermission): Promise<unknown>;
  permissionsIn(userId: string, organizationId: string): Promise<OrganizationPermission[]>;
}

interface Notice {
  adoptionId: string;
  organizationId: string;
  petName: string;
  applicantId: string;
}
/**
 * What happened, once it is saved. `completed` is where follow-ups will start when modules/follow-ups exists.
 */
export type AdoptionNotice = Notice &
  (
    | { type: "submitted" | "approved" | "rejected" | "cancelled" | "completed" | "closed" }
    /** `wasApproved`: the team was already counting on this person. */
    | { type: "withdrawn"; wasApproved: boolean }
  );
export interface AdoptionNotifier {
  notify(notice: AdoptionNotice): Promise<void>;
}
