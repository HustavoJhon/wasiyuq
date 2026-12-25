import { z } from "zod";

/**
 * Pet vocabulary. Identifiers preserved from the legacy enums (`PetSpecies`, `PetSize`, `PetStatus`) and limits
 * from `StorePetRequest`. Status transitions (policy) live in modules/pets.
 */
export const petSpecies = ["dog", "cat", "rabbit", "bird", "other"] as const;
export type PetSpecies = (typeof petSpecies)[number];
export const petSpeciesLabels: Record<PetSpecies, { one: string; many: string }> = {
  dog: { one: "Perro", many: "Perros" },
  cat: { one: "Gato", many: "Gatos" },
  rabbit: { one: "Conejo", many: "Conejos" },
  bird: { one: "Ave", many: "Aves" },
  other: { one: "Otro", many: "Otros" },
};

export const petSizes = ["small", "medium", "large"] as const;
export type PetSize = (typeof petSizes)[number];
export const petSizeLabels: Record<PetSize, string> = { small: "Pequeño", medium: "Mediano", large: "Grande" };

export const petGenders = ["male", "female"] as const;
export type PetGender = (typeof petGenders)[number];
export const petGenderLabels: Record<PetGender, string> = { male: "Macho", female: "Hembra" };

export const petStatuses = ["available", "in_process", "adopted", "withheld"] as const;
export type PetStatus = (typeof petStatuses)[number];
export const petStatusLabels: Record<PetStatus, string> = {
  available: "Disponible",
  in_process: "En proceso",
  adopted: "Adoptado",
  withheld: "Reservado",
};

/** Statuses an organization may set by hand. `in_process` and `adopted` belong to the adoption workflow. */
export const manualPetStatuses = ["available", "withheld"] as const satisfies readonly PetStatus[];
export type ManualPetStatus = (typeof manualPetStatuses)[number];

export const PET_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Technical limit (not a legacy rule): keeps galleries and storage bounded. */
export const PET_MAX_IMAGES = 10;
export const petImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type PetImageType = (typeof petImageTypes)[number];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();
const wholeNumber = (max: number) =>
  z.number({ error: "Debe ser un número" }).int("Debe ser un número entero").min(0, "No puede ser negativo").max(max, `Máximo ${max}`).nullable().optional();

export const isUuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const petSlugSchema = z
  .string()
  .max(100, "Máximo 100 caracteres")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Usa minúsculas, números y guiones")
  // A pet can also be opened by its id: a slug that looks like one could take over another pet's permanent link.
  .refine((value) => !isUuid(value), "Usa una dirección que no parezca un identificador");
/** What may follow `/mascotas/`: the current slug, a previous one or the permanent id. */
export const petReferenceSchema = z.union([z.string().uuid(), petSlugSchema]);

const petFields = {
  name: z.string().trim().min(1, "Escribe un nombre").max(255, "Máximo 255 caracteres"),
  /** Generated from the name when omitted. */
  slug: petSlugSchema.optional(),
  species: z.enum(petSpecies, { error: "Elige una especie" }),
  breed: optionalText(255),
  ageYears: wholeNumber(50),
  ageMonths: wholeNumber(11),
  gender: z.enum(petGenders, { error: "Elige un sexo válido" }).nullable().optional(),
  size: z.enum(petSizes, { error: "Elige un tamaño" }),
  color: optionalText(255),
  description: optionalText(5000),
  /** Public. Internal notes are not part of a pet: see `petHealthNotesSchema`. */
  healthSummary: optionalText(5000),
};

export const createPetRequestSchema = z.object({ ...petFields, status: z.enum(manualPetStatuses).default("available") }).strict();
export type CreatePetRequest = z.input<typeof createPetRequestSchema>;

