/**
 * Slug rules (legacy `GeneratesUniqueTeamSlugs` + `TeamName`): derived from the name, unique across all
 * organizations including archived ones, numeric suffix on collision, reserved words rejected.
 */
export const reservedSlugs: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "dashboard",
  "invitations",
  "login",
  "logout",
  "mi-adopcion",
  "new",
  "organizations",
  "register",
  "settings",
  "signin",
  "signup",
  "teams",
]);

export { nextAvailableSlug, slugify } from "@wasiyuq/core";

export function isReservedSlug(slug: string): boolean {
  return reservedSlugs.has(slug);
}
