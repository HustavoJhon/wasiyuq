import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  petGenderLabels,
  petGenders,
  petSizeLabels,
  petSizes,
  petSpecies,
  petSpeciesLabels,
  type PublicPetSummary,
} from "@wasiyuq/validation";
import { Pagination } from "../components/pagination";
import { PetPhoto } from "../components/pets/pet-photo";
import { SearchField } from "../components/search-field";
import { Button } from "../components/ui/button";
import { Select } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { errorMessage } from "../lib/api";
import { catalogQuery, placeOf, summarize, type CatalogSearch } from "../lib/pets";
import { cn } from "../lib/utils";

const route = getRouteApi("/public/mascotas");
const grid = "grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-y-12";
const pill = "h-11 w-auto rounded-full border-transparent bg-secondary pl-4 text-sm sm:h-10";

export function PetsCatalogPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data, error, isPending, isPlaceholderData, refetch } = useQuery(catalogQuery(search));

  /** Changing any filter goes back to the first page. */
  const filter = (changes: Partial<CatalogSearch>) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...changes }), replace: true, resetScroll: false });
  const filtered = Boolean(search.species || search.size || search.gender || search.search);
  const counts = data?.speciesCounts;
  const available = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : null;

  return (
    <div className="container pt-12 sm:pt-20">
      <title>Mascotas en adopción · WASIYUQ</title>
      <header className="max-w-2xl">
        <h1 className="text-display">Hay alguien esperando por ti.</h1>
        <p className="mt-4 min-h-7 text-lg leading-relaxed text-muted-foreground">
          {available === null ? "" : available === 1 ? "1 mascota busca un hogar responsable." : `${available} mascotas buscan un hogar responsable.`}
        </p>
      </header>

      <section aria-label="Filtros" className="mt-10 grid gap-4 sm:mt-14">
        <div className="scrollbar-none -mx-5 flex gap-1 overflow-x-auto px-5 lg:mx-0 lg:px-0" role="group" aria-label="Especie">
          {[undefined, ...petSpecies].map((species) => {
            const active = search.species === species;
            const total = species ? counts?.[species] : available;
            return (
              <button
                key={species ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => filter({ species })}
                className={cn(
                  "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10",
                  active ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                {species ? petSpeciesLabels[species].many : "Todas"}
                {typeof total === "number" && <span className={cn("tabular-nums", active ? "opacity-70" : "opacity-80")}>{total}</span>}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField label="Buscar por nombre o raza" placeholder="Nombre o raza" value={search.search} onChange={(value) => filter({ search: value })} className="w-full sm:w-72" />
          <Select aria-label="Tamaño" className={pill} value={search.size ?? ""} onChange={(e) => filter({ size: (e.target.value || undefined) as CatalogSearch["size"] })}>
            <option value="">Tamaño</option>
            {petSizes.map((size) => (
              <option key={size} value={size}>
                {petSizeLabels[size]}
              </option>
            ))}
          </Select>
          <Select aria-label="Sexo" className={pill} value={search.gender ?? ""} onChange={(e) => filter({ gender: (e.target.value || undefined) as CatalogSearch["gender"] })}>
            <option value="">Sexo</option>
            {petGenders.map((gender) => (
              <option key={gender} value={gender}>
                {petGenderLabels[gender]}
              </option>
            ))}
          </Select>
          <Select aria-label="Orden" className={cn(pill, "sm:ml-auto")} value={search.sort ?? ""} onChange={(e) => filter({ sort: e.target.value === "oldest" ? "oldest" : undefined })}>
            <option value="">Recientes</option>
            <option value="oldest">Más antiguas</option>
          </Select>
        </div>
      </section>

      <section aria-label="Resultados" aria-busy={isPending || isPlaceholderData} className="mt-8 sm:mt-10">
        <p role="status" className="sr-only">
          {data && `${data.pagination.total} ${data.pagination.total === 1 ? "resultado" : "resultados"}`}
        </p>
        {error ? (
          <Message title="No pudimos cargar las mascotas" text={errorMessage(error)} action={<Button onClick={() => refetch()}>Reintentar</Button>} />
        ) : isPending ? (
          <div className={grid}>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i}>
                <Skeleton className="aspect-[4/5] rounded-2xl" />
                <Skeleton className="mt-4 h-4 w-1/2" />
                <Skeleton className="mt-2 h-3.5 w-3/4" />
              </div>
            ))}
          </div>
        ) : data.pets.length === 0 ? (
          filtered || search.page ? (
            <Message
              title="Nadie coincide con esa búsqueda"
              text="Prueba con menos filtros: quizá tu compañero ideal es distinto de lo que imaginas."
              action={
                <Button variant="secondary" onClick={() => void navigate({ search: {}, replace: true, resetScroll: false })}>
                  Ver todas las mascotas
                </Button>
              }
            />
          ) : (
            <Message title="Por ahora no hay mascotas en adopción" text="Vuelve pronto: los refugios publican nuevas mascotas con frecuencia." />
          )
        ) : (
          <>
            <ul className={cn(grid, "transition-opacity duration-200", isPlaceholderData && "opacity-60")}>
              {data.pets.map((pet, index) => (
                <li key={pet.id}>
                  <PetTile pet={pet} priority={index < 4} />
                </li>
              ))}
            </ul>
            <div className="mt-16">
              <Pagination info={data.pagination} onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) })} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** The photo is the content: no frame, no shadow, two lines of text. */
function PetTile({ pet, priority }: { pet: PublicPetSummary; priority: boolean }) {
  const place = placeOf(pet.publisher);
  return (
    <Link to="/mascotas/$slug" params={{ slug: pet.slug }} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 focus-visible:ring-offset-4">
      <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-secondary">
        <PetPhoto image={pet.cover} alt={`Foto de ${pet.name}`} priority={priority} className="transition-transform duration-700 ease-spring group-hover:scale-[1.03]" />
      </div>
      <h2 className="mt-3.5 truncate text-[1.0625rem] font-semibold tracking-tight">{pet.name}</h2>
      <p className="mt-0.5 truncate text-sm text-muted-foreground">{summarize(pet)}</p>
      {place && <p className="mt-0.5 truncate text-sm text-muted-foreground">{place}</p>}
    </Link>
  );
}

function Message({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-3 py-20 text-center">
      <img src="/favicon.svg" alt="" width={56} height={56} className="mb-2 rounded-2xl" />
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <p className="leading-relaxed text-muted-foreground">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
