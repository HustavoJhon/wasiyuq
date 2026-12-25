import { describe, expect, test } from "bun:test";
import type { MyAdoption } from "@wasiyuq/validation";
import { explainMyAdoption, internationalNumber, parseAdoptionsSearch } from "../adoptions";

const id = "0b9d7f43-6b0a-4c57-9a3b-0c1f5f1f8a11";
const adoption = (values: Partial<MyAdoption>): MyAdoption => ({
  id,
  status: "pending",
  closure: null,
  pet: { id, name: "Kusi", slug: "kusi", species: "dog", cover: null },
  petPublished: true,
  publisher: "Refugio",
  createdAt: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
  ...values,
});

describe("adoptions in the web", () => {
  test("each ending tells the applicant what really happened", () => {
    expect(explainMyAdoption(adoption({ status: "rejected", closure: "pet_adopted" }))).toContain("otra familia");
    expect(explainMyAdoption(adoption({ status: "rejected", closure: "team" }))).toContain("no aceptó");
    expect(explainMyAdoption(adoption({ status: "cancelled", closure: "applicant" }))).toBe("Cancelaste esta solicitud.");
    expect(explainMyAdoption(adoption({ status: "cancelled", closure: "team" }))).toContain("El equipo canceló");
    expect(explainMyAdoption(adoption({ status: "approved", publisher: "Particular" }))).toContain("quien publica aprobó");
  });

  test("unknown search values are dropped", () => {
    expect(parseAdoptionsSearch({ status: "approved", pet: id, page: "3" })).toEqual({ status: "approved", pet: id, page: 3 });
    expect(parseAdoptionsSearch({ status: "sold", pet: "1 or 1=1", page: -2 })).toEqual({ status: undefined, pet: undefined, page: undefined });
  });

  test("local mobile numbers get the country code that WhatsApp needs", () => {
    expect(["987654321", "+51987654321", "+14155550100", "51987654321"].map(internationalNumber)).toEqual(["51987654321", "51987654321", "14155550100", "51987654321"]);
  });
});
