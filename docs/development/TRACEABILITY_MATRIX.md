# Matriz de trazabilidad

**Fecha:** 2026-11-16  
**Alcance:** funcionalidades actuales ↔ reglas de negocio ↔ entidades/datos ↔ componentes legacy ↔ módulos futuros ↔ estado de verificación.  
**Leyenda estado:** **V**=Verificado (evidencia en código), **P**=Parcial, **I**=Inferido, **C**=Pendiente de confirmación.

| ID Func | Funcionalidad | Reglas de negocio asociadas | Entidades / datos | Componentes legacy (evidencia) | Módulo futuro | Prioridad | Estado |
|---|---|---|---|---|---|---|---|
| F-PUB-01 | Home y navegación pública | Mostrar contenido público sin auth | (contenido agregado) | `routes/public.php`, `HomeController` | content/platform-public | Media | V |
| F-PUB-02 | Catálogo y detalle de mascotas | Solo lectura pública; slugs | `pets`, `teams` | `Public\PetController`, SPs `sp_search_pets`,`sp_get_pet_detail` (definidos) | pets | Alta | V |
| F-PUB-03 | Eventos públicos (listar/detalle) | Mostrar publicados | `announcements`, `teams`, `users` | `Public\EventController`, SPs anuncios | content | Media | V |
| F-PUB-04 | Blog público (listar/detalle) | Mostrar publicados | `blog_posts`, `teams`, `users` | `Public\BlogController`, SPs blog | content | Media | V |
| F-PUB-05 | Mascotas perdidas público (listar/detalle/reportar) | Reporte abierto; gestión propia autenticada | `lost_pets`, `users` | `Public\LostPetController`, `Adopter\LostPetController` | community | Media | V/P |
| F-PUB-06 | Formulario de contacto | Registrar solicitud y enviar correo (reply-to) | `contact_requests` | `routes/public.php` POST contacto, `ContactMessage` | support/notifications | Media | V |
| F-PUB-07 | Sitemap y health | Exponer endpoints técnicos/SEO | N/A | `routes/public.php` | platform-public | Baja | V |
| F-AUTH-01 | Registro/login/recuperación/2FA | Fortify; políticas de password en prod | `users`, tablas Fortify/2FA | stack Fortify, settings/security | identity-access | Alta | P → **2.0: registro, login, verificación y recuperación implementados (Better Auth); 2FA/passkeys diferidos** |
| F-AUTH-02 | Login Google OAuth | Vincular/autenticar vía proveedor | `users` (google_id) | `SocialLoginController`, `services.google` | identity-access/integrations | Alta | V/P → **2.0: implementado (configurable), sin prueba real con Google** |
| F-AUTH-03 | Perfil y seguridad de cuenta | Usuario autenticado edita sus datos | `users` | `Settings\ProfileController`, `SecurityController` | identity-access | Alta | V/P → **2.0: perfil (nombre/DNI/WhatsApp), sesiones y revocación implementados; cambio de email/borrado de cuenta pendientes** |
| F-AUTH-04 | Gestión de equipos y contexto actual | Usuario pertenece a teams; switch de team actual | `teams`, `team_user` | `Teams\TeamController`, dashboard redirect | organizations | Alta | V → **2.0: implementado (crear, editar, archivar, multi-organización, contexto activo)** |
| F-AUTH-05 | Invitaciones a equipo | Crear/aceptar/cancelar con rol y código | `team_invitations`, `teams`, `users` | `TeamInvitationController`, requests, `Teams\TeamInvitation` | organizations/notifications | Media | V → **2.0: implementado con endurecimientos (token hasheado, sin escalada, re-validación del emisor)** |
| F-AUTH-06 | Control acceso panel equipo | Debe ser miembro; team no personal→panel org; superadmin bypass | `teams`, membresías | `EnsureTeamMembership` | organizations/identity-access | Alta | V → **2.0: autorización por permiso en servidor, aislamiento probado; sin bypass de superadmin (ADR-011)** |
| F-AUTH-07 | Control acceso admin | Solo superadmin (flag o email hardcodeado) | `users` | `IsSuperAdmin` | identity-access/platform-admin | Alta | V (riesgo) → **2.0: `platform_role` explícito, sin email hardcodeado; panel mínimo (usuarios, suspensión)** |
| F-ADOP-01 | Postular a adopción | Screening obligatorio; sin duplicado activo mismo user/pet | `adoptions`, `pets`, `users`, `teams` | `Adopter\ApplicationController@store`, `StoreApplicationRequest` | adoptions | Alta | V |
| F-ADOP-02 | Crear adopción (transición inicial) | Crea `pending`, pet→`in_process`, emite evento | `adoptions`, `pets` | `AdoptionService::create`, `AdoptionApplicationSubmitted` | adoptions | Alta | V |
| F-ADOP-03 | Notificar nueva postulación | Notificar miembros rol ≥ Admin por email (cola) | `notifications` (sistema), `users` | `NotifyEntityOfNewApplication`, `AdoptionApplicationSubmittedNotification` | notifications | Alta | V |
| F-ADOP-04 | Listar/ver adopciones de equipo | Filtrar por estado; scoped a team | `adoptions`, `pets`, `users` | `Dashboard\AdoptionController`, SP `sp_list_organization_adoptions` (def) | adoptions | Alta | V |
| F-ADOP-05 | Aprobar adopción | `approved`, reviewer/fecha, pet→`adopted`, evento | `adoptions`, `pets`, `users` | `AdoptionService::approve`, `Dashboard\AdoptionController@approve` | adoptions | Alta | V |
| F-ADOP-06 | Efectos de aprobación | Email adoptante + generar acta PDF | `adoptions.acta_path`, storage | `NotifyAdopterOfApproval`, `GenerateAdoptionActaJob`, `pdfs/adoption-acta` | documents/notifications | Alta | V |
| F-ADOP-07 | Rechazar adopción | `rejected`, notas/reviewer/fecha, pet→`available` | `adoptions`, `pets` | `AdoptionService::reject` | adoptions | Alta | V |
| F-ADOP-08 | Completar adopción | `completed`, emite evento para plan seguimiento | `adoptions` | `AdoptionService::complete` | adoptions | Alta | P (disparo UI **C**) |
| F-ADOP-09 | Plan automático de seguimiento | Crear 5 hitos 30/90/180/270/365 días | `follow_ups`, `adoptions` | `CreateFollowUpPlan`, `AdoptionCompleted` | followups | Alta | V (dependiente F-ADOP-08) |
| F-ADOP-10 | Cancelar adopción | `cancelled`, pet→`available` | `adoptions`, `pets` | `AdoptionService::cancel` | adoptions | Media | P (**C**) |
| F-ADOP-11 | Consultar postulaciones propias | Solo adoptante dueño | `adoptions` | `Adopter\ApplicationController@index` | adoptions | Alta | V |
| F-ADOP-12 | Certificado de adopción (PDF) | Generar y guardar certificado | `adoptions.acta_path`, storage | `GenerateAdoptionCertificateJob`, `pdfs/adoption-certificate` | documents | Media | P (sin disparador hallado) |
| F-FUP-01 | Listar/ver seguimientos adoptante | Solo de adopciones propias | `follow_ups`, `adoptions` | `Adopter\FollowUpReportController` | followups | Alta | V |
| F-FUP-02 | Reportar hito (adoptante) | Solo `pending` y dueño; guarda notas/fotos, marca `completed` | `follow_ups`, storage `follow-ups/` | `FollowUpService::reportMilestone` | followups | Alta | V |
| F-FUP-03 | Listar/filtrar seguimientos equipo | Scoped a team; filtro estado | `follow_ups`, `adoptions` | `Dashboard\FollowUpController@index`, `FollowUpService::getByTeam` | followups | Alta | V |
| F-FUP-04 | Marcar seguimiento completado/no realizado | Cambios de estado por equipo | `follow_ups` | `Dashboard\FollowUpController`, `FollowUpService` | followups | Alta | V |
| F-FUP-05 | Programar seguimiento adicional | `scheduled_date` futura, crea `pending` | `follow_ups`, `adoptions` | `schedule` action/controller/service | followups | Media | V |
| F-FUP-06 | Vencer seguimientos automáticamente | `pending` vencidos→`missed` diario | `follow_ups` | `CheckOverdueMilestonesJob`, `routes/console.php` | followups | Alta | V (ops) |
| F-PET-01 | CRUD mascotas equipo | Gestión con fotos, estados, slug | `pets`, storage `pets/` | `Teams\PetController`, `Store/UpdatePetRequest` | pets | Alta | V |
| F-PET-02 | CRUD mascotas adoptante | Publicar/gestionar propias en mi-adopción | `pets` | `Adopter\PetController` | pets | Media | V/P |
| F-PET-03 | Gestión mascotas admin | CRUD global | `pets` | `Admin\PetController` | platform-admin/pets | Media | V/P |
| F-CONT-01 | CRUD blog equipo/admin | Publicación, slugs, categorías/tags | `blog_posts` | `Dashboard\BlogPostController`, `Admin\BlogPostController` | content | Media | V/P |
| F-CONT-02 | CRUD eventos/anuncios equipo/admin | Tipos, fechas, publicación | `announcements` | `Dashboard\EventController`, `Admin\EventController` | content | Media | V/P |
| F-TEAM-01 | Dashboard equipo | Métricas y recientes por team | `pets`,`adoptions`,`announcements`,`blog_posts`,`follow_ups` | `routes/web.php` closure dashboard | organizations/platform | Alta | V |
| F-TEAM-02 | Perfil de equipo | Editar datos/logo/galería | `teams`, storage `teams/*` | `Teams\TeamProfileController` | organizations | Media | V |
| F-TEAM-03 | Miembros y veterinarias de equipo | Listado miembros; gestión veterinarias vinculadas | `team_user`, `veterinarians` | rutas miembros, `Teams\VeterinarianController` | organizations/directory | Media | P |
| F-DIR-01 | Directorio y calificación de veterinarias | Listar/ver/agregar/calificar; verificación admin | `veterinarians`, ratings | `VeterinarianController` (public/teams/admin) | directory | Media | P |
| F-DIR-02 | Directorio y calificación de albergues | Listar/ver/calificar | `teams`, ratings | `Public\AlbergueController`, admin | directory | Media | P |
| F-ADM-01 | Administración de usuarios/roles/membresías | CRUD y asignaciones globales | `users`, `team_user` | `Admin\UserController`, `RoleManagementController` | platform-admin/identity-access | Alta | V/P |
| F-ADM-02 | Administración de organizaciones | CRUD equipos global | `teams` | `Admin\OrganizationController` | platform-admin/organizations | Alta | V/P |
| F-INT-01 | Chatbot por reglas | Matching keywords→respuesta/botones | (en memoria) | `ChatbotService`, `/api/chatbot/ask` | support | Baja | V |
| F-INT-02 | Consulta DNI externa | GET proveedor, manejo token/error | N/A (API externa) | `DniLookupService`, `/api/dni/lookup` | integrations | Media | V |
| F-INT-03 | Login Google | OAuth2 Socialite | `users` | `SocialLoginController` | integrations/identity-access | Alta | V/P |
| F-OPS-01 | Tareas programadas | Vencimiento diario de seguimientos | `follow_ups` | `routes/console.php`, `CheckOverdueMilestonesJob` | followups/ops | Alta | V |

