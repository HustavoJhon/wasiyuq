import { describe, expect, test } from "bun:test";
import { formatAge, parseCatalogSearch, parseManagementSearch, placeOf, summarize } from "../pets";

describe("pet formatting", () => {
  test("age in words", () => {
    const age = (ageYears: number | null, ageMonths: number | null) => formatAge({ ageYears, ageMonths });
    expect(age(1, 1)).toBe("1 año y 1 mes");
    expect(age(3, 0)).toBe("3 años");
    expect(age(0, 5)).toBe("5 meses");
    expect(age(0, 0)).toBe("Menos de un mes");
    expect(age(null, null)).toBeNull();
  });

  test("summary falls back to the species and skips an unknown age", () => {
    expect(summarize({ species: "cat", breed: null, ageYears: null, ageMonths: null })).toBe("Gato");
    expect(summarize({ species: "dog", breed: "Mestizo", ageYears: 2, ageMonths: 6 })).toBe("Mestizo · 2 años");
  });

  test("place does not repeat city and region", () => {
    expect(placeOf({ city: "Cusco", region: "Cusco" })).toBe("Cusco");
    expect(placeOf({ city: "Urubamba", region: "Cusco" })).toBe("Urubamba, Cusco");
    expect(placeOf({ city: null, region: null })).toBeNull();
  });
});

describe("filters in the URL", () => {
  test("keeps valid values and drops anything else", () => {
    expect(parseCatalogSearch({ species: "cat", size: "huge", gender: "female", search: "  luna ", page: "3", sort: "oldest", x: 1 })).toEqual({
      species: "cat",
      size: undefined,
      gender: "female",
      search: "luna",
      sort: "oldest",
      page: 3,
    });
    expect(parseCatalogSearch({ species: ["cat"], search: { a: 1 }, page: "-2" })).toEqual({ species: undefined, size: undefined, gender: undefined, search: undefined, sort: undefined, page: undefined });
    expect(parseManagementSearch({ status: "sold", page: 1e9 })).toEqual({ status: undefined, search: undefined, page: undefined });
  });
});
