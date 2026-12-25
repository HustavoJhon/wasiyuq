import type { AdoptionAnswers, ManualPetStatus, OrganizationRole, PetStatus } from "@wasiyuq/validation";
import type { PetInput } from "@wasiyuq/module-pets";

/** Fictional demo data. Accounts use the reserved `.test` domain and phone numbers that cannot exist. */
export const DEMO_PASSWORD = "demo-wasiyuq-2026";

export interface DemoAccount {
  name: string;
  email: string;
  /** Extra memberships in demo organizations. */
  memberOf?: { organization: string; role: OrganizationRole };
}
export type DemoPet = PetInput & { status?: ManualPetStatus | Extract<PetStatus, "in_process" | "adopted">; photos: string[]; healthNotes?: string };
export interface DemoOrganization {
  owner: string;
  /** null: the owner's personal space. */
  profile: { name: string; bio: string; city: string; region: string; website: string; phone: string } | null;
  pets: DemoPet[];
}

const SAN_ROQUE = "Refugio San Roque (demo)";

export const demoAccounts: DemoAccount[] = [
  { name: "Demo Refugio", email: "refugio@demo.wasiyuq.test" },
  { name: "Demo Valle", email: "valle@demo.wasiyuq.test" },
  { name: "Demo Particular", email: "particular@demo.wasiyuq.test" },
  { name: "Demo Gestor", email: "gestor@demo.wasiyuq.test", memberOf: { organization: SAN_ROQUE, role: "pet_manager" } },
  { name: "Demo Lector", email: "lector@demo.wasiyuq.test", memberOf: { organization: SAN_ROQUE, role: "viewer" } },
];

/**
 * Applications sent through the real use case, all to pets of San Roque. Pets that already left the catalog get their
 * adoption recorded directly, since nobody can apply to them any more.
 */
export interface DemoApplication {
  applicant: string;
  pet: string;
  answers: AdoptionAnswers;
}
export const demoApplications: DemoApplication[] = [
  {
    applicant: "particular@demo.wasiyuq.test",
    pet: "Kusi",
    answers: {
      motivation: "Vivo con mi hermana en una casa tranquila y hace un año despedimos a nuestra perrita, que nos acompañó catorce años. Nos sentimos listas para darle un hogar a otra compañera, con tiempo para pasearla cada mañana.",
      whyThisPet: "Su mirada y que se lleve bien con otros perros.",
      experienceWithPets: true,
      housingType: "house",
      housingOwnership: "own",
      hasYard: true,
      familyComposition: "Mi hermana y yo, las dos adultas.",
      hasChildren: false,
      otherPets: "Una gata de seis años, acostumbrada a los perros.",
      hoursAlone: 4,
      veterinaryPlan: "Tenemos veterinario de confianza a dos cuadras y un ahorro mensual para vacunas y emergencias.",
    },
  },
  {
    applicant: "valle@demo.wasiyuq.test",
    pet: "Kusi",
    answers: {
      motivation: "Mi familia y yo queremos sumar una compañera a nuestras caminatas de fin de semana. Trabajo desde casa casi todos los días y podemos dedicarle tiempo, juego y paciencia mientras se adapta a su nuevo hogar.",
      whyThisPet: null,
      experienceWithPets: false,
      housingType: "apartment",
      housingOwnership: "rent",
      hasYard: false,
      familyComposition: "Pareja con un hijo de ocho años.",
      hasChildren: true,
      otherPets: null,
      hoursAlone: 2,
      veterinaryPlan: null,
    },
  },
  {
    applicant: "valle@demo.wasiyuq.test",
    pet: "Tigre",
    answers: {
      motivation: "Buscamos un gato adulto e independiente que disfrute de la compañía por las noches. Tenemos ventanas protegidas, rascadores y mucha paciencia para que se acostumbre a la casa a su propio ritmo.",
      whyThisPet: "Que sea cariñoso de noche.",
      experienceWithPets: true,
      housingType: "apartment",
      housingOwnership: "rent",
      hasYard: false,
      familyComposition: "Pareja con un hijo de ocho años.",
      hasChildren: true,
      otherPets: null,
      hoursAlone: 3,
      veterinaryPlan: "Control anual y vacunas al día.",
    },
  },
];

