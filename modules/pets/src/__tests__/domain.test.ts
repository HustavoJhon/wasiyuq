import { describe, expect, test } from "bun:test";
import { PET_MAX_IMAGES, petStatuses, type PetStatus } from "@wasiyuq/validation";
import { PetError } from "../domain/errors";
import { assertCanAddImage, assertSameImages, normalizeAge } from "../domain/pet";
import { assertTransition, canTransition, type TransitionTrigger } from "../domain/status";

const allowed = (trigger: TransitionTrigger) =>
  petStatuses.flatMap((from) => petStatuses.filter((to) => canTransition(from, to, trigger)).map((to) => `${from}->${to}`)).sort();

const reasonOf = (run: () => void) => {
  try {
    run();
    return "ok";
  } catch (error) {
    if (error instanceof PetError) return `${error.code}:${error.reason}`;
    throw error;
  }
};

describe("pet status machine", () => {
  test("staff can only pause and resume the publication", () => {
    expect(allowed("manual")).toEqual(["available->withheld", "withheld->available"]);
  });

  test("the adoption workflow owns in_process and adopted, exactly as documented", () => {
    expect(allowed("adoption")).toEqual(["available->in_process", "in_process->adopted", "in_process->available"]);
  });

  test("adopted is terminal and invalid transitions explain themselves", () => {
    for (const to of petStatuses) for (const trigger of ["manual", "adoption"] as const) expect(canTransition("adopted", to as PetStatus, trigger)).toBe(false);
    expect(reasonOf(() => assertTransition("adopted", "available", "manual"))).toBe("CONFLICT:invalid_transition:adopted->available");
  });
});

describe("pet rules", () => {
  test("age is unknown or complete", () => {
    expect(normalizeAge(null, undefined)).toEqual({ ageYears: null, ageMonths: null });
    expect(normalizeAge(2, null)).toEqual({ ageYears: 2, ageMonths: 0 });
    expect(normalizeAge(null, 4)).toEqual({ ageYears: 0, ageMonths: 4 });
  });

  test("galleries are bounded and reorders must mention every image once", () => {
    expect(reasonOf(() => assertCanAddImage(PET_MAX_IMAGES - 1))).toBe("ok");
    expect(reasonOf(() => assertCanAddImage(PET_MAX_IMAGES))).toBe("CONFLICT:image_limit");
    expect(reasonOf(() => assertSameImages(["a", "b"], ["b", "a"]))).toBe("ok");
    for (const next of [["a"], ["a", "a"], ["a", "c"], ["a", "b", "c"]]) {
      expect(reasonOf(() => assertSameImages(["a", "b"], next))).toBe("VALIDATION_FAILED:image_set_mismatch");
    }
  });
});
