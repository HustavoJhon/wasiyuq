import { keepPreviousData, queryOptions, type QueryClient } from "@tanstack/react-query";
import {
  petGenderLabels,
  petGenders,
  petSizes,
  petSpecies,
  petSpeciesLabels,
  petStatuses,
  type OrganizationPetsQuery,
  type PetGender,
  type PetSize,
  type PetSpecies,
  type PetStatus,
  type PublicPet,
  type PublicPetsQuery,
  type PublicPetsResponse,
} from "@wasiyuq/validation";
import { api } from "./api";

export const petKeys = {
  catalog: ["public-pets"] as const,
  organization: (orgId: string) => ["organization", orgId, "pets"] as const,
};

export const catalogQuery = (query: PublicPetsQuery) =>
  queryOptions({ queryKey: [...petKeys.catalog, "list", query], queryFn: () => api.publicPets(query), placeholderData: keepPreviousData });
export const publicPetQuery = (slug: string) =>
  queryOptions({ queryKey: [...petKeys.catalog, "detail", slug], queryFn: () => api.publicPet(slug), select: (data) => data.pet });
export const organizationPetsQuery = (orgId: string, query: OrganizationPetsQuery) =>
  queryOptions({ queryKey: [...petKeys.organization(orgId), "list", query], queryFn: () => api.pets(orgId, query), placeholderData: keepPreviousData });
export const petQuery = (orgId: string, petId: string) =>
  queryOptions({ queryKey: [...petKeys.organization(orgId), "detail", petId], queryFn: () => api.pet(orgId, petId), select: (data) => data.pet });

/** Nested under the organization, so it is cleared with the rest of its data. Never kept once nobody is looking at it. */
export const petHealthNotesQuery = (orgId: string, petId: string) =>
  queryOptions({ queryKey: [...petKeys.organization(orgId), "health-notes", petId], queryFn: () => api.petHealthNotes(orgId, petId), select: (data) => data.healthNotes, gcTime: 0 });

/** What the catalog already knows about a pet, to draw its page before the full record arrives. */
export function petFromCatalog(queryClient: QueryClient, slug: string): { pet: PublicPet } | undefined {
  for (const [, page] of queryClient.getQueriesData<PublicPetsResponse>({ queryKey: [...petKeys.catalog, "list"] })) {
    const found = page?.pets.find((pet) => pet.slug === slug);
    if (!found) continue;
    const { cover, publisher, status, ...core } = found;
    if (status === "withheld") continue;
    return { pet: { ...core, status, images: cover ? [cover] : [], color: null, description: null, healthSummary: null, publisher: { ...publisher, bio: null, website: null, phone: null } } };
  }
  return undefined;
}

/** Links the catalog photo with the one on the pet page, so the first grows into the second. */
export const petTransitionName = (slug: string) => `pet-${slug}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function formatAge(pet: { ageYears: number | null; ageMonths: number | null }): string | null {
  if (pet.ageYears === null || pet.ageMonths === null) return null;
  const parts = [pet.ageYears > 0 && plural(pet.ageYears, "año", "años"), pet.ageMonths > 0 && plural(pet.ageMonths, "mes", "meses")].filter(Boolean);
  return parts.length ? parts.join(" y ") : "Menos de un mes";
}

export const petCount = (n: number) => plural(n, "mascota", "mascotas");

/** One quiet line under the name: breed (or species) and approximate age. */
export function summarize(pet: { species: PetSpecies; breed: string | null; ageYears: number | null; ageMonths: number | null }): string {
  const age = pet.ageYears ? plural(pet.ageYears, "año", "años") : formatAge(pet);
  return [pet.breed ?? petSpeciesLabels[pet.species].one, age].filter(Boolean).join(" · ");
}

export const genderLabel = (gender: PetGender | null) => (gender ? petGenderLabels[gender] : null);
export const placeOf = (where: { city: string | null; region: string | null }) => [...new Set([where.city, where.region].filter(Boolean))].join(", ") || null;

export interface CatalogSearch {
  species?: PetSpecies;
  size?: PetSize;
  gender?: PetGender;
  search?: string;
  sort?: "oldest";
  page?: number;
}
declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Results the visitor was browsing before opening a pet. */
    catalog?: CatalogSearch;
  }
}
export interface ManagementSearch {
  archived?: true;
  status?: PetStatus;
  search?: string;
  page?: number;
}

const oneOf = <T extends string>(values: readonly T[], value: unknown) => (values.includes(value as T) ? (value as T) : undefined);
const text = (value: unknown) => {
  const trimmed = typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, 100) : "";
  return trimmed || undefined;
};
const pageNumber = (value: unknown) => {
  const page = Math.floor(Number(value));
  return page > 1 && page <= 10_000 ? page : undefined;
};

/** URL search params are user input: anything unknown is dropped instead of failing the page. */
export const parseCatalogSearch = (s: Record<string, unknown>): CatalogSearch => ({
  species: oneOf(petSpecies, s.species),
  size: oneOf(petSizes, s.size),
  gender: oneOf(petGenders, s.gender),
  search: text(s.search),
  sort: s.sort === "oldest" ? "oldest" : undefined,
  page: pageNumber(s.page),
});
export const parseManagementSearch = (s: Record<string, unknown>): ManagementSearch => ({
  archived: s.archived === true || s.archived === "true" ? true : undefined,
  status: oneOf(petStatuses, s.status),
  search: text(s.search),
  page: pageNumber(s.page),
});
