# Modelo de dominio

**Fecha:** 2026-11-16  
**Fuentes:** `app/Models/*`, `app/Enums/*`, migraciones (referenciadas en `docs/technical/DATABASE_SCHEMA.md`), servicios, `docs/domain/ENTITY_CATALOG.md`.

## 1. Visión general

El dominio se organiza alrededor de **equipos (tenancy)** que publican **mascotas** y gestionan **adopciones** con **seguimientos** post-adopción. Se complementa con dominios de **contenido/comunidad** (eventos/anuncios, blog, mascotas perdidas), **directorio** (veterinarias, albergues/calificaciones) y **soporte** (contacto).

## 2. Bounded contexts (lógico, sobre monolito actual)

```mermaid
flowchart TB
  subgraph Identity[Identidad y acceso]
    U[User]
    T[Team]
    TM[TeamMember]
    TI[TeamInvitation]
  end
  subgraph Core[Dominio núcleo]
    P[Pet]
    AD[Adoption]
    FU[FollowUp]
  end
  subgraph Community[Contenido y comunidad]
    AN[Announcement/Event]
    BP[BlogPost]
    LP[LostPet]
  end
  subgraph Directory[Directorio]
    VET[Veterinarian]
    RAT[Rating/Calificaciones]
  end
  subgraph Support[Soporte]
    CR[ContactRequest]
  end
  U --> TM --> T
  T --> P
  P --> AD --> FU
  U --> AD
  T --> AN
  T --> BP
  U --> LP
  T --> VET
  VET --> RAT
```

## 3. Agregados y relaciones clave

| Agregado/raíz | Entidades relacionadas | Reglas/invariantes observadas | Evidencia | Estado |
|---|---|---|---|---|
| **Team** | Users (membresías/roles), Pets, Adoptions (vía pet/team), Announcements, BlogPosts, Veterinarians | Slug único lógico para rutas; `is_personal` altera acceso a dashboard; permisos por `TeamPermission` vía policy/usuario | `Team`, `TeamPolicy`, `EnsureTeamMembership` | Verificado |
| **Pet** | Team (dueño/organización), Adoptions, (fotos) | Estados `available/in_process/adopted/withheld`; creación de adopción fuerza `in_process`; approve→`adopted`; reject/cancel→`available`; soft delete | `Pet`, `PetStatus`, `AdoptionService` | Verificado |
| **Adoption** | Pet, Adopter(User), Team, Reviewer(User), FollowUps, `acta_path` | Estados `pending/approved/rejected/completed/cancelled`; transiciones con side-effects (pet, eventos, reviewer/fechas); datos de screening obligatorios al postular | `Adoption`, `AdoptionService`, `StoreApplicationRequest` | Verificado |
| **FollowUp** | Adoption, Creator(User) | Estados `pending/completed/missed`; plan automático 5 hitos al completar adopción; reporte con fotos/notas; vencidos→`missed` por job | `FollowUp`, `FollowUpService`, `CreateFollowUpPlan`, `CheckOverdueMilestonesJob` | Verificado (activación completa dependiente de `complete`) |
| **User** | Teams, Adoptions, FollowUps creados, LostPets, contenido | Identidad/auth; puede ser super admin; adopciones propias | `User`, middlewares, controladores | Verificado |
| **Content (Announcement/BlogPost)** | Team, Author(User) | Publicación/slugs/categorías o tipos; listados públicos | modelos/controladores | Parcial |
| **LostPet** | User/reportante, ubicación/fotos/contacto | Reporte público y gestión autenticada | `LostPet` rutas/controladores | Parcial |
| **Directory (Veterinarian/Rating)** | Team (opcional), calificaciones de usuarios | Alta/listado/verificación (admin) y calificación | controladores admin/public/adoptante | Parcial |

## 4. Invariantes y reglas de transición (resumen)

- Una mascota solo debería tener flujo de adopción coherente con su estado (ej. postular crea adopción y pasa a `in_process`). **Verificado** en `AdoptionService::create`.
- Aprobar: requiere reviewer; cambia mascota a `adopted` y notifica/genera acta. **Verificado.**
- Rechazar/Cancelar: libera mascota a `available`. **Verificado.**
- Completar: dispara creación de 5 seguimientos programados. **Verificado (evento/listener)**, disparo operativo **pendiente**.
- No se permite postulación duplicada activa (`pending|approved`) para mismo usuario/mascota. **Verificado** en `ApplicationController@store`.
- Acceso a rutas de equipo exige pertenencia y, para dashboard org, equipo no personal (salvo superadmin bypass). **Verificado.**

## 5. Eventos de dominio (implementados)

| Evento | Disparador | Efectos | Evidencia |
|---|---|---|---|
| `AdoptionApplicationSubmitted` | `AdoptionService::create` | Email a miembros Admin+ del equipo (queued) | `NotifyEntityOfNewApplication` |
| `AdoptionApproved` | `AdoptionService::approve` | Email al adoptante + dispatch `GenerateAdoptionActaJob` (queued) | `NotifyAdopterOfApproval` |
| `AdoptionCompleted` | `AdoptionService::complete` | Crea 5 `FollowUp` pendientes (queued listener) | `CreateFollowUpPlan` |

## 6. Desajustes y puntos a validar

