/** Shared slug rules: lower-case ASCII words joined by hyphens, numeric suffix on collision (legacy behaviour). */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Pick the next free slug given every existing slug that starts with the base. */
export function nextAvailableSlug(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  let max = 0;
  const pattern = new RegExp(`^${base.replace(/[-]/g, "\\-")}-(\\d+)$`);
  for (const slug of taken) {
    const match = pattern.exec(slug);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${base}-${max + 1}`;
}
