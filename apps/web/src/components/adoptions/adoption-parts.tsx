import { Link } from "@tanstack/react-router";
import { housingOwnershipLabels, housingTypeLabels, type AdoptionAnswers, type AdoptionPet, type AdoptionStatus } from "@wasiyuq/validation";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { PetPhoto } from "../pets/pet-photo";
import { Skeleton } from "../ui/skeleton";
import { AdoptionStatusLabel } from "./adoption-status";

const thumbSizes = [[null, "64px"]] as const;

interface AdoptionRowProps {
  pet: AdoptionPet;
  status: AdoptionStatus;
  detail: ReactNode;
  /** Absent: the row has nothing more to show. */
  link?: (props: { className: string; children: ReactNode }) => ReactNode;
}

export function AdoptionRow({ pet, status, detail, link }: AdoptionRowProps) {
  const name = (
    <>
      {link && <span className="absolute inset-0 rounded-xl transition-colors md:-inset-x-3 md:inset-y-1 md:group-hover/link:bg-foreground/[0.035] group-focus-within/link:ring-4 group-focus-within/link:ring-ring/50" />}
      {pet.name}
    </>
  );
  const className = "font-medium tracking-tight focus:outline-none";
  return (
    <li className="group/link relative flex items-center gap-4 py-3">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
        <PetPhoto image={pet.cover} alt="" boxSizes={thumbSizes} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate">{link ? link({ className, children: name }) : <span className={className}>{name}</span>}</div>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">{detail}</p>
        <AdoptionStatusLabel status={status} className="mt-1 sm:hidden" />
      </div>
      <AdoptionStatusLabel status={status} className="hidden w-28 sm:inline-flex" />
      {link && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground/60" />}
    </li>
  );
}

export const LoadingRows = () =>
  Array.from({ length: 4 }, (_, i) => (
    <li key={i} className="flex items-center gap-4 py-3">
      <Skeleton className="h-16 w-16 rounded-xl" />
      <div className="flex-1">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-2 h-3.5 w-48" />
      </div>
    </li>
  ));

/** Photo and name of the pet, linked to its public page while it has one. */
export function PetHeading({ pet, published, children }: { pet: AdoptionPet; published: boolean; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl">
        <PetPhoto image={pet.cover} alt="" boxSizes={[[null, "80px"]]} />
      </div>
      <div className="min-w-0">
        <h1 className="break-words text-title">{pet.name}</h1>
        {children}
        {published && (
          <Link to="/mascotas/$slug" params={{ slug: pet.slug }} className="mt-1 inline-flex min-h-6 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
            Ver ficha
          </Link>
        )}
      </div>
    </div>
  );
}

const yesNo = (value: boolean | null) => (value === null ? null : value ? "Sí" : "No");

/** `own`: shown to the person who wrote them. */
export function Answers({ answers, own }: { answers: AdoptionAnswers; own?: boolean }) {
  const texts: [string, string | null][] = [
    [own ? "Por qué quieres adoptar" : "Por qué quiere adoptar", answers.motivation],
    [own ? "Qué te llamó la atención" : "Qué le llamó la atención", answers.whyThisPet],
    [own ? "Con quién vives" : "Con quién vive", answers.familyComposition],
    ["Otras mascotas", answers.otherPets],
    ["Plan veterinario", answers.veterinaryPlan],
  ];
  const facts: [string, string | null][] = [
    ["Vivienda", [housingTypeLabels[answers.housingType], answers.housingOwnership && housingOwnershipLabels[answers.housingOwnership].toLowerCase()].filter(Boolean).join(", ")],
    ["Patio o jardín", yesNo(answers.hasYard)],
    ["Niños en casa", yesNo(answers.hasChildren)],
    ["Experiencia con mascotas", yesNo(answers.experienceWithPets)],
    ["Horas sin compañía al día", answers.hoursAlone === null ? null : String(answers.hoursAlone)],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y py-6 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 break-words font-medium">{value ?? <span className="font-normal text-muted-foreground">Sin respuesta</span>}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-6 grid gap-6">
        {texts.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 max-w-prose whitespace-pre-line break-words leading-relaxed">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </>
  );
}