## Gaps transversales trazados

| Gap | Impacto | Entidades afectadas | Módulos futuros | Estado |
|---|---|---|---|---|
| `complete/cancel` adopción sin disparador UI confirmado | Plan de seguimiento y cierre de ciclo incompletos | `adoptions`,`follow_ups` | adoptions, followups | C |
| Campos extendidos de seguimiento no persistidos | Pérdida de datos clínicos/reportes ricos | `follow_ups` | followups | V (gap) |
| SPs definidos sin uso en app | Ambigüedad de lógica/paridad y deuda de BD | consultas pets/adoptions/content | pets/adoptions/content | V |
| Doble job PDF sobre `acta_path` y sin descarga confirmada | Integridad documental | `adoptions`, storage | documents | V/P |
| Bypass superadmin por email hardcodeado | Seguridad/gobernanza | acceso global | identity-access/platform-admin | V |
| Cobertura de pruebas de dominio nula | Riesgo de regresión en reconstrucción | todos núcleo | QA transversal | V |

## Actualización Fase 3 (2026-11-17)

Las filas F-AUTH-01…07 indican el estado 2.0 tras "→". Trazabilidad a implementación:

| ID | Módulo / código 2.0 | Pruebas |
|---|---|---|
| F-AUTH-01 | `modules/identity/src/infrastructure/authentication.ts`, `apps/web/src/routes/auth.tsx` | `modules/identity/src/__tests__/authentication.test.ts`, `apps/api/src/__tests__/identity-api.test.ts`, E2E |
| F-AUTH-02 | ídem (proveedor `google` condicional) | Test de proveedores públicos |
| F-AUTH-03 | `IdentityService`, `routes/me.ts`, `routes/profile.tsx` | Tests API (perfil, DNI duplicado, sesiones) |
| F-AUTH-04 | `OrganizationService`, `routes/organizations.ts`, `routes/organizations.tsx` | `modules/organizations/src/__tests__/organization-service.test.ts`, tests API |
| F-AUTH-05 | `OrganizationService.invite/accept/cancel`, `routes/invitations.ts`, `routes/invitation.tsx` | Tests servicio + API + E2E |
| F-AUTH-06 | `domain/policy.ts`, `domain/roles.ts`, `OrganizationService.authorize` | Tests de dominio (paridad legacy) y aislamiento |
| F-AUTH-07 | `routes/admin.ts`, CLI `admin:grant` | Test admin API |

