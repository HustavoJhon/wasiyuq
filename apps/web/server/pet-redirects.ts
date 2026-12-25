import type { Connect, Plugin } from "vite";

const PET_PAGE = /^\/mascotas\/([^/?#]+)\/?$/;

/**
 * Where a shared pet link should go now, or null when it is already current (or the pet cannot be found: the page
 * itself explains that). The API decides: it answers 301 for a previous slug or a permanent id.
 */
export async function canonicalPetPath(path: string, apiUrl: string, fetchApi: typeof fetch = fetch): Promise<string | null> {
  const url = new URL(path, "http://web.invalid");
  const reference = PET_PAGE.exec(url.pathname)?.[1];
  if (!reference) return null;
  const response = await fetchApi(`${apiUrl}/api/v1/public/pets/${reference}`, { redirect: "manual", signal: AbortSignal.timeout(2000) });
  await response.body?.cancel();
  const slug = response.status === 301 ? response.headers.get("location")?.split("/").at(-1) : undefined;
  return slug && slug !== reference ? `/mascotas/${slug}${url.search}` : null;
}

/**
 * Real HTTP redirects for pet links opened from outside the application (chats, posters, search engines), which a
 * single-page app cannot answer by itself. The production web server needs the same rule: see PRODUCTION_READINESS.
 */
export function petRedirects(apiUrl: string): Plugin {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method ?? "") || !PET_PAGE.test((req.url ?? "").split("?")[0])) {
      next();
      return;
    }
    canonicalPetPath(req.url!, apiUrl)
      // Without an answer from the API the page still loads, and reports the problem itself.
      .catch(() => null)
      .then((target) => {
        if (!target) return next();
        res.writeHead(301, { Location: target, "Cache-Control": "no-cache" }).end();
      })
      .catch(next);
  };
  return {
    name: "pet-redirects",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
