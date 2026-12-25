import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, createRoute, createRouter, lazyRouteComponent, Link, Outlet, redirect } from "@tanstack/react-router";
import { PageMessage } from "./components/page-message";
import { PublicLayout } from "./components/public-layout";
import { Button } from "./components/ui/button";
import { errorMessage, isUnauthenticated, meQuery } from "./lib/api";
import { parseAdoptionsSearch } from "./lib/adoptions";
import { parseCatalogSearch, parseManagementSearch, publicPetQuery } from "./lib/pets";
import { PetDetailPage } from "./routes/pet-detail";
import { PetsCatalogPage } from "./routes/pets-catalog";

interface RouterContext {
  queryClient: QueryClient;
}

/** TanStack Router JSON-parses search values ("1" → 1), so accept primitives and normalize to strings. */
const str = (value: unknown) =>
  typeof value === "string" ? value || undefined : typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;

/** Client-side guard for UX only: the API authorizes every request independently. */
async function requireSession(context: RouterContext, href: string) {
  try {
    return await context.queryClient.ensureQueryData(meQuery);
  } catch (error) {
    if (isUnauthenticated(error)) throw redirect({ to: "/login", search: { redirect: href } });
    throw error;
  }
}

function NotFound() {
  return (
    <main className="container">
      <title>Página no encontrada · WASIYUQ</title>
      <PageMessage
        heading="h1"
        title="Página no encontrada"
        text="Puede que el enlace esté incompleto o que la página ya no exista."
        action={
          <Button asChild>
            <Link to="/mascotas">Ver mascotas en adopción</Link>
          </Button>
        }
      />
    </main>
  );
}

/** Also shown when a page's code cannot be downloaded (no connection, or a new version was just published). */
function RouteError({ error }: { error: unknown }) {
  return (
    <main className="container">
      <title>Algo salió mal · WASIYUQ</title>
      <PageMessage alert heading="h1" title="No pudimos abrir esta página" text={errorMessage(error)} action={<Button onClick={() => window.location.reload()}>Reintentar</Button>} />
    </main>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", beforeLoad: () => { throw redirect({ to: "/mascotas" }); } });

/** Anonymous pages. Paths kept from the legacy site (docs/technical/API_CATALOG.md). */
const publicRoute = createRoute({ getParentRoute: () => rootRoute, id: "public", component: PublicLayout });
const catalogRoute = createRoute({ getParentRoute: () => publicRoute, path: "/mascotas", validateSearch: parseCatalogSearch, component: PetsCatalogPage });
const petDetailRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: "/mascotas/$slug",
  // Not awaited: hovering a link warms the cache, and the page draws itself from the catalog data meanwhile.
  loader: ({ context, params }) => void context.queryClient.prefetchQuery(publicPetQuery(params.slug)),
  component: PetDetailPage,
});

const applyRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: "/mascotas/$slug/postular",
  beforeLoad: ({ context, location }) => requireSession(context, location.href),
  component: lazyRouteComponent(() => import("./routes/apply"), "ApplyPage"),
});

// Visitors only download the catalog. Everything below loads on demand, or as soon as a link to it is hovered.
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (s: Record<string, unknown>): { redirect?: string; reset?: string; error?: string } => ({ redirect: str(s.redirect), reset: str(s.reset), error: str(s.error) }),
  component: lazyRouteComponent(() => import("./routes/auth"), "LoginPage"),
});
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: str(s.redirect) }),
  component: lazyRouteComponent(() => import("./routes/auth"), "RegisterPage"),
});
const forgotRoute = createRoute({ getParentRoute: () => rootRoute, path: "/forgot-password", component: lazyRouteComponent(() => import("./routes/auth"), "ForgotPasswordPage") });
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  validateSearch: (s: Record<string, unknown>): { token?: string; error?: string } => ({ token: str(s.token), error: str(s.error) }),
  component: lazyRouteComponent(() => import("./routes/auth"), "ResetPasswordPage"),
});
const invitationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invitations/$token",
  beforeLoad: ({ context, location }) => requireSession(context, location.href),
  component: lazyRouteComponent(() => import("./routes/invitation"), "InvitationPage"),
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/app",
  validateSearch: (s: Record<string, unknown>): { verified?: string } => ({ verified: str(s.verified) }),
  beforeLoad: ({ context, location }) => requireSession(context, location.href),
  component: lazyRouteComponent(() => import("./components/app-shell"), "AppShell"),
});
const homeRoute = createRoute({ getParentRoute: () => appRoute, path: "/", component: lazyRouteComponent(() => import("./routes/home"), "HomePage") });
const profileRoute = createRoute({ getParentRoute: () => appRoute, path: "/profile", component: lazyRouteComponent(() => import("./routes/profile"), "ProfilePage") });
const organizationsRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations", component: lazyRouteComponent(() => import("./routes/organizations"), "OrganizationsPage") });
const organizationRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId", component: lazyRouteComponent(() => import("./routes/organization-settings"), "OrganizationSettingsPage") });
const organizationPetsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/organizations/$orgId/pets",
  validateSearch: parseManagementSearch,
  component: lazyRouteComponent(() => import("./routes/organization-pets"), "OrganizationPetsPage"),
});
const newPetRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId/pets/new", component: lazyRouteComponent(() => import("./routes/pet-editor"), "NewPetPage") });
const editPetRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId/pets/$petId", component: lazyRouteComponent(() => import("./routes/pet-editor"), "EditPetPage") });
const applicationsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/applications",
  validateSearch: (s: Record<string, unknown>): { page?: number } => ({ page: parseAdoptionsSearch(s).page }),
  component: lazyRouteComponent(() => import("./routes/my-applications"), "MyApplicationsPage"),
});
const applicationRoute = createRoute({ getParentRoute: () => appRoute, path: "/applications/$adoptionId", component: lazyRouteComponent(() => import("./routes/my-applications"), "MyApplicationPage") });
const adoptionsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/organizations/$orgId/adoptions",
  validateSearch: parseAdoptionsSearch,
  component: lazyRouteComponent(() => import("./routes/organization-adoptions"), "OrganizationAdoptionsPage"),
});
const adoptionRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId/adoptions/$adoptionId", component: lazyRouteComponent(() => import("./routes/organization-adoptions"), "OrganizationAdoptionPage") });
const adminUsersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/admin/users",
  beforeLoad: async ({ context, location }) => {
    const me = await requireSession(context, location.href);
    if (me.user.platformRole !== "platform_admin") throw redirect({ to: "/app" });
  },
  component: lazyRouteComponent(() => import("./routes/admin-users"), "AdminUsersPage"),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  publicRoute.addChildren([catalogRoute, petDetailRoute, applyRoute]),
  loginRoute,
  registerRoute,
  forgotRoute,
  resetRoute,
  invitationRoute,
  appRoute.addChildren([homeRoute, profileRoute, organizationsRoute, organizationRoute, organizationPetsRoute, newPetRoute, editPetRoute, applicationsRoute, applicationRoute, adoptionsRoute, adoptionRoute, adminUsersRoute]),
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({ routeTree, context: { queryClient }, defaultPreload: "intent", scrollRestoration: true });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
