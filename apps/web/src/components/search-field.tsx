import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/utils";

interface SearchFieldProps {
  label: string;
  placeholder: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  className?: string;
}

/** Searches while typing (after a short pause) and immediately on Enter. */
export function SearchField({ label, placeholder, value = "", onChange, className }: SearchFieldProps) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  /** Last value reported or received, to tell external changes (back button, "clear filters") from our own. */
  const known = useRef(value);

  useEffect(() => {
    if (value !== known.current) {
      known.current = value;
      setDraft(value);
    }
  }, [value]);

  const commit = (next: string) => {
    const trimmed = next.trim();
    if (trimmed === known.current) return;
    known.current = trimmed;
    latest.current(trimmed || undefined);
  };
  useEffect(() => {
    const timer = setTimeout(() => commit(draft), 300);
    return () => clearTimeout(timer);
  }, [draft]);

  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(event) => {
        event.preventDefault();
        commit(draft);
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        maxLength={100}
        onChange={(event) => setDraft(event.target.value)}
        className="h-11 w-full rounded-full bg-secondary pl-11 pr-11 text-base transition-shadow duration-200 placeholder:text-muted-foreground focus:outline-none focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {draft && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          className="absolute right-0.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          onClick={() => {
            setDraft("");
            commit("");
          }}
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      )}
    </form>
  );
}
