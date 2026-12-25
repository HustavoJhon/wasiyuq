import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "./ui/card";

export function Brand() {
  return (
    <Link to="/" className="-m-1.5 inline-flex shrink-0 items-center gap-2.5 rounded-2xl p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring font-semibold tracking-tight text-foreground">
      <img src="/favicon.svg" alt="" width={34} height={34} className="rounded-[10px]" />
      <span className="hidden sm:inline">WASIYUQ</span>
      <span className="sr-only sm:hidden">WASIYUQ</span>
    </Link>
  );
}

export function AuthLayout({ title, description, children, footer }: { title: string; description?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-7 bg-muted px-4 py-10">
      <title>{`${title} · WASIYUQ`}</title>
      <Brand />
      <Card className="w-full max-w-md rounded-3xl border-0 bg-card p-7 shadow-soft sm:p-8">
        <CardHeader>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">{title}</h1>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      {footer && <div className="text-sm text-muted-foreground">{footer}</div>}
    </main>
  );
}
