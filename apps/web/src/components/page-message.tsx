import type { ReactNode } from "react";

interface PageMessageProps {
  title: string;
  text: string;
  action?: ReactNode;
  /** Something failed: announced immediately. */
  alert?: boolean;
  /** Use h1 when the message replaces the whole page. */
  heading?: "h1" | "h2";
}

/** Empty, not-found and error states: what happened, and what to do next. */
export function PageMessage({ title, text, action, alert, heading: Heading = "h2" }: PageMessageProps) {
  return (
    <div role={alert ? "alert" : undefined} className="mx-auto grid max-w-md justify-items-center gap-3 py-16 text-center sm:py-24">
      <img src="/favicon.svg" alt="" width={56} height={56} className="mb-2 rounded-2xl" />
      <Heading className={Heading === "h1" ? "text-title" : "text-xl font-semibold tracking-tight"}>{title}</Heading>
      <p className="leading-relaxed text-muted-foreground">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