> Nota: la "E2E" de la Fase 3 era un script temporal fuera del repositorio que ya no existe. Desde la Fase 3.1 las pruebas de navegador viven en `apps/web/e2e` y se ejecutan en CI.

## Actualización Fase 3.1 (2026-11-17)

| ID | Requisito | Código 2.0 | Pruebas |
|---|---|---|---|
| F-AUTH-01 | Registro sin enumeración, verificación y recuperación con correo real | `authentication.ts` (`autoSignIn: false`, `onExistingUserSignUp`, `onPasswordReset`), `email/*`, `routes/auth.tsx` | `authentication.test.ts`, `email-delivery.test.ts`, `apps/web/e2e/auth.spec.ts` (Mailpit) |
| F-AUTH-01 | Hash de contraseñas sin bloquear el event loop, compatible con los hashes existentes | `password-hasher.ts` | `password-hasher.test.ts`, `apps/api/src/__tests__/auth-concurrency.test.ts`, `bench:hash` |
| F-AUTH-04/05 | Organizaciones e invitaciones en navegador (rol por defecto `member`, aceptación ligada al email, 404 a no miembros) | `routes/organization-settings.tsx`, `routes/invitation.tsx` | `apps/web/e2e/organizations.spec.ts` |
| F-PUB-06 (base) | Infraestructura de correo transaccional reutilizable para notificaciones futuras | `EmailSender`/`EmailDispatcher`/`SmtpEmailSender` | `email-delivery.test.ts` |
| Transversal | Seguridad de sesión, CSRF, CORS, rate limit e IP, guardas de producción | `server.ts`, `index.ts`, `auth-config.ts`, `mail-config.ts` | `security-regressions.test.ts`, `mail-config.test.ts`, test de cookie de producción |

