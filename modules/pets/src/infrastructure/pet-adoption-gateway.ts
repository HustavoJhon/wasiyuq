import { organizations, pets, type Transaction } from "@wasiyuq/db";
import type { PetStatus } from "@wasiyuq/validation";
import { eq } from "drizzle-orm";
import { assertTransition } from "../domain/status";

export interface AdoptablePet {
  id: string;
  organizationId: string;
  name: string;
  status: PetStatus;
  /** Neither the pet nor its organization is archived, and the pet is not deleted. */
  active: boolean;
}

/**
 * How modules/adoptions reads and moves a pet inside its own transaction. The pet row is the lock of the whole process:
 * always taken before touching its applications, so two decisions about the same pet happen one after the other.
 */
export class PetAdoptionGateway {
  async lock(tx: Transaction, petId: string): Promise<AdoptablePet | null> {
    const [pet] = await tx.select().from(pets).where(eq(pets.id, petId)).for("update");
    if (!pet) return null;
    // Shared: only waits for (and holds back) someone archiving the organization.
    const [organization] = await tx.select({ archivedAt: organizations.archivedAt }).from(organizations).where(eq(organizations.id, pet.organizationId)).for("share");
    return {
      id: pet.id,
      organizationId: pet.organizationId,
      name: pet.name,
      status: pet.status as PetStatus,
      active: !pet.deletedAt && !pet.archivedAt && organization.archivedAt === null,
    };
  }

  /** The pet must be locked by this transaction. */
  async move(tx: Transaction, pet: AdoptablePet, to: PetStatus): Promise<void> {
    assertTransition(pet.status, to, "adoption");
    await tx.update(pets).set({ status: to }).where(eq(pets.id, pet.id));
  }
}
