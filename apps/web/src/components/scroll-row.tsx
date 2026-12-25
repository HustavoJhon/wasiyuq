import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../lib/utils";

/** A row that scrolls sideways on small screens and always keeps its selected item in view. */
export function ScrollRow({ active, className, children, ...props }: { active: string | undefined; className?: string; children: ReactNode; role?: string; "aria-label"?: string }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = row.current;
    const item = box?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current="page"]');
    if (!box || !item) return;
    const [outer, inner] = [box.getBoundingClientRect(), item.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) box.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [active]);
  return (
    <div ref={row} className={cn("scrollbar-none -mx-5 flex gap-1 overflow-x-auto px-5 py-0.5", className)} {...props}>
      {children}
    </div>
  );
}

/** Selectable pill with an optional amount. */
export function FilterPill({ selected, amount, onClick, children }: { selected: boolean; amount?: number; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:h-10",
        selected ? "bg-foreground font-medium text-background focus-visible:ring-offset-2" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {children}
      {amount !== undefined && <span className="tabular-nums">{amount}</span>}
    </button>
  );
}
