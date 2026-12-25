import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, createRoute, createRouter, Link, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "./components/app-shell";
import { PublicLayout } from "./components/public-layout";
import { Alert, AlertDescription } from "./components/ui/alert";
import { Button } from "./components/ui/button";
import { errorMessage, isUnauthenticated, meQuery } from "./lib/api";
import { parseCatalogSearch, parseManagementSearch } from "./lib/pets";
import { AdminUsersPage } from "./routes/admin-users";
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from "./routes/auth";
import { HomePage } from "./routes/home";
import { InvitationPage } from "./routes/invitation";
import { OrganizationSettingsPage } from "./routes/organization-settings";
import { OrganizationsPage } from "./routes/organizations";
import { OrganizationPetsPage } from "./routes/organization-pets";
import { PetDetailPage } from "./routes/pet-detail";
import { EditPetPage, NewPetPage } from "./routes/pet-editor";
import { PetsCatalogPage } from "./routes/pets-catalog";
import { ProfilePage } from "./routes/profile";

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
    <main className="container grid min-h-[60vh] place-items-center">
      <div className="grid gap-3 text-center">
        <h1 className="text-2xl font-semibold">Página no encontrada</h1>
        <Button asChild variant="outline">
          <Link to="/mascotas">Ver mascotas</Link>
        </Button>
      </div>
    </main>
  );
}

function RouteError({ error }: { error: unknown }) {
  return (
    <main className="container py-10">
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(error)}</AlertDescription>
      </Alert>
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
const petDetailRoute = createRoute({ getParentRoute: () => publicRoute, path: "/mascotas/$slug", component: PetDetailPage });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (s: Record<string, unknown>): { redirect?: string; reset?: string; error?: string } => ({ redirect: str(s.redirect), reset: str(s.reset), error: str(s.error) }),
  component: LoginPage,
});
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: str(s.redirect) }),
  component: RegisterPage,
});
const forgotRoute = createRoute({ getParentRoute: () => rootRoute, path: "/forgot-password", component: ForgotPasswordPage });
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  validateSearch: (s: Record<string, unknown>): { token?: string; error?: string } => ({ token: str(s.token), error: str(s.error) }),
  component: ResetPasswordPage,
});
const invitationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invitations/$token",
  beforeLoad: ({ context, location }) => requireSession(context, location.href),
  component: InvitationPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/app",
  validateSearch: (s: Record<string, unknown>): { verified?: string } => ({ verified: str(s.verified) }),
  beforeLoad: ({ context, location }) => requireSession(context, location.href),
  component: AppShell,
});
const homeRoute = createRoute({ getParentRoute: () => appRoute, path: "/", component: HomePage });
const profileRoute = createRoute({ getParentRoute: () => appRoute, path: "/profile", component: ProfilePage });
const organizationsRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations", component: OrganizationsPage });
const organizationRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId", component: OrganizationSettingsPage });
const organizationPetsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/organizations/$orgId/pets",
  validateSearch: parseManagementSearch,
  component: OrganizationPetsPage,
});
const newPetRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId/pets/new", component: NewPetPage });
const editPetRoute = createRoute({ getParentRoute: () => appRoute, path: "/organizations/$orgId/pets/$petId", component: EditPetPage });
const adminUsersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/admin/users",
  beforeLoad: async ({ context, location }) => {
    const me = await requireSession(context, location.href);
    if (me.user.platformRole !== "platform_admin") throw redirect({ to: "/app" });
  },
  component: AdminUsersPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  publicRoute.addChildren([catalogRoute, petDetailRoute]),
  loginRoute,
  registerRoute,
  forgotRoute,
  resetRoute,
  invitationRoute,
  appRoute.addChildren([homeRoute, profileRoute, organizationsRoute, organizationRoute, organizationPetsRoute, newPetRoute, editPetRoute, adminUsersRoute]),
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({ routeTree, context: { queryClient }, defaultPreload: "intent", scrollRestoration: true });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
