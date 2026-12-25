import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";

/**
 * Pet tables (owned by modules/pets).
 *
 * Retention: pets are soft-deleted (`deleted_at`), like the legacy model. Organizations are referenced with RESTRICT
 * so pet history can never disappear with an organization row.
 */
export const pets = pgTable(
  "pets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    /** Current public URL key. Every slug a pet has had, this one included, stays reserved in `pet_slugs`. */
    slug: text("slug").notNull(),
    species: text("species").notNull(),
    breed: text("breed"),
    /** Both null when the age is unknown. */
    ageYears: integer("age_years"),
    ageMonths: integer("age_months"),
    gender: text("gender"),
    size: text("size").notNull(),
    color: text("color"),
    description: text("description"),
    /** Public: shown on the pet page. */
    healthSummary: text("health_summary"),
    /** INTERNAL health notes. Never selected for public reads; members need `pets:view-health-notes`. */
    medicalNotes: text("medical_notes"),
    status: text("status").notNull().default("available"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("pets_slug_unique").on(table.slug),
    index("pets_organization_created_idx").on(table.organizationId, table.createdAt),
    index("pets_catalog_idx").on(table.status, table.createdAt).where(sql`${table.deletedAt} is null`),
    check("pets_slug_format", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check("pets_name_not_blank", sql`length(btrim(${table.name})) > 0`),
    check("pets_species_valid", sql`${table.species} in ('dog', 'cat', 'rabbit', 'bird', 'other')`),
    check("pets_gender_valid", sql`${table.gender} in ('male', 'female')`),
    check("pets_size_valid", sql`${table.size} in ('small', 'medium', 'large')`),
    check("pets_status_valid", sql`${table.status} in ('available', 'in_process', 'adopted', 'withheld')`),
    check(
      "pets_age_valid",
      sql`(${table.ageYears} is null and ${table.ageMonths} is null) or (${table.ageYears} is not null and ${table.ageMonths} is not null and ${table.ageYears} between 0 and 50 and ${table.ageMonths} between 0 and 11)`,
    ),
  ],
);

/**
 * Every slug ever given to a pet, so shared links survive a rename. The primary key guarantees that a slug belongs to
 * one pet forever, even after that pet is archived or deleted. Rows are only ever added.
 */
export const petSlugs = pgTable(
  "pet_slugs",
  {
    slug: text("slug").primaryKey(),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("pet_slugs_pet_idx").on(table.petId), check("pet_slugs_format", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`)],
);

/** Image references and metadata. The bytes live in object storage under `storage_key`. */
export const petImages = pgTable(
  "pet_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "restrict" }),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    /** Gallery order; the lowest position is the cover. */
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("pet_images_storage_key_unique").on(table.storageKey),
    index("pet_images_pet_position_idx").on(table.petId, table.position),
    check("pet_images_content_type_valid", sql`${table.contentType} in ('image/jpeg', 'image/png', 'image/webp')`),
    check("pet_images_dimensions_valid", sql`${table.byteSize} > 0 and ${table.width} > 0 and ${table.height} > 0`),
    check("pet_images_position_valid", sql`${table.position} >= 0`),
  ],
);
