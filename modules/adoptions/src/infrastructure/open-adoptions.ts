import { adoptions, type Transaction } from "@wasiyuq/db";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { OPEN_STATUSES } from "../domain/process";

/**
 * Answers modules/pets and modules/organizations before they withdraw something. They ask from the transaction that
 * holds the lock on the pet or the organization, so no application can be opened between the answer and the change.
 */
export const openAdoptions = {
  async activityOf(petId: string, tx: Transaction): Promise<"none" | "active"> {
    return (await exists(tx, eq(adoptions.petId, petId))) ? "active" : "none";
  },
  existIn: (organizationId: string, tx: Transaction): Promise<boolean> => exists(tx, eq(adoptions.organizationId, organizationId)),
};

async function exists(tx: Transaction, where: SQL): Promise<boolean> {
  const rows = await tx.select({ id: adoptions.id }).from(adoptions).where(and(where, inArray(adoptions.status, OPEN_STATUSES))).limit(1);
  return rows.length > 0;
}
