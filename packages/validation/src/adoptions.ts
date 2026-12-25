import { z } from "zod";
import { paginationSchema, petImageSchema, petSpecies } from "./pets";

/**
 * Adoption vocabulary. Statuses, questions, limits and messages preserved from the legacy `AdoptionStatus` and
 * `StoreApplicationRequest`. Transitions (policy) live in modules/adoptions.
 */
export const adoptionStatuses = ["pending", "approved", "completed", "rejected", "cancelled"] as const;
export type AdoptionStatus = (typeof adoptionStatuses)[number];
export const adoptionStatusLabels: Record<AdoptionStatus, string> = {
  pending: "En revisión",
  approved: "Aprobada",
  completed: "Completada",
  rejected: "No aceptada",
  cancelled: "Cancelada",
};

/** Why an application ended without an adoption: a decision of the team, of the applicant, or the pet left with someone else. */
export const adoptionClosures = ["team", "applicant", "pet_adopted"] as const;
export type AdoptionClosure = (typeof adoptionClosures)[number];

export const housingTypes = ["house", "apartment", "condo", "other"] as const;
export type HousingType = (typeof housingTypes)[number];
export const housingTypeLabels: Record<HousingType, string> = { house: "Casa", apartment: "Departamento", condo: "Condominio", other: "Otro" };

export const housingOwnerships = ["own", "rent", "other"] as const;
export type HousingOwnership = (typeof housingOwnerships)[number];
export const housingOwnershipLabels: Record<HousingOwnership, string> = { own: "Propia", rent: "Alquilada", other: "Otra" };

export const MOTIVATION_MIN = 150;
export const MOTIVATION_MAX = 2000;
export const ADOPTION_NOTE_MAX = 1000;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((value) => value || null)
    .nullable()
    .default(null);

const answers = {
  motivation: z
    .string({ error: "La motivación es obligatoria." })
    .trim()
    .min(1, "La motivación es obligatoria.")
    .min(MOTIVATION_MIN, `Cuéntanos un poco más sobre tu motivación (mínimo ${MOTIVATION_MIN} caracteres).`)
    .max(MOTIVATION_MAX, `Máximo ${MOTIVATION_MAX} caracteres`),
  whyThisPet: optionalText(1000),
  experienceWithPets: z.boolean({ error: "Indica si tienes experiencia con mascotas." }),
  housingType: z.enum(housingTypes, { error: "Selecciona el tipo de vivienda." }),
  housingOwnership: z.enum(housingOwnerships, { error: "Elige una opción válida." }).nullable().default(null),
  hasYard: z.boolean({ error: "Indica si tienes patio o jardín." }),
  familyComposition: z.string({ error: "Describe la composición de tu hogar." }).trim().min(1, "Describe la composición de tu hogar.").max(500, "Máximo 500 caracteres"),
  hasChildren: z.boolean().nullable().default(null),
  otherPets: optionalText(500),
  hoursAlone: z.number({ error: "Debe ser un número" }).int("Debe ser un número entero").min(0, "No puede ser negativo").max(24, "Máximo 24").nullable().default(null),
  veterinaryPlan: optionalText(1000),
};

export const submitAdoptionRequestSchema = z
  .object({ petId: z.string().uuid(), ...answers, agreement: z.literal(true, { error: "Debes aceptar el compromiso de adopción responsable." }) })
  .strict();
export type SubmitAdoptionRequest = z.input<typeof submitAdoptionRequestSchema>;

/** Asked before showing the form, so nobody fills it in for nothing. */
export const adoptionCheckSchema = z
  .object({
    blocked: z.enum(["own_team", "already_applied", "not_available"]).nullable(),
    /** The open application of the caller, when that is the reason. */
    adoptionId: z.string().uuid().nullable(),
  })
  .strict();
export type AdoptionCheck = z.infer<typeof adoptionCheckSchema>;

