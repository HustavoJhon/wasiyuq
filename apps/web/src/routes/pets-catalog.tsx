import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { petGenderLabels, petGenders, petSizeLabels, petSizes, petSpecies, petSpeciesLabels, type PublicPetSummary } from "@wasiyuq/validation";
import { SlidersHorizontal } from "lucide-react";
import { PageMessage } from "../components/page-message";
import { Pagination } from "../components/pagination";
import { PetPhoto } from "../components/pets/pet-photo";
import { FilterPill, ScrollRow } from "../components/scroll-row";
import { SearchField } from "../components/search-field";
import { Button } from "../components/ui/button";
import { ChoiceGroup } from "../components/ui/choice-group";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../components/ui/dialog";
import { Select } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { errorMessage } from "../lib/api";
import { catalogQuery, petCount, petTransitionName, placeOf, summarize, type CatalogSearch } from "../lib/pets";
import { cn } from "../lib/utils";

const route = getRouteApi("/public/mascotas");
const grid = "grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-y-12";
const pill = "h-10 w-auto rounded-full border-transparent bg-secondary pl-4 text-sm";
const tileSizes = [
  ["(min-width: 1024px)", "270px"],
  ["(min-width: 768px)", "33vw"],
  [null, "50vw"],
] as const;

/** One definition for the inline controls (tablet and desktop) and the sheet (phones). */
const filters = [
  { key: "size", label: "Tamaño", any: "Cualquiera", options: petSizes.map((value) => ({ value, label: petSizeLabels[value] })) },
  { key: "gender", label: "Sexo", any: "Cualquiera", options: petGenders.map((value) => ({ value, label: petGenderLabels[value] })) },
] as const;
const orders = [
  { value: "", label: "Recientes" },
  { value: "oldest", label: "Más antiguas" },
];

