import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { petStatuses, petStatusLabels, type Pet } from "@wasiyuq/validation";
import { ChevronRight, Eye, EyeOff, Plus } from "lucide-react";
import { toast } from "sonner";
import { Pagination } from "../components/pagination";
import { PetPhoto } from "../components/pets/pet-photo";
import { PetStatusLabel } from "../components/pets/pet-status";
import { SearchField } from "../components/search-field";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { api, errorMessage, queryKeys } from "../lib/api";
import { organizationPetsQuery, petKeys, summarize, type ManagementSearch } from "../lib/pets";
import { cn } from "../lib/utils";

const route = getRouteApi("/app/organizations/$orgId/pets");

/** Pause or resume a publication, with immediate feedback. */
export function usePublication(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pet, status }: { pet: Pet; status: "available" | "withheld" }) => api.changePetStatus(orgId, pet.id, status),
    onSuccess: ({ pet }) => toast.success(pet.status === "available" ? `${pet.name} ya aparece en el catálogo` : `${pet.name} dejó de aparecer en el catálogo`),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: petKeys.organization(orgId) }), queryClient.invalidateQueries({ queryKey: petKeys.catalog })]),
  });
}

export function OrganizationPetsPage() {
  const { orgId } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data: detail } = useQuery({ queryKey: queryKeys.organization(orgId), queryFn: () => api.organization(orgId) });
  const { data, error, isPending, isPlaceholderData } = useQuery(organizationPetsQuery(orgId, search));
  const publication = usePublication(orgId);
  const can = (permission: "pets:create" | "pets:update") => detail?.permissions.includes(permission) ?? false;

  const filter = (changes: Partial<ManagementSearch>) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...changes }), replace: true });
  const counts = data?.statusCounts;
  const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : undefined;

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(error)}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div>
      <title>Mascotas · WASIYUQ</title>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-title">Mascotas</h1>
          {detail && <p className="mt-1 truncate text-muted-foreground">{detail.organization.kind === "personal" ? "Espacio personal" : detail.organization.name}</p>}
        </div>
        {can("pets:create") && (
          <Button asChild>
            <Link to="/app/organizations/$orgId/pets/new" params={{ orgId }}>
              <Plus aria-hidden /> Nueva mascota
            </Link>
          </Button>
        )}
      </header>

      {total === 0 && !isPlaceholderData ? (
        <div className="mx-auto grid max-w-sm justify-items-center gap-3 py-24 text-center">
          <img src="/favicon.svg" alt="" width={56} height={56} className="mb-2 rounded-2xl" />
          <h2 className="text-xl font-semibold tracking-tight">Aún no hay mascotas</h2>
          <p className="leading-relaxed text-muted-foreground">
            {can("pets:create") ? "Registra la primera con sus fotos y aparecerá en el catálogo público." : "Cuando el equipo registre mascotas, las verás aquí."}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-col-reverse gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div role="group" aria-label="Estado" className="scrollbar-none -mx-5 flex gap-1 overflow-x-auto px-5 md:mx-0 md:px-0">
              {[undefined, ...petStatuses].map((status) => {
                const active = search.status === status;
                const amount = status ? counts?.[status] : total;
                return (
                  <button
                    key={status ?? "all"}
                    type="button"
                    aria-pressed={active}
                    onClick={() => filter({ status })}
                    className={cn(
                      "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:px-3.5",
                      active ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    {status ? petStatusLabels[status] : "Todas"}
                    {amount !== undefined && <span className="tabular-nums opacity-75">{amount}</span>}
                  </button>
                );
              })}
            </div>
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
                pending={publication.isPending && publication.variables.pet.id === pet.id}
                onPublish={(status) => publication.mutate({ pet, status })}
              />
            ))}
          </ul>
          {data?.pets.length === 0 && <p className="py-16 text-center text-muted-foreground">Ninguna mascota coincide con estos filtros.</p>}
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
  pending: boolean;
  onPublish: (status: "available" | "withheld") => void;
}

function PetRow({ pet, orgId, editable, pending, onPublish }: PetRowProps) {
  const next = pet.status === "available" ? "withheld" : pet.status === "withheld" ? "available" : null;
  const name = (
    <>
      {/* The whole row is the link; other controls sit above it. */}
      <span className="absolute inset-0 rounded-xl transition-colors md:-inset-x-3 md:inset-y-1 md:group-hover/link:bg-foreground/[0.035] group-focus-within/link:ring-4 group-focus-within/link:ring-ring/20" />
      {pet.name}
    </>
  );
  const linkClass = "font-medium tracking-tight focus:outline-none";
  return (
    <li className="group/link relative flex items-center gap-4 py-3">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
        <PetPhoto image={pet.images[0]} alt="" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate">
          {editable ? (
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
        <PetStatusLabel status={pet.status} className="mt-1 sm:hidden" />
      </div>
      <PetStatusLabel status={pet.status} className="hidden w-28 sm:inline-flex" />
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
