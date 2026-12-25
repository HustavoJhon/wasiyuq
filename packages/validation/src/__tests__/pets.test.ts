import { describe, expect, test } from "bun:test";
import { createPetRequestSchema, organizationPetsQuerySchema, petSizes, petSpecies, petStatuses, publicPetsQuerySchema, updatePetRequestSchema } from "../index";

const minimal = { name: "Luna", species: "dog", size: "medium" };
const paths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) => result.error?.issues.map((i) => i.path.join(".")) ?? [];

describe("pet vocabulary", () => {
  test("keeps the legacy enum values", () => {
    expect([...petSpecies]).toEqual(["dog", "cat", "rabbit", "bird", "other"]);
    expect([...petSizes]).toEqual(["small", "medium", "large"]);
    expect([...petStatuses].sort()).toEqual(["adopted", "available", "in_process", "withheld"]);
  });
});

describe("pet requests", () => {
  test("name, species and size are enough; status defaults to available and blank text becomes null", () => {
    expect(createPetRequestSchema.parse({ ...minimal, breed: "  " })).toEqual({ ...minimal, breed: null, status: "available" } as never);
  });

  test("required fields and legacy limits", () => {
    expect(paths(createPetRequestSchema.safeParse({}))).toEqual(["name", "species", "size"]);
    expect(paths(createPetRequestSchema.safeParse({ ...minimal, ageYears: 51, ageMonths: 12 }))).toEqual(["ageYears", "ageMonths"]);
    expect(paths(createPetRequestSchema.safeParse({ ...minimal, ageYears: -1, ageMonths: 1.5 }))).toEqual(["ageYears", "ageMonths"]);
    expect(paths(createPetRequestSchema.safeParse({ ...minimal, slug: "Not A Slug" }))).toEqual(["slug"]);
  });

  test("adoption statuses cannot be set by hand, nor status through an update", () => {
    for (const status of ["in_process", "adopted"]) expect(createPetRequestSchema.safeParse({ ...minimal, status }).success).toBe(false);
    expect(updatePetRequestSchema.safeParse({ status: "available" }).success).toBe(false);
  });

  test("unknown fields and empty updates are rejected", () => {
    expect(createPetRequestSchema.safeParse({ ...minimal, organizationId: crypto.randomUUID() }).success).toBe(false);
    expect(updatePetRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("pet list queries", () => {
  test("empty filters are ignored and numbers coerced", () => {
    expect(publicPetsQuerySchema.parse({ species: "", search: "", page: "2" })).toMatchObject({ species: undefined, search: undefined, page: 2, perPage: 12, sort: "recent" });
  });
  test("invalid values and oversized pages are rejected", () => {
    expect(publicPetsQuerySchema.safeParse({ species: "dragon" }).success).toBe(false);
    expect(publicPetsQuerySchema.safeParse({ perPage: "500" }).success).toBe(false);
    expect(organizationPetsQuerySchema.safeParse({ status: "sold" }).success).toBe(false);
  });
});