export function PetsCatalogPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data, error, isPending, isPlaceholderData, refetch } = useQuery(catalogQuery(search));

  /** Changing any filter goes back to the first page. */
  const filter = (changes: Partial<CatalogSearch>) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...changes }), replace: true, resetScroll: false });
  const setFilter = (key: "size" | "gender" | "sort") => (value: string) => filter({ [key]: value || undefined });
  const clear = () => void navigate({ search: {}, replace: true, resetScroll: false });
  const filtered = Boolean(search.species || search.size || search.gender || search.search);
  const inSheet = [search.size, search.gender, search.sort].filter(Boolean).length;
  const counts = data?.speciesCounts;
  const everySpecies = counts && Object.values(counts).reduce((sum, n) => sum + n, 0);
  const found = data && petCount(data.pagination.total);

  return (
    <div className="container pt-10 sm:pt-20">
      <title>Mascotas en adopción · WASIYUQ</title>
      <header className="max-w-2xl">
        <h1 className="text-display">Hay alguien esperando por ti.</h1>
        <p className="mt-3 text-pretty text-lg leading-relaxed text-muted-foreground sm:mt-4">Mascotas de refugios y familias de Cusco que buscan un hogar responsable.</p>
      </header>

      <section aria-label="Filtros" className="mt-7 grid gap-3 sm:mt-12 sm:gap-4">
        <ScrollRow role="group" aria-label="Especie" active={search.species} className="lg:mx-0 lg:px-0">
          <FilterPill selected={!search.species} amount={everySpecies} onClick={() => filter({ species: undefined })}>
            Todas
          </FilterPill>
          {petSpecies.map((species) => (
            <FilterPill key={species} selected={search.species === species} amount={counts?.[species]} onClick={() => filter({ species })}>
              {petSpeciesLabels[species].many}
            </FilterPill>
          ))}
        </ScrollRow>

        <div className="flex items-center gap-2">
          <SearchField label="Buscar por nombre o raza" placeholder="Nombre o raza" value={search.search} onChange={(value) => filter({ search: value })} className="min-w-0 flex-1 sm:max-w-72" />
          {filters.map(({ key, label, options }) => (
            <Select key={key} aria-label={label} className={cn(pill, "hidden sm:flex")} value={search[key] ?? ""} onChange={(event) => setFilter(key)(event.target.value)}>
              <option value="">{label}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ))}
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary" className="sm:hidden">
                <SlidersHorizontal aria-hidden /> Filtros{inSheet > 0 && <span className="tabular-nums">({inSheet})</span>}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Filtros</DialogTitle>
              <DialogDescription className="sr-only">Los resultados se actualizan al elegir.</DialogDescription>
              {filters.map(({ key, label, any, options }) => (
                <ChoiceGroup key={key} legend={label} name={key} value={search[key] ?? ""} onValueChange={setFilter(key)} options={[{ value: "", label: any }, ...options]} />
              ))}
              <ChoiceGroup legend="Orden" name="sort" value={search.sort ?? ""} onValueChange={setFilter("sort")} options={orders} />
              <DialogClose asChild>
                <Button size="lg" className="mt-2">
                  {found ? `Ver ${found}` : "Ver resultados"}
                </Button>
              </DialogClose>
            </DialogContent>
          </Dialog>
        </div>
      </section>

      <section aria-label="Resultados" aria-busy={isPending || isPlaceholderData} className="mt-5 sm:mt-8">
        <div className="mb-4 flex min-h-10 items-center gap-4 text-sm">
          <p role="status" className="tabular-nums text-muted-foreground">
            {found}
          </p>
          {filtered && (
            <button type="button" onClick={clear} className="h-10 rounded-full font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Quitar filtros
            </button>
          )}
          <Select aria-label="Orden" className={cn(pill, "ml-auto hidden bg-transparent sm:flex")} value={search.sort ?? ""} onChange={(event) => setFilter("sort")(event.target.value)}>
            {orders.map((order) => (
              <option key={order.value} value={order.value}>
                {order.label}
              </option>
            ))}
          </Select>
        </div>

        {isPending ? (
          <div className={grid}>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i}>
                <Skeleton className="aspect-[4/5] rounded-2xl" />
                <Skeleton className="mt-4 h-4 w-1/2" />
                <Skeleton className="mt-2 h-3.5 w-3/4" />
              </div>
            ))}
          </div>
        ) : !data ? (
          <PageMessage alert title="No pudimos cargar las mascotas" text={errorMessage(error)} action={<Button onClick={() => refetch()}>Reintentar</Button>} />
        ) : data.pets.length > 0 ? (
          <>
            <ul className={cn(grid, "transition-opacity duration-200", isPlaceholderData && "opacity-60")}>
              {data.pets.map((pet, index) => (
                <li key={pet.id} className="min-w-0">
                  <PetTile pet={pet} from={search} priority={index < 4} />
                </li>
              ))}
            </ul>
            <div className="mt-16">
              <Pagination info={data.pagination} onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) })} />
            </div>
          </>
        ) : filtered || search.page ? (
          <PageMessage
            title="Nadie coincide con esa búsqueda"
            text="Prueba con menos filtros: quizá tu compañero ideal es distinto de lo que imaginas."
            action={
              <Button variant="secondary" onClick={clear}>
                Ver todas las mascotas
              </Button>
            }
          />
        ) : (
          <PageMessage title="Por ahora no hay mascotas en adopción" text="Vuelve pronto: los refugios publican nuevas mascotas con frecuencia." />
        )}
      </section>
    </div>
  );
}

/** The photo is the content: no frame, no shadow, two lines of text. */
function PetTile({ pet, from, priority }: { pet: PublicPetSummary; from: CatalogSearch; priority: boolean }) {
  const place = placeOf(pet.publisher);
  return (
    <Link
      to="/mascotas/$slug"
      params={{ slug: pet.slug }}
      state={{ catalog: from }}
      viewTransition
      className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:ring-offset-4"
    >
      <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-secondary" style={{ viewTransitionName: petTransitionName(pet.slug) }}>
        <PetPhoto image={pet.cover} alt={`Foto de ${pet.name}`} ratio={0.8} boxSizes={tileSizes} priority={priority} className="transition-transform duration-700 ease-spring group-hover:scale-[1.03]" />
      </div>
      <h2 className="mt-3.5 truncate text-[1.0625rem] font-semibold tracking-tight">{pet.name}</h2>
      <p className="mt-0.5 truncate text-sm text-muted-foreground">{summarize(pet)}</p>
      {place && <p className="mt-0.5 truncate text-sm text-muted-foreground">{place}</p>}
    </Link>
  );
}
