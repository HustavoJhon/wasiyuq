import { describe, expect, test } from "bun:test";
import { adoptionDecisionRequestSchema, submitAdoptionRequestSchema } from "../adoptions";

const valid = {
  petId: "0b9d7f43-6b0a-4c57-9a3b-0c1f5f1f8a11",
  motivation: "a".repeat(150),
  experienceWithPets: false,
  housingType: "apartment",
  hasYard: false,
  familyComposition: "Vivo con mi pareja",
  agreement: true,
};
const messages = (value: object) => submitAdoptionRequestSchema.safeParse(value).error?.issues.map((issue) => issue.message) ?? [];

describe("adoption application", () => {
  test("optional answers become null", () => {
    expect(submitAdoptionRequestSchema.parse({ ...valid, whyThisPet: "  " })).toMatchObject({ whyThisPet: null, hasChildren: null, hoursAlone: null, housingOwnership: null });
  });

  test("required answers keep their original messages", () => {
    expect(messages({ petId: valid.petId })).toEqual([
      "La motivación es obligatoria.",
      "Indica si tienes experiencia con mascotas.",
      "Selecciona el tipo de vivienda.",
      "Indica si tienes patio o jardín.",
      "Describe la composición de tu hogar.",
      "Debes aceptar el compromiso de adopción responsable.",
    ]);
    // Spaces do not count.
    expect(messages({ ...valid, motivation: ` ${"a".repeat(149)} ` })).toEqual(["Cuéntanos un poco más sobre tu motivación (mínimo 150 caracteres)."]);
    expect(messages({ ...valid, agreement: false })).toEqual(["Debes aceptar el compromiso de adopción responsable."]);
    expect(messages({ ...valid, hoursAlone: 25 })).toEqual(["Máximo 24"]);
  });

  test("nobody chooses the status or the owner of an application", () => {
    for (const extra of [{ status: "approved" }, { applicantId: valid.petId }, { organizationId: valid.petId }]) expect(submitAdoptionRequestSchema.safeParse({ ...valid, ...extra }).success).toBe(false);
    expect(adoptionDecisionRequestSchema.parse({})).toEqual({ note: null });
    expect(adoptionDecisionRequestSchema.safeParse({ note: "a".repeat(1001) }).success).toBe(false);
  });
});
