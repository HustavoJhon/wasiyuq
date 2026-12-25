import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useLocation, useRouter } from "@tanstack/react-router";
import { ApiClientError } from "@wasiyuq/api-client";
import { petSizeLabels, petSpeciesLabels, type PetStatus, type PublicPet, type ReservedPet } from "@wasiyuq/validation";
import { ChevronLeft, Globe, MapPin, Phone } from "lucide-react";
import { useEffect, type MouseEvent, type ReactNode } from "react";
import { PageMessage } from "../components/page-message";
import { PetGallery } from "../components/pets/pet-gallery";
import { PetPhoto } from "../components/pets/pet-photo";
import { PetStatusLabel } from "../components/pets/pet-status";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { adoptionCheckQuery } from "../lib/adoptions";
import { errorMessage } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { formatAge, genderLabel, petFromCatalog, petTransitionName, placeOf, publicPetQuery } from "../lib/pets";

const route = getRouteApi("/public/mascotas/$slug");
const reservedSizes = [[null, "320px"]] as const;
const columns = "mt-4 grid gap-8 sm:mt-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16";

export function PetDetailPage() {
  const { slug } = route.useParams();
  const navigate = route.useNavigate();
  const queryClient = useQueryClient();
  const { data: pet, error, isPlaceholderData, refetch } = useQuery({
    ...publicPetQuery(slug),
    // Photo and name are already known when coming from the catalog: show them at once.
    placeholderData: () => petFromCatalog(queryClient, slug),
  });

  // Opened inside the app with a previous name or the permanent id: show the current address, without a history entry.
  const canonical = pet && !isPlaceholderData && pet.slug !== slug ? pet.slug : null;
  useEffect(() => {
    if (!canonical) return;
    queryClient.setQueryData(publicPetQuery(canonical).queryKey, queryClient.getQueryData(publicPetQuery(slug).queryKey));
    void navigate({ params: { slug: canonical }, state: true, replace: true });
  }, [canonical, slug, navigate, queryClient]);

  return (
    <div className="container pt-4 sm:pt-8">
      <BackToCatalog />
      {pet?.status === "withheld" ? <Reserved pet={pet} /> : pet ? <Detail pet={pet} partial={isPlaceholderData} /> : error ? <Failure error={error} retry={refetch} /> : <Loading />}
    </div>
  );
}

/** Returns to the same results and scroll position when the visitor came from them. */
function BackToCatalog() {
  const router = useRouter();
  const from = useLocation({ select: (location) => location.state.catalog });
  const goBack = (event: MouseEvent) => {
    if (!from || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.history.back();
  };
  return (
    <Link
      to="/mascotas"
      search={from ?? {}}
      onClick={goBack}
      className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 pr-3 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronLeft aria-hidden className="h-4 w-4" /> {from && Object.values(from).some(Boolean) ? "Volver a los resultados" : "Todas las mascotas"}
    </Link>
  );
}

const unavailable: Partial<Record<PetStatus, string>> = {
  in_process: "Alguien ya inició el proceso para adoptarle.",
  adopted: "Ya encontró un hogar.",
};

/** All the server tells about a reserved pet: what it is called, what it looks like and that it is not available. */
function Reserved({ pet }: { pet: ReservedPet }) {
  return (
    <article className="mx-auto max-w-md pt-4 text-center sm:pt-8">
      <title>{`${pet.name} · WASIYUQ`}</title>
      <meta name="robots" content="noindex" />
      <div className="mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-3xl">
        <PetPhoto image={pet.cover} alt={pet.name} boxSizes={reservedSizes} priority />
      </div>
      <PetStatusLabel status={pet.status} className="mt-8" />
      <h1 className="mt-2 break-words text-display">{pet.name}</h1>
      <p className="mt-3 text-pretty leading-relaxed text-muted-foreground">Por ahora no está disponible para adopción. Si vuelve a publicarse, verás aquí toda su información.</p>
      <Button asChild className="mt-8">
        <Link to="/mascotas" search={{ species: pet.species }}>
          Ver {petSpeciesLabels[pet.species].many.toLowerCase()} en adopción
        </Link>
      </Button>
    </article>
  );
}

function Detail({ pet, partial }: { pet: PublicPet; partial: boolean }) {
  const place = placeOf(pet.publisher);
  const notice = unavailable[pet.status];
  const facts: [string, string | null][] = [
    ["Edad", formatAge(pet) ?? "Sin registrar"],
    ["Sexo", genderLabel(pet.gender) ?? "Sin registrar"],
    ["Tamaño", petSizeLabels[pet.size]],
    ["Especie", petSpeciesLabels[pet.species].one],
    ["Raza", pet.breed],
    ["Color", pet.color],
  ];
  return (
    <article className={columns} aria-busy={partial}>
      <title>{`${pet.name} · WASIYUQ`}</title>
      <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <PetGallery key={pet.id} name={pet.name} images={pet.images} transitionName={petTransitionName(pet.slug)} />
      </div>
      <div className="min-w-0">
        <PetStatusLabel status={pet.status} />
        <h1 className="mt-2 break-words text-display">{pet.name}</h1>
        {place && (
          <p className="mt-2 flex items-center gap-1.5 text-muted-foreground">
            <MapPin aria-hidden className="h-4 w-4 shrink-0" /> {place}
          </p>
        )}
        {notice && (
          <p className="mt-6 rounded-2xl bg-muted p-4 text-sm leading-relaxed">
            {notice}{" "}
            <Link to="/mascotas" className="font-medium text-primary underline underline-offset-4">
              Ver mascotas disponibles
            </Link>
          </p>
        )}
        {pet.status === "available" && <ApplyAction pet={pet} />}
        <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-y py-6 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 break-words font-medium">{value}</dd>
                </div>
              ),
          )}
        </dl>
        {partial ? (
          <div className="mt-10 grid gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-20" />
          </div>
        ) : (
          <>
            {pet.description && <Section title={`Sobre ${pet.name}`}>{pet.description}</Section>}
            <Section title="Salud">{pet.healthSummary ?? <span className="text-muted-foreground">Quien publica todavía no registró información sanitaria.</span>}</Section>
            <PublisherSection pet={pet} />
          </>
        )}
      </div>
    </article>
  );
}

