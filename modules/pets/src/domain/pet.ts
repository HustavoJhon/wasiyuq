import { PET_MAX_IMAGES, type PetGender, type PetImageType, type PetSize, type PetSpecies, type PetStatus } from "@wasiyuq/validation";
import { conflict, invalid } from "./errors";

export interface PetImage {
  id: string;
  storageKey: string;
  contentType: PetImageType;
  byteSize: number;
  width: number;
  height: number;
}

export interface PetProfile {
  name: string;
  species: PetSpecies;
  breed: string | null;
  ageYears: number | null;
  ageMonths: number | null;
  gender: PetGender | null;
  size: PetSize;
  color: string | null;
  description: string | null;
  /** Public health information. The internal notes are read and written apart, with their own permissions. */
  healthSummary: string | null;
}

/** Aggregate root: a pet, its owning organization and its ordered gallery (first image = cover). */
export interface Pet extends PetProfile {
  id: string;
  organizationId: string;
  slug: string;
  status: PetStatus;
  images: PetImage[];
  /** Withdrawn by the team: hidden from the public and frozen until it is restored. */
  archive: { at: Date; /** null when that account no longer exists. */ by: string | null } | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Age is either unknown (both null) or complete: a missing half counts as zero. */
export function normalizeAge(years: number | null | undefined, months: number | null | undefined) {
  if ((years ?? null) === null && (months ?? null) === null) return { ageYears: null, ageMonths: null };
  return { ageYears: years ?? 0, ageMonths: months ?? 0 };
}

export function assertCanAddImage(imageCount: number): void {
  if (imageCount >= PET_MAX_IMAGES) throw conflict(`Puedes subir hasta ${PET_MAX_IMAGES} fotos por mascota`, "image_limit");
}

/** A new order must mention every current image exactly once. */
export function assertSameImages(current: readonly string[], next: readonly string[]): void {
  const same = current.length === next.length && new Set(next).size === next.length && next.every((id) => current.includes(id));
  if (!same) throw invalid("El orden debe incluir todas las fotos de la mascota una sola vez", "image_set_mismatch");
}
