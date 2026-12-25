import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { organizations } from "./organizations";
import { pets } from "./pets";

/**
 * Adoption tables (owned by modules/adoptions).
 *
 * Retention: every reference is RESTRICT. Nothing removes an application implicitly, not even deleting the account of
 * the applicant: whoever builds that feature must first decide what happens to the adoptions of that person.
 */
export const adoptions = pgTable(
  "adoptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "restrict" }),
    /** The organization that decides: the owner of the pet when the application was sent. */
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    applicantId: uuid("applicant_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("pending"),
    /** Who or what ended it, when it ended without an adoption. */
    closure: text("closure"),
    // Answers of the application form: personal data, never sent outside the applicant and whoever decides.
    motivation: text("motivation").notNull(),
    whyThisPet: text("why_this_pet"),
    experienceWithPets: boolean("experience_with_pets").notNull(),
    housingType: text("housing_type").notNull(),
    housingOwnership: text("housing_ownership"),
    hasYard: boolean("has_yard").notNull(),
    familyComposition: text("family_composition").notNull(),
    hasChildren: boolean("has_children"),
    otherPets: text("other_pets"),
    hoursAlone: integer("hours_alone"),
    veterinaryPlan: text("veterinary_plan"),
    /** When the applicant accepted the responsible adoption commitment. */
    agreementAcceptedAt: timestamp("agreement_accepted_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // Whatever the application code does, one open application per person and pet, and one chosen adopter per pet.
    uniqueIndex("adoptions_open_unique").on(table.petId, table.applicantId).where(sql`${table.status} in ('pending', 'approved')`),
    uniqueIndex("adoptions_chosen_unique").on(table.petId).where(sql`${table.status} in ('approved', 'completed')`),
    index("adoptions_pet_idx").on(table.petId),
    index("adoptions_organization_created_idx").on(table.organizationId, table.createdAt),
    index("adoptions_applicant_created_idx").on(table.applicantId, table.createdAt),
    check("adoptions_status_valid", sql`${table.status} in ('pending', 'approved', 'completed', 'rejected', 'cancelled')`),
    check(
      "adoptions_closure_valid",
      sql`case ${table.status} when 'rejected' then ${table.closure} is not null and ${table.closure} in ('team', 'pet_adopted') when 'cancelled' then ${table.closure} is not null and ${table.closure} in ('team', 'applicant') else ${table.closure} is null end`,
    ),
    check("adoptions_housing_type_valid", sql`${table.housingType} in ('house', 'apartment', 'condo', 'other')`),
    check("adoptions_housing_ownership_valid", sql`${table.housingOwnership} in ('own', 'rent', 'other')`),
    check("adoptions_hours_alone_valid", sql`${table.hoursAlone} between 0 and 24`),
  ],
);

/** Every step of an application: who took it, when, and the internal note of the team. Append-only. */
export const adoptionEvents = pgTable(
  "adoption_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adoptionId: uuid("adoption_id")
      .notNull()
      .references(() => adoptions.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("adoption_events_adoption_idx").on(table.adoptionId, table.createdAt),
    check("adoption_events_action_valid", sql`${table.action} in ('submitted', 'approved', 'rejected', 'cancelled', 'withdrawn', 'completed', 'closed')`),
  ],
);