export const demoOrganizations: DemoOrganization[] = [
  {
    owner: "refugio@demo.wasiyuq.test",
    profile: {
      name: SAN_ROQUE,
      bio: "Refugio ficticio de demostración. Rescatamos perros y gatos de la ciudad del Cusco y les buscamos un hogar definitivo.",
      city: "Cusco",
      region: "Cusco",
      website: "https://example.org/",
      phone: "+51 000 000 001",
    },
    pets: [
      { name: "Trufa", species: "dog", breed: null, size: "small", gender: "female", color: "Negro", description: "Recién llegada. Aún estamos conociéndola; pronto tendremos sus primeras fotos.", photos: [] },
      { name: "Sombra", species: "dog", breed: "Cruce de labrador", ageYears: 4, ageMonths: 0, size: "large", gender: "male", color: "Negro", description: "Puede perseguir una pelota toda la tarde y luego dormir a tus pies.\n\nIdeal para una familia activa con patio.", healthSummary: "Vacunas al día. Esterilizado.", healthNotes: "Uso interno (demo): molestia leve en la pata trasera derecha al correr mucho. Reevaluar en la próxima visita.", photos: ["dog-black"] },
      { name: "Rocky", species: "dog", breed: "Sabueso", ageYears: 6, ageMonths: 0, size: "large", gender: "male", color: "Negro y fuego", description: "Sereno, noble y muy buen compañero de caminatas largas.", healthSummary: "Vacunas al día. Control de cadera una vez al año.", status: "adopted", photos: ["hound"] },
      { name: "Nieve", species: "dog", breed: "Pastor blanco", ageYears: 3, ageMonths: 2, size: "large", gender: "female", color: "Blanco", description: "Inteligente y muy leal. En la ciudad pasea con bozal porque los ruidos fuertes aún la asustan.\n\nBusca un hogar tranquilo, con experiencia en perros grandes.", healthSummary: "Esterilizada. Vacunas al día.", photos: ["dog-white-2", "dog-white-3", "dog-white-1"] },
      { name: "Noche", species: "cat", breed: "Doméstico de pelo corto", ageYears: 2, ageMonths: 0, size: "medium", gender: "male", color: "Negro", description: "Curioso sin remedio: revisará cada bolsa que traigas a casa.", healthSummary: "Esterilizado. Prueba de leucemia felina negativa.", photos: ["cat-black"] },
      { name: "Copo", species: "cat", breed: null, ageYears: 0, ageMonths: 3, size: "small", gender: "male", color: "Crema", description: "Pequeño, atento y juguetón. Le encantaría irse con otro gato.", healthSummary: "Primera dosis de vacuna triple felina.", status: "in_process", photos: ["kitten-white"] },
      { name: "Miel", species: "dog", breed: "Labrador", ageYears: 0, ageMonths: 5, size: "medium", gender: "female", color: "Dorado", description: "Todavía muerde los zapatos, pero lo compensa con cariño. Necesita paciencia y juego diario.", healthSummary: "Segunda vacuna aplicada. Desparasitada.", healthNotes: "Uso interno (demo): reacción leve en la piel tras el primer baño. Usar solo el champú neutro del botiquín.", photos: ["labrador-puppy"] },
      { name: "Ceniza", species: "cat", breed: "Doméstico de pelo corto", ageYears: 7, ageMonths: 0, size: "medium", gender: "female", color: "Gris", description: "Reservada al principio. Está recuperándose antes de volver a publicarse.", healthSummary: "Herida leve en la nariz, en tratamiento.", status: "withheld", healthNotes: "Uso interno (demo): perdió algo de peso al llegar. Pesarla cada semana y anotar cuánto come.", photos: ["cat-grey"] },
      { name: "Kusi", species: "dog", breed: "Cruce de husky", ageYears: 2, ageMonths: 6, size: "medium", gender: "female", color: "Negro y crema", description: "Su nombre significa «alegría» en quechua, y le queda perfecto. Se lleva bien con niños y otros perros.", healthSummary: "Esterilizada. Vacunas al día.", photos: ["dog-black-tan"] },
      { name: "Tigre", species: "cat", breed: "Atigrado", ageYears: 3, ageMonths: 0, size: "medium", gender: "male", color: "Marrón atigrado", description: "Independiente de día, cariñoso de noche.", healthSummary: "Esterilizado.", photos: ["cat-tabby"] },
      { name: "Trigo", species: "dog", breed: "Mestizo", ageYears: 1, ageMonths: 8, size: "medium", gender: "male", color: "Canela", description: "Feliz con cualquier plan que incluya césped. Aprende rápido y camina bien con correa.", healthSummary: "Vacunas al día. Esterilización programada.", photos: ["dog-tan-1", "dog-tan-2"] },
      { name: "Canela", species: "dog", breed: "Mestizo", ageYears: 0, ageMonths: 2, size: "small", gender: "female", color: "Canela y blanco", description: "La encontramos con sus hermanos cerca del mercado. Es tranquila y busca siempre un regazo.", healthSummary: "Desparasitada. Inicia sus vacunas este mes.", photos: ["puppy-brown"] },
    ],
  },
  {
    owner: "valle@demo.wasiyuq.test",
    profile: {
      name: "Patitas del Valle (demo)",
      bio: "Asociación ficticia de demostración en el Valle Sagrado, con hogares temporales para especies pequeñas.",
      city: "Urubamba",
      region: "Cusco",
      website: "https://example.org/",
      phone: "+51 000 000 002",
    },
    pets: [
      { name: "Trébol", species: "rabbit", breed: "Agutí", ageYears: 1, ageMonths: 0, size: "small", gender: "male", color: "Marrón jaspeado", description: "Necesita espacio para correr y heno siempre fresco.", photos: ["rabbit-garden"] },
      { name: "Tobi", species: "dog", breed: "Beagle", ageYears: 5, ageMonths: 0, size: "medium", gender: "male", color: "Tricolor", description: "Observador y goloso. Ya tiene una familia que lo adora.", healthSummary: "Vacunas al día.", status: "adopted", photos: ["beagle"] },
      { name: "Algodón", species: "other", breed: "Cuy", ageYears: 0, ageMonths: 8, size: "small", gender: "female", color: "Blanco", description: "Sociable y silbadora. Mejor en compañía de otro cuy.", photos: ["guinea-white"] },
      { name: "Pulga", species: "cat", breed: null, ageYears: 0, ageMonths: 1, size: "small", color: "Atigrado gris", description: "Aún toma biberón: la reservamos hasta que cumpla dos meses.", status: "withheld", photos: ["kitten-tabby"] },
      { name: "Sol", species: "bird", breed: "Cacatúa ninfa", ageYears: 2, ageMonths: 0, size: "small", gender: "male", color: "Gris perlado y amarillo", description: "Canta al amanecer y le gusta posarse en el hombro.", healthSummary: "Revisión veterinaria sin hallazgos.", photos: ["cockatiel"] },
      { name: "Avellana", species: "rabbit", breed: null, ageYears: 2, ageMonths: 0, size: "small", gender: "female", color: "Avellana", description: "Muy limpia y curiosa. Está acostumbrada a vivir dentro de casa.", healthSummary: "Esterilizada.", photos: ["rabbit-brown"] },
      { name: "Inti", species: "dog", breed: "Golden retriever", ageYears: 8, ageMonths: 0, size: "large", gender: "male", color: "Dorado", description: "Un señor con alma de cachorro. Paciente con los niños y feliz tomando el sol.", healthSummary: "Esterilizado. Suplemento diario para articulaciones.", status: "in_process", healthNotes: "Uso interno (demo): análisis de sangre pendientes de revisar por el equipo antes de publicar novedades.", photos: ["golden"] },
      { name: "Luna", species: "cat", breed: "Doméstico de pelo largo", ageYears: 0, ageMonths: 7, size: "small", gender: "female", color: "Calicó", description: "Ojos enormes y ronroneo inmediato. Convive bien con otros gatos.", healthSummary: "Vacuna triple felina completa. Esterilizada.", photos: ["kitten-calico"] },
    ],
  },
  {
    owner: "particular@demo.wasiyuq.test",
    profile: null,
    pets: [{ name: "Mango", species: "cat", breed: "Atigrado naranja", ageYears: 5, ageMonths: 0, size: "large", gender: "male", color: "Naranja", description: "Me mudo y no puedo llevarlo conmigo. Es un gato de sofá, tranquilo y muy hablador.", healthSummary: "Esterilizado. Vacunas al día.", photos: ["cat-orange"] }],
  },
];
