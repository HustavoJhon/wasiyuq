import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { organizationRoleLabels } from "@wasiyuq/validation";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { api, meQuery, queryKeys } from "../lib/api";
import { visibleModules } from "../lib/navigation";

export function HomePage() {
  const search = useSearch({ strict: false }) as { verified?: string };
  const { data: me } = useQuery(meQuery);
  const active = me?.memberships.find((m) => m.isActive);
  const { data: detail } = useQuery({
    queryKey: queryKeys.organization(active?.organizationId ?? "none"),
    queryFn: () => api.organization(active!.organizationId),
    enabled: Boolean(active && me?.user.emailVerified),
  });
  if (!me) return null;
  const modules = visibleModules(detail?.permissions ?? []);

  const upcoming = modules.filter((m) => !("to" in m)).map((m) => m.label.toLowerCase());

  return (
    <div className="grid max-w-3xl gap-8">
      <div>
        <h1 className="text-title">Hola, {me.user.name}</h1>
        <p className="mt-1 text-muted-foreground">Este es tu panel de WASIYUQ.</p>
      </div>
      {search.verified === "1" && me.user.emailVerified && (
        <Alert variant="success">
          <AlertDescription>Tu correo fue verificado correctamente.</AlertDescription>
        </Alert>
      )}
      {active && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{active.kind === "personal" ? "Espacio personal" : active.name}</CardTitle>
              <Badge variant="secondary">{organizationRoleLabels[active.role].label}</Badge>
            </div>
            <CardDescription>
              {active.kind === "personal"
                ? "Tu espacio como adoptante. Para gestionar un albergue, crea una organización o acepta una invitación."
                : "Organización activa."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              {active.kind === "organization" ? (
                <>
                  {modules.map(
                    (m) =>
                      "to" in m && (
                        <Button key={m.key} asChild>
                          <Link to={m.to} params={{ orgId: active.organizationId }}>
                            {m.label}
                          </Link>
                        </Button>
                      ),
                  )}
                  <Button asChild variant="outline">
                    <Link to="/app/organizations/$orgId" params={{ orgId: active.organizationId }}>
                      Ver organización
                    </Link>
                  </Button>
                </>
              ) : (
                <Button asChild>
                  <Link to="/app/organizations">Crear o elegir organización</Link>
                </Button>
              )}
            </div>
            {active.kind === "organization" && upcoming.length > 0 && (
              <p className="text-sm leading-relaxed text-muted-foreground">Próximamente: {upcoming.join(", ")}.</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