## Actualización Fase 4 (2026-12-25)

| ID | Requisito | Código 2.0 | Pruebas |
|---|---|---|---|
| F-PUB-02 | Catálogo con filtros y ficha por slug | `apps/api/src/routes/public-pets.ts`, `PetService.searchCatalog/getPublished`, `routes/pets-catalog.tsx`, `routes/pet-detail.tsx` | `pets-api.test.ts`, `pet-service.test.ts`, `apps/web/e2e/pets.spec.ts` |
| F-PET-01 | Gestión de mascotas de la organización | `modules/pets`, `apps/api/src/routes/pets.ts`, `routes/organization-pets.tsx`, `routes/pet-editor.tsx` | ídem, `pets.test.tsx` (formularios y componentes) |
| F-PET-02 | Mascotas propias | Mismos casos de uso sobre el espacio personal | `pet-service.test.ts`, `navigation.test.ts` |
| F-PET-03 | CRUD global de administración | Pendiente de decisión de alcance | — |
| Transversal | Aislamiento entre organizaciones | Id de organización en cada consulta del repositorio + `authorize` | `pet-service.test.ts`, `pets-api.test.ts` (ambas rutas, todas las operaciones), E2E |
| Transversal | Permisos `pets:*` por rol | `OrganizationService.authorize` | `pets-api.test.ts` (los 8 roles) |