/** Internal to the team: the applicant never receives it. */
export const adoptionDecisionRequestSchema = z.object({ note: optionalText(ADOPTION_NOTE_MAX) }).strict();

const filter = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
export const adoptionsQuerySchema = z.object({
  status: filter(z.enum(adoptionStatuses)),
  petId: filter(z.string().uuid()),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.coerce.number().int().min(1).max(48).default(20),
});
export type AdoptionsQuery = z.input<typeof adoptionsQuerySchema>;

export const adoptionAnswersSchema = z.object({
  motivation: z.string(),
  whyThisPet: z.string().nullable(),
  experienceWithPets: z.boolean(),
  housingType: z.enum(housingTypes),
  housingOwnership: z.enum(housingOwnerships).nullable(),
  hasYard: z.boolean(),
  familyComposition: z.string(),
  hasChildren: z.boolean().nullable(),
  otherPets: z.string().nullable(),
  hoursAlone: z.number().int().nullable(),
  veterinaryPlan: z.string().nullable(),
});
export type AdoptionAnswers = z.infer<typeof adoptionAnswersSchema>;

const adoptionPetSchema = z.object({ id: z.string().uuid(), name: z.string(), slug: z.string(), species: z.enum(petSpecies), cover: petImageSchema.nullable() });
export type AdoptionPet = z.infer<typeof adoptionPetSchema>;

const adoptionCore = {
  id: z.string().uuid(),
  status: z.enum(adoptionStatuses),
  closure: z.enum(adoptionClosures).nullable(),
  pet: adoptionPetSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
};

// Strict on purpose: a field added by mistake breaks the tests instead of revealing personal data or internal notes.

/** For the person who applied. */
export const myAdoptionSchema = z
  .object({ ...adoptionCore, /** Whether the pet still has a public page. */ petPublished: z.boolean(), publisher: z.string() })
  .strict();
export type MyAdoption = z.infer<typeof myAdoptionSchema>;
export const myAdoptionDetailSchema = myAdoptionSchema.extend({ answers: adoptionAnswersSchema }).strict();
export type MyAdoptionDetail = z.infer<typeof myAdoptionDetailSchema>;
export const myAdoptionsResponseSchema = z.object({ adoptions: z.array(myAdoptionSchema), pagination: paginationSchema });
export type MyAdoptionsResponse = z.infer<typeof myAdoptionsResponseSchema>;

/** For the team. `applicant` is null for members who may follow adoptions but not decide on them. */
export const organizationAdoptionSchema = z.object({ ...adoptionCore, applicant: z.object({ name: z.string() }).strict().nullable() }).strict();
export type OrganizationAdoption = z.infer<typeof organizationAdoptionSchema>;
export const organizationAdoptionsResponseSchema = z.object({
  adoptions: z.array(organizationAdoptionSchema),
  pagination: paginationSchema,
  statusCounts: z.record(z.enum(adoptionStatuses), z.number().int()),
});
export type OrganizationAdoptionsResponse = z.infer<typeof organizationAdoptionsResponseSchema>;

export const adoptionActions = ["submitted", "approved", "rejected", "cancelled", "withdrawn", "completed", "closed"] as const;
export type AdoptionAction = (typeof adoptionActions)[number];

/** Only with `adoptions:update-status`: contact, answers and the internal history. */
export const organizationAdoptionDetailSchema = z
  .object({
    ...adoptionCore,
    applicant: z.object({ name: z.string(), email: z.string(), whatsapp: z.string().nullable() }).strict(),
    answers: adoptionAnswersSchema,
    history: z.array(z.object({ action: z.enum(adoptionActions), by: z.string().nullable(), note: z.string().nullable(), at: z.string() }).strict()),
    /** Another application for the same pet is already approved. */
    onHold: z.boolean(),
  })
  .strict();
export type OrganizationAdoptionDetail = z.infer<typeof organizationAdoptionDetailSchema>;
