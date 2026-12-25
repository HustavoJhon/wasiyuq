import { Link, Outlet } from "@tanstack/react-router";
import { authClient } from "../lib/auth-client";
import { useFocusMainOnNavigation } from "../lib/use-focus-main";
import { Brand } from "./auth-layout";
import { Button } from "./ui/button";

export function PublicLayout() {
  useFocusMainOnNavigation();
  const { data: session, isPending } = authClient.useSession();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only z-50 focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:shadow-soft">
        Saltar al contenido
      </a>
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="container flex h-16 items-center justify-between gap-4">
          <Brand />
          <nav aria-label="Navegación principal" className="flex items-center gap-1">
            <Link
              to="/mascotas"
              className="hidden rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:block [&.active]:font-medium [&.active]:text-foreground"
            >
              Mascotas
            </Link>
            {/* Reserve the space until the session is known, so the header never jumps. */}
            <Button asChild size="sm" variant={session ? "secondary" : "default"} className={isPending ? "invisible" : "animate-fade-in"}>
              {session ? <Link to="/app">Mi panel</Link> : <Link to="/login">Ingresar</Link>}
            </Button>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <Outlet />
      </main>
      <footer className="mt-24 border-t">
        <div className="container flex flex-col gap-1 py-8 text-sm text-muted-foreground sm:flex-row sm:justify-between">
          <span>WASIYUQ</span>
          <span>Adopción responsable en Cusco, Perú</span>
        </div>
      </footer>
    </div>
  );
}
