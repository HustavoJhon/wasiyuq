import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { petStatuses, petStatusLabels, type Pet } from "@wasiyuq/validation";
import { ChevronRight, Eye, EyeOff, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageMessage } from "../components/page-message";
import { Pagination } from "../components/pagination";
import { PetPhoto } from "../components/pets/pet-photo";
import { PetStateLabel } from "../components/pets/pet-status";
import { FilterPill, ScrollRow } from "../components/scroll-row";
import { SearchField } from "../components/search-field";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { api, errorMessage, queryKeys } from "../lib/api";
import { organizationPetsQuery, petKeys, summarize, type ManagementSearch } from "../lib/pets";
import { cn } from "../lib/utils";

const thumbSizes = [[null, "64px"]] as const;
const route = getRouteApi("/app/organizations/$orgId/pets");

/** Pause or resume a publication, with immediate feedback and a way back. */
export function usePublication(orgId: string) {
  const queryClient = useQueryClient();
  const publication = useMutation({
    mutationFn: ({ pet, status }: { pet: Pet; status: "available" | "withheld"; undo?: boolean }) => api.changePetStatus(orgId, pet.id, status),
    onSuccess: ({ pet }, { undo }) => {
      const published = pet.status === "available";
      toast.success(published ? `${pet.name} ya aparece en el catálogo` : `${pet.name} dejó de aparecer en el catálogo`, {
        action: undo ? undefined : { label: "Deshacer", onClick: () => publication.mutate({ pet, status: published ? "withheld" : "available", undo: true }) },
      });
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: petKeys.organization(orgId) }), queryClient.invalidateQueries({ queryKey: petKeys.catalog })]),
  });
  return publication;
}