## Actualización Fase 4.2 (2026-12-25)

| ID | Requisito | Código 2.0 | Pruebas |
|---|---|---|---|
| BR-PET-06 (1B) | Ficha mínima de mascotas reservadas | `PetService.getPublished`, `findPublishedImage`, `reservedPetSchema`, `routes/pet-detail.tsx` | `pets-api.test.ts`, `pet-service.test.ts`, E2E |
| BR-PET-07 (2C) | Resumen público y notas internas | `getHealthNotes/updateHealthNotes`, `roles.ts`, `routes/pet-editor.tsx` | `pets-api.test.ts` (8 roles), `domain.test.ts` de organizations, E2E |
| BR-PET-08 (3B) | Eliminación solo con garantías | `assertCanDelete`, puerto `AdoptionProcesses` | `pet-service.test.ts` (adoptada, proceso activo, sin comprobar, concurrencia), `pets-api.test.ts` |
| BR-PET-09 (3B) | Archivo y restauración | `PetService.archive/restore`, `pet_events` | `pet-service.test.ts`, `pets-api.test.ts`, E2E |
| BR-PET-10 (4C) | Direcciones permanentes | `pet_slugs`, `routes/public-pets.ts`, `apps/web/server/pet-redirects.ts` | `pet-service.test.ts`, `pets-api.test.ts`, `pet-redirects.test.ts`, E2E |
| Transversal | Readiness y recuperación de PostgreSQL | `packages/db/src/{client,health}.ts` | `outages.test.ts`, `readiness.test.ts` |
| Transversal | Análisis estático | `eslint.config.mjs`, `.github/workflows/lint.yml` | `bun run lint` |

## Actualización Fase 5 (2026-12-25)

| ID | Requisito | Código 2.0 | Pruebas |
|---|---|---|---|
| FR-ADOP-01, FR-ADOP-02 | Formulario de postulación sin duplicados | `submitAdoptionRequestSchema`, `AdoptionService.submit`, `routes/apply.tsx` | `adoptions.test.ts`, `adoption-service.test.ts`, E2E |
| FR-ADOP-03, FR-ADOP-05 | Aprobación y avisos (sin acta) | `process.ts`, `adoption-notices.ts` | `process.test.ts`, `adoptions-api.test.ts`, E2E |
| FR-ADOP-04 | Listado y filtro del equipo | `AdoptionService.list`, `routes/organization-adoptions.tsx` | `adoptions-api.test.ts` (8 roles), E2E |
| FR-ADOP-06 a FR-ADOP-08 | No aceptar, completar y cancelar | `AdoptionService.decide/withdraw` | `adoption-service.test.ts`, E2E |
| FR-ADOP-09 | Solicitudes propias | `listMine/getMine`, `routes/my-applications.tsx` | `adoptions-api.test.ts`, E2E |
| BR-ADP-15 | Protección de mascotas y organizaciones | `openAdoptions` | `adoption-service.test.ts` (concurrencia), `adoptions-api.test.ts` |
