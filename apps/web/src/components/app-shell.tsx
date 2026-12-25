import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { LogOut, MailWarning } from "lucide-react";
import { useState } from "react";
import { toast, Toaster } from "sonner";
import { api, errorMessage, meQuery, queryKeys } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { navigationFor } from "../lib/navigation";
import { useFocusMainOnNavigation } from "../lib/use-focus-main";
import { Brand } from "./auth-layout";
import { ScrollRow } from "./scroll-row";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Select } from "./ui/input";

function OrganizationSwitcher() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const navigate = useNavigate();
  const { orgId } = useParams({ strict: false });
  const pathname = useLocation({ select: (location) => location.pathname });
  const switchOrg = useMutation({
    mutationFn: (id: string) => api.switchOrganization(id),
    onSuccess: async (_, id) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.me });
      // On a page of the previous organization, open the same section of the new one.
      if (!orgId || orgId === id) return;
      if (pathname.includes("/pets")) await navigate({ to: "/app/organizations/$orgId/pets", params: { orgId: id } });
      else if (pathname.includes("/adoptions")) await navigate({ to: "/app/organizations/$orgId/adoptions", params: { orgId: id } });
      else if (me?.memberships.find((m) => m.organizationId === id)?.kind === "personal") await navigate({ to: "/app" });
      else await navigate({ to: "/app/organizations/$orgId", params: { orgId: id } });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  if (!me) return null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Label htmlFor="org-switcher" className="sr-only">
        Organización activa
      </Label>
      <Select
        id="org-switcher"
        className="h-10 w-full min-w-0 max-w-[14rem] rounded-full border-transparent bg-secondary text-sm"
        value={switchOrg.isPending ? switchOrg.variables : (me.activeOrganizationId ?? "")}
        disabled={switchOrg.isPending}
        onChange={(event) => switchOrg.mutate(event.target.value)}
      >
        {me.memberships.map((m) => (
          <option key={m.organizationId} value={m.organizationId}>
            {m.kind === "personal" ? "Espacio personal" : m.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

function VerificationBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sent" | "error">("idle");
  const resend = async () => {
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/app?verified=1" });
    setState(error ? "error" : "sent");
  };
  return (
    <Alert variant="warning" className="rounded-none border-x-0 border-t-0">
      <MailWarning aria-hidden className="h-4 w-4" />
      <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>Verifica tu correo para postular a una adopción, crear organizaciones y aceptar invitaciones.</span>
        {state === "sent" ? (
          <span className="font-medium">Correo enviado a {email}.</span>
        ) : (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={resend}>
            Reenviar correo de verificación
          </Button>
        )}
        {state === "error" && <span className="text-destructive">No se pudo enviar. Inténtalo en unos minutos.</span>}
      </AlertDescription>
    </Alert>
  );
}

export function AppShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const active = me?.memberships.find((m) => m.isActive) ?? null;
  const { data: activeDetail } = useQuery({
    queryKey: queryKeys.organization(active?.organizationId ?? "none"),
    queryFn: () => api.organization(active!.organizationId),
    enabled: Boolean(active && me?.user.emailVerified),
  });
  useFocusMainOnNavigation();
  const pathname = useLocation({ select: (location) => location.pathname });
  const [signOutError, setSignOutError] = useState<string | null>(null);

  if (!me) return null;
  const items = navigationFor({
    platformRole: me.user.platformRole,
    activeOrganization: active ? { id: active.organizationId, kind: active.kind } : null,
    permissions: activeDetail?.permissions ?? [],
  });

  const signOut = async () => {
    const { error } = await authClient.signOut();
    if (error) return setSignOutError(errorMessage(error));
    queryClient.clear();
    await navigate({ to: "/login" });
  };

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only z-50 focus:absolute focus:left-3 focus:top-3 focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:shadow-soft">
        Saltar al contenido
      </a>
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="container flex h-16 items-center justify-between gap-3">
          <Brand />
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <OrganizationSwitcher />
            <span className="hidden text-sm text-muted-foreground md:inline">{me.user.name}</span>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut aria-hidden /> <span className="sr-only lg:not-sr-only">Cerrar sesión</span>
            </Button>
          </div>
        </div>
        {!me.user.emailVerified && <VerificationBanner email={me.user.email} />}
      </header>
      <div className="container grid gap-6 py-4 md:grid-cols-[190px_minmax(0,1fr)] md:gap-12 md:py-10">
        <nav aria-label="Navegación principal" className="min-w-0">
          <ScrollRow active={`${pathname}:${items.length}`} role="list" className="md:sticky md:top-24 md:mx-0 md:flex-col md:px-0">
            {items.map((item) => (
              <div role="listitem" key={item.to}>
                <Link
                  to={item.to}
                  params={item.params}
                  activeOptions={{ exact: item.to === "/app" || item.to === "/app/organizations" || item.to === "/app/organizations/$orgId", includeSearch: false }}
                  className="flex h-11 items-center whitespace-nowrap rounded-full px-4 text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:h-10 [&.active]:bg-secondary [&.active]:font-medium [&.active]:text-foreground"
                >
                  {item.label}
                </Link>
              </div>
            ))}
          </ScrollRow>
        </nav>
        <main id="main" tabIndex={-1} className="min-w-0 focus:outline-none">
          {signOutError && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{signOutError}</AlertDescription>
            </Alert>
          )}
          <Outlet />
        </main>
      </div>
      <Toaster containerAriaLabel="Notificaciones" position="top-center" toastOptions={{ classNames: { toast: "!rounded-2xl !border-border !font-sans !shadow-lift", success: "[&_[data-icon]]:!text-success", error: "[&_[data-icon]]:!text-destructive" } }} />
    </div>
  );
}