export function OrganizationPetsPage() {
  const { orgId } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data: detail } = useQuery({ queryKey: queryKeys.organization(orgId), queryFn: () => api.organization(orgId) });
  const { data, error, isPending, isPlaceholderData } = useQuery(organizationPetsQuery(orgId, search));
  const publication = usePublication(orgId);
  const can = (permission: "pets:create" | "pets:update" | "pets:view-health-notes") => detail?.permissions.includes(permission) ?? false;

  const filter = (changes: Partial<ManagementSearch>) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...changes }), replace: true });
  const counts = data?.statusCounts;
  const archivedCount = data?.archivedCount ?? 0;
  const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : undefined;

  if (error && !data) {
    return (
      <PageMessage
        alert
        heading="h1"
        title="No pudimos cargar las mascotas"
        text={errorMessage(error)}
        action={
          <Button asChild variant="secondary">
            <Link to="/app">Ir al inicio</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div>
      <title>Mascotas · WASIYUQ</title>
      <header className="flex items-start justify-between gap-4 sm:items-end">
        <div className="min-w-0">
          <h1 className="text-title">Mascotas</h1>
          {detail && <p className="mt-1 truncate text-muted-foreground">{detail.organization.kind === "personal" ? "Espacio personal" : detail.organization.name}</p>}
        </div>
        {can("pets:create") && (
          <Button asChild className="shrink-0">
            <Link to="/app/organizations/$orgId/pets/new" params={{ orgId }}>
              <Plus aria-hidden /> Nueva mascota
            </Link>
          </Button>
        )}
      </header>

      {total === 0 && archivedCount === 0 && !isPlaceholderData ? (
        <PageMessage
          title="Aún no hay mascotas"
          text={can("pets:create") ? "Registra la primera con sus fotos y aparecerá en el catálogo público." : "Cuando el equipo registre mascotas, las verás aquí."}
        />
      ) : (
        <>
          <div className="mt-8 flex flex-col-reverse gap-4 xl:flex-row xl:items-center xl:justify-between">
            <ScrollRow role="group" aria-label="Estado" active={search.archived ? "archived" : search.status} className="md:mx-0 md:px-0">
              {[undefined, ...petStatuses].map((status) => (
                <FilterPill key={status ?? "all"} selected={!search.archived && search.status === status} amount={status ? counts?.[status] : total} onClick={() => filter({ status, archived: undefined })}>
                  {status ? petStatusLabels[status] : "Todas"}
                </FilterPill>
              ))}
              {(archivedCount > 0 || search.archived) && (
                <FilterPill selected={search.archived === true} amount={archivedCount} onClick={() => filter({ status: undefined, archived: true })}>
                  Archivadas
                </FilterPill>
              )}
            </ScrollRow>
            <SearchField label="Buscar mascota" placeholder="Nombre o raza" value={search.search} onChange={(value) => filter({ search: value })} className="w-full xl:w-64" />
          </div>

          <ul aria-label="Mascotas" aria-busy={isPending || isPlaceholderData} className={cn("mt-4 divide-y transition-opacity", isPlaceholderData && "opacity-60")}>
            {isPending &&
              Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="flex items-center gap-4 py-3">
                  <Skeleton className="h-16 w-16 rounded-xl" />
                  <div className="flex-1">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="mt-2 h-3.5 w-48" />
                  </div>
                </li>
              ))}
            {data?.pets.map((pet) => (
              <PetRow
                key={pet.id}
                pet={pet}
                orgId={orgId}
                editable={can("pets:update")}
                managed={can("pets:update") || can("pets:view-health-notes")}
                pending={publication.isPending && publication.variables.pet.id === pet.id}
                onPublish={(status) => publication.mutate({ pet, status })}
              />
            ))}
          </ul>
          {data?.pets.length === 0 && (
            <PageMessage
              title={search.archived && !search.search ? "No hay mascotas archivadas" : Object.values(search).some(Boolean) ? "Sin coincidencias" : "No hay mascotas activas"}
              text={search.archived && !search.search ? "Las que archives aparecerán aquí y podrás restaurarlas." : Object.values(search).some(Boolean) ? "Ninguna mascota coincide con estos filtros." : "Todas están archivadas."}
              action={
                <Button variant="secondary" onClick={() => void navigate({ search: {}, replace: true })}>
                  Quitar filtros
                </Button>
              }
            />
          )}
          {data && (
            <div className="mt-8">
              <Pagination info={data.pagination} onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) })} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface PetRowProps {
  pet: Pet;
  orgId: string;
  editable: boolean;
  /** Has something to do or read in the management page; otherwise the row opens the public one. */
  managed: boolean;
  pending: boolean;
  onPublish: (status: "available" | "withheld") => void;
}

function PetRow({ pet, orgId, editable, managed, pending, onPublish }: PetRowProps) {
  const next = pet.archive ? null : pet.status === "available" ? "withheld" : pet.status === "withheld" ? "available" : null;
  const name = (
    <>
      {/* The whole row is the link; other controls sit above it. */}
      <span className="absolute inset-0 rounded-xl transition-colors md:-inset-x-3 md:inset-y-1 md:group-hover/link:bg-foreground/[0.035] group-focus-within/link:ring-4 group-focus-within/link:ring-ring/50" />
      {pet.name}
    </>
  );
  const linkClass = "font-medium tracking-tight focus:outline-none";
  return (
    <li className="group/link relative flex items-center gap-4 py-3">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
        <PetPhoto image={pet.images[0]} alt="" boxSizes={thumbSizes} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate">
          {managed || pet.archive ? (
            <Link to="/app/organizations/$orgId/pets/$petId" params={{ orgId, petId: pet.id }} className={linkClass}>
              {name}
            </Link>
          ) : (
            <Link to="/mascotas/$slug" params={{ slug: pet.slug }} className={linkClass}>
              {name}
            </Link>
          )}
        </div>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">{summarize(pet)}</p>
        <PetStateLabel pet={pet} className="mt-1 sm:hidden" />
      </div>
      <PetStateLabel pet={pet} className="hidden w-28 sm:inline-flex" />
      {editable && (
        <div className="relative hidden w-28 justify-end sm:flex">
          {next && (
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => onPublish(next)} aria-label={`${next === "available" ? "Publicar" : "Reservar"} a ${pet.name}`}>
              {next === "available" ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
              {next === "available" ? "Publicar" : "Reservar"}
            </Button>
          )}
        </div>
      )}
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground/60" />
    </li>
  );
}
