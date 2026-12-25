import type { Pagination as PaginationInfo } from "@wasiyuq/validation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./ui/button";

export function Pagination({ info, onChange }: { info: PaginationInfo; onChange: (page: number) => void }) {
  if (info.totalPages <= 1) return null;
  return (
    <nav aria-label="Paginación" className="flex items-center justify-center gap-4">
      <Button variant="outline" size="icon" aria-label="Página anterior" disabled={info.page <= 1} onClick={() => onChange(info.page - 1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
        Página {info.page} de {info.totalPages}
      </span>
      <Button variant="outline" size="icon" aria-label="Página siguiente" disabled={info.page >= info.totalPages} onClick={() => onChange(info.page + 1)}>
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}
