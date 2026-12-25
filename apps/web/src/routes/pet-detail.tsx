import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { petSizeLabels, petSpeciesLabels, type PublicPet } from "@wasiyuq/validation";
import { ApiClientError } from "@wasiyuq/api-client";
import { ChevronLeft, Globe, MapPin, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { PetGallery } from "../components/pets/pet-gallery";
import { PetStatusLabel } from "../components/pets/pet-status";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { errorMessage } from "../lib/api";
import { formatAge, genderLabel, placeOf, publicPetQuery } from "../lib/pets";

const route = getRouteApi("/public/mascotas/$slug");
const columns = "mt-6 grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16";

export function PetDetailPage() {
  const { slug } = route.useParams();
  const { data: pet, error, refetch } = useQuery(publicPetQuery(slug));

  return (
    <div className="container pt-6 sm:pt-10">
      <Link to="/mascotas" className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Todas las mascotas
      </Link>
      {pet ? <Detail pet={pet} /> : error ? <Failure error={error} retry={refetch} /> : <Loading />}
    </div>
  );
}

function Detail({ pet }: { pet: PublicPet }) {
  const facts: [string, string | null][] = [
    ["Especie", petSpeciesLabels[pet.species].one],
    ["Raza", pet.breed],
    ["Edad", formatAge(pet)],
    ["Sexo", genderLabel(pet.gender)],
    ["Tamaño", petSizeLabels[pet.size]],
    ["Color", pet.color],
  ];
  return (
    <article className={columns}>
      <title>{`${pet.name} · WASIYUQ`}</title>
      <div className="min-w-0">
        <PetGallery key={pet.id} name={pet.name} images={pet.images} />
      </div>
      <div className="min-w-0">
        <PetStatusLabel status={pet.status} />
        <h1 className="mt-3 break-words text-display">{pet.name}</h1>
        <dl className="mt-8 divide-y border-y">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 py-3.5 text-[0.9375rem]">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words text-right font-medium">{value ?? <span className="font-normal text-muted-foreground">Sin registrar</span>}</dd>
            </div>
          ))}
        </dl>
        {pet.description && <Section title={`Sobre ${pet.name}`}>{pet.description}</Section>}
        <Section title="Salud">{pet.medicalNotes ?? <span className="text-muted-foreground">Quien publica todavía no registró información sanitaria.</span>}</Section>
        <PublisherSection pet={pet} />
      </div>
    </article>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-10">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    <div className="mt-2.5 whitespace-pre-line break-words leading-relaxed text-foreground/85">{children}</div>
  </section>
);

function PublisherSection({ pet }: { pet: PublicPet }) {
  const { publisher } = pet;
  const place = placeOf(publisher);
  return (
    <section className="mt-10 rounded-2xl bg-muted p-6">
      <h2 className="text-sm text-muted-foreground">Publicado por</h2>
      <p className="mt-1 break-words text-lg font-semibold tracking-tight">{publisher.name}</p>
      {place && (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin aria-hidden className="h-4 w-4 shrink-0" /> {place}
        </p>
      )}
      {publisher.bio && <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-foreground/80">{publisher.bio}</p>}
      {(publisher.phone || publisher.website) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {publisher.phone && (
            <Button asChild>
              <a href={`tel:${publisher.phone.replace(/[^\d+]/g, "")}`}>
                <Phone aria-hidden /> Llamar
              </a>
            </Button>
          )}
          {publisher.website && (
            <Button asChild variant="outline">
              <a href={publisher.website} target="_blank" rel="noopener noreferrer nofollow">
                <Globe aria-hidden /> Sitio web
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
      <Skeleton className="mt-8 h-72 w-full" />
    </div>
  </div>
);

function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const missing = error instanceof ApiClientError && error.status === 404;
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-3 py-24 text-center">
      <h1 className="text-title">{missing ? "Esta mascota ya no está publicada" : "No pudimos cargar la ficha"}</h1>
      <p className="leading-relaxed text-muted-foreground">{missing ? "Puede que el enlace haya cambiado o que la publicación se haya retirado." : errorMessage(error)}</p>
      <div className="mt-3">
        {missing ? (
          <Button asChild>
            <Link to="/mascotas">Ver mascotas en adopción</Link>
          </Button>
        ) : (
          <Button onClick={retry}>Reintentar</Button>
        )}
      </div>
    </div>
  );
}
