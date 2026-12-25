import { resolve } from "node:path";

/**
 * Folder for uploaded images. Defaults to the git-ignored `storage/media/<environment>` of the repository. Production
 * must choose it explicitly: the default would write inside the deployed code and be lost on the next release.
 */
export function loadMediaRoot(env: Record<string, string | undefined>): string {
  if (env.MEDIA_ROOT) return resolve(env.MEDIA_ROOT);
  if (env.NODE_ENV === "production") throw Object.assign(new Error("Invalid media configuration"), { issues: ["MEDIA_ROOT is required in production"] });
  return resolve(import.meta.dir, "../../../storage/media", env.NODE_ENV === "test" ? "test" : "development");
}