- **SPs definidos pero no invocados** en código app: posible lógica de lectura alternativa/legacy. 
- **Doble job PDF sobre `acta_path`** (`Acta` vs `Certificate`): semántica de documento no unificada.
- **`FollowUpService::checkOverdue`** (usado por job) marca como `missed`, mientras `getOverdue()` solo consulta: comportamiento correcto pero naming a confirmar. 
- **Campos de seguimiento:** `Store/UpdateFollowUpRequest` aceptan URLs en `photos.*` y metadatos (peso, vacunas, salud) que no se persisten en `reportMilestone`/`scheduleAdditional` actuales (solo notas/fotos subidas/estado/fechas). **Brecha verificada por comparación request vs servicio.**

## 7. Implementación 2.0 — identidad y organizaciones (Fase 3, 2026-11-17)

Contextos implementados en `modules/identity` y `modules/organizations` (capas `domain/`, `application/`, `infrastructure/`, API pública en `index.ts`).

| Agregado 2.0 | Legacy | Invariantes implementadas |
|---|---|---|
| **User** (`IdentityUser`) | `User` | Email único en minúsculas; DNI opcional único (8 dígitos); `platform_role` ∈ {user, platform_admin}; `status` ∈ {active, suspended} (suspendido no autentica); el dominio no conoce al proveedor de autenticación |
| **Organization** | `Team` | `kind` personal/organization; una personal por usuario; slug único (incl. archivadas); archivado en vez de borrado |
| **Membership** | `team_members` | Un rol por usuario y organización; exactamente un `owner`; roles y permisos centralizados (31 permisos) |
| **Invitation** | `TeamInvitation` | Ligada a email, 3 días, rol ≠ owner y ≤ rol del emisor, token hasheado, re-validación del emisor al aceptar |
| **OrganizationContext** | `users.current_team_id` | Contexto activo por usuario; cae a la organización personal si deja de ser válido |

Detalle: `docs/domain/ORGANIZATION_MEMBERSHIP.md`, `docs/technical/AUTHORIZATION_RBAC.md`, `docs/technical/AUTHENTICATION.md`.

**No implementado en Fase 3 (fases posteriores):** Pet, Adoption, FollowUp, contenido, comunidad, directorio, soporte. El guard `OrganizationService.authorize(userId, orgId, permission)` es el punto de integración para esos módulos.

## 8. Implementación 2.0 — mascotas (Fase 4, 2026-12-25)

Contexto `modules/pets` (`domain/`, `application/`, `infrastructure/`, API pública en `index.ts`). Autoriza a través del puerto `PetAuthorizer`, que implementa `OrganizationService.authorize`.

| Elemento | Legacy | Invariantes implementadas |
|---|---|---|
| **Pet** (raíz) | `Pet` | Pertenece siempre a una organización; nombre, especie y tamaño obligatorios; edad en años (0–50) y meses (0–11), ambas o ninguna; identidad permanente (`id`) independiente del nombre; slug único global; notas internas de salud fuera del agregado, con permisos propios; archivada no admite cambios; borrado lógico solo si ninguna adopción depende de ella |
| **PetImage** (parte de Pet) | `photos` (JSON) | JPEG, PNG o WebP, hasta 5 MB (regla legacy) y 10 por mascota (límite técnico); orden explícito, la primera es la portada; se guarda sin metadatos |
| **PetStatus** | `PetStatus` | Transiciones en [`STATE_MACHINES.md`](STATE_MACHINES.md) §5.4 |
| **Historial de direcciones** (`pet_slugs`) | — | Todas las usadas, incluida la actual. Cada una pertenece a una sola mascota para siempre |
| **Historial de archivo** (`pet_events`) | — | Archivada, restaurada o eliminada: quién y cuándo. Solo se añade, en la misma transacción que el cambio |

La publicación no es un dato aparte: una mascota se lista en el catálogo si está `available` y su organización no está archivada (comportamiento legacy de `searchPublished`).

### Relación con Adopciones (contrato)

`modules/pets` define el puerto `AdoptionProcesses` (`activityOf(petId)` → `none`, `active` o `unknown`), que implementa `modules/adoptions` (`openAdoptions`). Una composición sin ese módulo usa `adoptionsUnavailable`, que siempre responde `unknown`, y eliminar se rechaza.

La pregunta se hace con la mascota bloqueada y dentro de la transacción que la cambiará. Quien abre una solicitud bloquea antes la misma fila, así que ninguna puede aparecer entre la respuesta y el cambio. `modules/adoptions` mueve la mascota solo a través de `PetAdoptionGateway`.

### Decisiones de negocio

Confirmadas (1B, 2C, 3B, 4C): [`PET_POLICY_DECISIONS.md`](../business/PET_POLICY_DECISIONS.md), con las preguntas que siguen abiertas. Además:

1. CRUD global de mascotas para administradores de plataforma (F-PET-03): no implementado; exige decidir su alcance.
2. Recomendaciones de compatibilidad y salud estructurada (vacunas, esterilización): no hay reglas documentadas; la salud es texto libre.

## 9. Implementación 2.0 — adopciones (Fase 5, 2026-12-25)

| Agregado | Código | Invariantes |
|---|---|---|
| **Adoption** (raíz) | `modules/adoptions` | Pertenece a la organización dueña de la mascota al postular; respuestas inmutables; una abierta por persona y mascota; una elegida por mascota; historial que solo crece |

- **Puertos:** `PetGateway` y `PetDirectory` (mascotas), `AdoptionAuthorizer` (organizaciones) y `AdoptionNotifier` (correo). Se conectan en `apps/api/src/services.ts`.
- **Organizaciones:** `OrganizationProcesses` impide archivar una con solicitudes abiertas, con el mismo bloqueo.
- **Avisos:** se envían después de guardar. Si uno falla se registra, y la decisión se mantiene.
- **Pendiente:** acta en PDF, seguimientos y supervisión global para administradores de plataforma.