/** Status is deliberately absent: it only changes through its own endpoint and transition rules. */
export const updatePetRequestSchema = z
  .object(petFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Debe enviar al menos un campo");
export type UpdatePetRequest = z.input<typeof updatePetRequestSchema>;

/** Internal health notes: only members with `pets:view-health-notes` / `pets:update-health-notes`. */
export const updatePetHealthNotesRequestSchema = z.object({ healthNotes: petFields.healthSummary.unwrap() }).strict();
export const petHealthNotesSchema = z.object({ healthNotes: z.string().nullable() });

export const changePetStatusRequestSchema = z.object({ status: z.enum(manualPetStatuses) }).strict();
export const reorderPetImagesRequestSchema = z.object({ imageIds: z.array(z.string().uuid()).min(1).max(PET_MAX_IMAGES) }).strict();

/** Query-string values: empty means "no filter". */
const filter = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
const listQuery = (defaultPageSize: number) => ({
  species: filter(z.enum(petSpecies)),
  search: filter(z.string().trim().max(100)),
  sort: filter(z.enum(["recent", "oldest"])).transform((value) => value ?? "recent"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.coerce.number().int().min(1).max(48).default(defaultPageSize),
});

export const publicPetsQuerySchema = z.object({ ...listQuery(12), size: filter(z.enum(petSizes)), gender: filter(z.enum(petGenders)) });
export type PublicPetsQuery = z.input<typeof publicPetsQuerySchema>;
export const organizationPetsQuerySchema = z.object({ ...listQuery(20), status: filter(z.enum(petStatuses)), archived: filter(z.enum(["true", "false"]).transform((value) => value === "true")) });
export type OrganizationPetsQuery = z.input<typeof organizationPetsQuerySchema>;

/** Widths (px) in which photos can be requested with `?w=`. Anything else would let clients fill the storage. */
export const petImageWidths = [160, 480, 960] as const;
export type PetImageWidth = (typeof petImageWidths)[number];
export const petImageQuerySchema = z.object({
  w: z
    .enum(petImageWidths.map(String) as [string, ...string[]])
    .transform((value) => Number(value) as PetImageWidth)
    .optional(),
});

export const petImageSchema = z.object({
  id: z.string().uuid(),
  url: z.string(),
  contentType: z.enum(petImageTypes),
  byteSize: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
});
export type PetImage = z.infer<typeof petImageSchema>;

const petCore = {
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  species: z.enum(petSpecies),
  breed: z.string().nullable(),
  ageYears: z.number().int().nullable(),
  ageMonths: z.number().int().nullable(),
  gender: z.enum(petGenders).nullable(),
  size: z.enum(petSizes),
  status: z.enum(petStatuses),
  createdAt: z.string(),
};

/** Who publishes the pet. For personal spaces the name is generic: it would otherwise reveal a private person. */
export const petPublisherSchema = z.object({
  kind: z.enum(["personal", "organization"]),
  name: z.string(),
  city: z.string().nullable(),
  region: z.string().nullable(),
});

export const publicPetSummarySchema = z.object({ ...petCore, cover: petImageSchema.nullable(), publisher: petPublisherSchema });
export type PublicPetSummary = z.infer<typeof publicPetSummarySchema>;

/** The full public page. A reserved pet never has one: see `reservedPetSchema`. */
export const publicPetSchema = z.object({
  ...petCore,
  status: z.enum(["available", "in_process", "adopted"]),
  color: z.string().nullable(),
  description: z.string().nullable(),
  healthSummary: z.string().nullable(),
  images: z.array(petImageSchema),
  publisher: petPublisherSchema.extend({ bio: z.string().nullable(), website: z.string().nullable(), phone: z.string().nullable() }),
});
export type PublicPet = z.infer<typeof publicPetSchema>;

/**
 * Everything the public may know about a reserved pet: enough to recognize it and its state. Strict, so a field added
 * by mistake breaks the tests instead of being published.
 */
export const reservedPetSchema = z
  .object({ slug: z.string(), name: z.string(), species: z.enum(petSpecies), status: z.literal("withheld"), cover: petImageSchema.nullable() })
  .strict();
export type ReservedPet = z.infer<typeof reservedPetSchema>;

export const publicPetPageSchema = z.discriminatedUnion("status", [publicPetSchema, reservedPetSchema]);
export type PublicPetPage = z.infer<typeof publicPetPageSchema>;

/** The management view, only for members with `pets:view`. */
export const petSchema = z.object({
  ...petCore,
  organizationId: z.string().uuid(),
  color: z.string().nullable(),
  description: z.string().nullable(),
  healthSummary: z.string().nullable(),
  images: z.array(petImageSchema),
  /** Present while the pet is archived. Its `status` is then what it will have once restored. */
  archive: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
  updatedAt: z.string(),
});
export type Pet = z.infer<typeof petSchema>;

export const paginationSchema = z.object({
  page: z.number().int(),
  perPage: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type Pagination = z.infer<typeof paginationSchema>;

export const publicPetsResponseSchema = z.object({
  pets: z.array(publicPetSummarySchema),
  pagination: paginationSchema,
  /** Available pets per species, ignoring the current filters. */
  speciesCounts: z.record(z.enum(petSpecies), z.number().int()),
});
export type PublicPetsResponse = z.infer<typeof publicPetsResponseSchema>;

export const organizationPetsResponseSchema = z.object({
  pets: z.array(petSchema),
  pagination: paginationSchema,
  /** Without archived pets, which are counted apart. */
  statusCounts: z.record(z.enum(petStatuses), z.number().int()),
  archivedCount: z.number().int(),
});
export type OrganizationPetsResponse = z.infer<typeof organizationPetsResponseSchema>;
