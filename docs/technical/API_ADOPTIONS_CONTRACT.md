# Contrato API de adopciones (Fase 5)

Esquemas: `packages/validation/src/adoptions.ts`. Cliente: `packages/api-client`. Todas las rutas exigen sesión y correo verificado, y responden con `Cache-Control: no-store`.

## Quien postula: `/api/v1/adoptions`

Solo alcanza sus propias solicitudes; las demás responden 404.

| Método y ruta | Respuesta |
|---|---|
| `GET /?status&petId&page&perPage` | `{ adoptions, pagination }`, sin respuestas del formulario |
| `GET /check/:petId` | `{ blocked, adoptionId }`. `blocked`: `null`, `own_team`, `already_applied` o `not_available`. Es informativo: al enviar se vuelve a decidir |
| `POST /` | 201 `{ adoption }`. Máximo 20 por hora y persona |
| `GET /:adoptionId` | `{ adoption }` con sus respuestas. Nunca incluye notas del equipo |
| `POST /:adoptionId/withdraw` | `{ adoption }` |

Cuerpo de `POST /` (objeto estricto; el estado, el solicitante y la organización los fija el servidor):

| Campo | Regla |
|---|---|
| `petId` | id de una mascota publicada y disponible |
| `motivation` | obligatorio, 150–2000 caracteres |
| `experienceWithPets`, `hasYard` | booleanos obligatorios |
| `housingType` | `house`, `apartment`, `condo` u `other` |
| `familyComposition` | obligatorio, hasta 500 |
| `whyThisPet`, `veterinaryPlan` | opcionales, hasta 1000 |
| `otherPets` | opcional, hasta 500 |
| `housingOwnership` | opcional: `own`, `rent` u `other` |
| `hasChildren` | booleano opcional |
| `hoursAlone` | entero opcional, 0–24 |
| `agreement` | debe ser `true` |

## Organización: `/api/v1/organizations/:orgId/adoptions`

| Método y ruta | Permiso | Respuesta |
|---|---|---|
| `GET /?status&petId&page&perPage` | `adoptions:view` | `{ adoptions, pagination, statusCounts }`. `applicant` es `null` sin `adoptions:update-status`, y `{ name }` con él |
| `GET /:adoptionId` | `adoptions:update-status` | `{ adoption }` con contacto, respuestas, historial y `onHold` |
| `POST /:adoptionId/approve` | `adoptions:update-status` | La mascota pasa a `in_process` |
| `POST /:adoptionId/reject` | `adoptions:update-status` | La mascota no cambia |
| `POST /:adoptionId/complete` | `adoptions:update-status` | La mascota pasa a `adopted` y se cierran las demás solicitudes |
| `POST /:adoptionId/cancel` | `adoptions:update-status` | La mascota pasa a `withheld` |

Las cuatro decisiones aceptan `{ "note": string \| null }` (nota interna, hasta 1000 caracteres) y devuelven la solicitud actualizada.

## Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `NOT_FOUND` | 404 | Solicitud ajena o inexistente, mascota no publicada, organización de la que no eres miembro |
| `FORBIDDEN` | 403 | El rol no alcanza, o es tu propia solicitud |
| `CONFLICT` | 409 | La mascota no recibe solicitudes, ya tienes una abierta, tu equipo decide sobre ella, ya hay otra aprobada, o el estado no admite esa acción |

Con una solicitud abierta también responden 409 archivar o eliminar la mascota y archivar la organización.