/** Visitors sign in on the way to the form; the server decides again when it is sent. */
function ApplyAction({ pet }: { pet: PublicPet }) {
  const { data: session } = authClient.useSession();
  const { data: check } = useQuery({ ...adoptionCheckQuery(pet.id), enabled: Boolean(session?.user.emailVerified) });
  if (check?.blocked === "own_team") return null;
  return (
    <div className="mt-6">
      {check?.adoptionId ? (
        <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
          <Link to="/app/applications/$adoptionId" params={{ adoptionId: check.adoptionId }}>
            Ver mi solicitud
          </Link>
        </Button>
      ) : (
        <Button asChild size="lg" className="w-full sm:w-auto">
          <Link to="/mascotas/$slug/postular" params={{ slug: pet.slug }}>
            Quiero adoptar
          </Link>
        </Button>
      )}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-9">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    <div className="mt-2 max-w-prose whitespace-pre-line text-pretty break-words leading-relaxed text-foreground/85">{children}</div>
  </section>
);

function PublisherSection({ pet }: { pet: PublicPet }) {
  const { publisher } = pet;
  return (
    <section className="mt-10 rounded-2xl bg-muted p-6">
      <h2 className="text-sm text-muted-foreground">Publicado por</h2>
      <p className="mt-1 break-words text-lg font-semibold tracking-tight">{publisher.name}</p>
      {publisher.bio && <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-foreground/80">{publisher.bio}</p>}
      {(publisher.phone || publisher.website) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {publisher.phone && (
            <Button asChild variant="outline">
              <a href={`tel:${publisher.phone.replace(/[^\d+]/g, "")}`}>
                <Phone aria-hidden /> Llamar
              </a>
            </Button>
          )}
          {publisher.website && (
            <Button asChild variant="outline">
              <a href={publisher.website} target="_blank" rel="noopener noreferrer nofollow">
                <Globe aria-hidden /> Sitio web <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

const Loading = () => (
  <div className={columns} aria-busy="true">
    <Skeleton className="aspect-square rounded-3xl sm:aspect-[5/4]" />
    <div>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-4 h-12 w-2/3" />
      <Skeleton className="mt-8 h-40 w-full" />
    </div>
  </div>
);

function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const missing = error instanceof ApiClientError && error.status === 404;
  const title = missing ? "Esta mascota ya no está publicada" : "No pudimos cargar la ficha";
  return (
    <>
      <title>{`${title} · WASIYUQ`}</title>
      <PageMessage
        alert
        heading="h1"
        title={title}
        text={missing ? "Puede que el enlace haya cambiado o que la publicación se haya retirado." : errorMessage(error)}
        action={
          missing ? (
            <Button asChild>
              <Link to="/mascotas">Ver mascotas en adopción</Link>
            </Button>
          ) : (
            <Button onClick={retry}>Reintentar</Button>
          )
        }
      />
    </>
  );
}
