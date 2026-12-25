# Contrato API: mascotas — WASIYUQ 2.0 (Fases 4 y 4.2)

**Fecha:** 2026-12-25  
**Contratos tipados:** `packages/validation/src/pets.ts`. **Cliente:** `packages/api-client`. Convenciones comunes (cookie, CSRF, formato de error): [`API_IDENTITY_CONTRACT.md`](API_IDENTITY_CONTRACT.md) §1.

## 1. Público (sin sesión)

| Método y ruta | Descripción | Respuesta |
|---|---|---|
| `GET /api/v1/public/pets` | Catálogo: solo mascotas `available` de organizaciones no archivadas | `{ pets, pagination, speciesCounts }` |
| `GET /api/v1/public/pets/:referencia` | Ficha de una mascota no archivada ni eliminada. `referencia` es la dirección actual, una anterior o el id | `{ pet }`, o 301 hacia la dirección actual |
| `GET /api/v1/public/pet-images/:imageId` | Bytes de una foto. Con `?w=160`, `480` o `960`, una copia WebP de ese ancho (otro valor: 400). De una mascota reservada, solo la portada. `ETag`, `Cache-Control: public, no-cache`, `nosniff` | binario |

**Mascota reservada.** `pet` se reduce a `{ slug, name, species, status: "withheld", cover }`. Los contratos `publicPetSchema` y `reservedPetSchema` se distinguen por `status`.

**Redirección.** `301` con `Location: /api/v1/public/pets/{actual}` y `Cache-Control: no-cache`: siempre un solo salto, y el navegador vuelve a preguntar por si la mascota recupera un nombre anterior.

**Caché.** Las respuestas públicas se revalidan siempre (`no-cache`), porque una mascota puede dejar de ser visible en cualquier momento. Las fotos sin cambios responden 304 vacío, después de comprobar que siguen siendo visibles.

Filtros del catálogo: `species` (`dog\|cat\|rabbit\|bird\|other`), `size` (`small\|medium\|large`), `gender` (`male\|female`), `search` (nombre o raza), `sort` (`recent\|oldest`), `page`, `perPage` (12 por defecto, máximo 48). Un valor inválido devuelve 400.

`speciesCounts` cuenta las mascotas de cada especie que cumplen **los demás** filtros: responde a «¿cuántas vería si eligiera esta?».

Las copias pequeñas se generan la primera vez que se piden, se guardan junto a la original (`….w480.webp`) y se borran con ella. Nunca se amplía: si la foto ya es más estrecha, o no se puede decodificar, se sirve la original.

`publisher` solo contiene nombre, ciudad y región en el listado; la ficha añade descripción, web y teléfono de la organización. Un espacio personal aparece como «Particular», sin esos datos.

Límites por IP: 240 peticiones/min (catálogo y ficha) y 1200/min (fotos).

## 2. Gestión (sesión, email verificado y membresía)

Base: `/api/v1/organizations/:orgId/pets`

| Método y ruta | Permiso | Cuerpo | Éxito |
|---|---|---|---|
| `GET /` | `pets:view` | `status`, `archived` (`true`: solo archivadas; si no, se excluyen), `species`, `search`, `sort`, `page`, `perPage` en la consulta | 200 `{ pets, pagination, statusCounts, archivedCount }` |
| `POST /` | `pets:create` | Datos de la mascota; `status` `available` (defecto) o `withheld` | 201 `{ pet }` |
| `GET /:petId` | `pets:view` | — | 200 `{ pet }` |
| `PATCH /:petId` | `pets:update` | Uno o más campos (no admite `status`) | 200 `{ pet }` |
| `PUT /:petId/status` | `pets:update` | `{ "status": "available" \| "withheld" }` | 200 `{ pet }` |
| `GET /:petId/health-notes` | `pets:view-health-notes` | — | 200 `{ healthNotes }` |
| `PUT /:petId/health-notes` | `pets:update-health-notes` | `{ "healthNotes": texto \| null }` | 200 `{ healthNotes }` |
| `POST /:petId/archive` | `pets:delete` | — | 200 `{ pet }`, con `archive: { at, by }` |
| `POST /:petId/restore` | `pets:delete` | — | 200 `{ pet }`; vuelve reservada o adoptada |
| `DELETE /:petId` | `pets:delete` | — | 204 (borrado lógico), o 409 si está adoptada o tiene solicitudes abiertas: ver [`STATE_MACHINES.md`](../domain/STATE_MACHINES.md) §5.5 |
| `GET /:petId/images/:imageId` | `pets:view` | `w` en la consulta | Bytes de la foto, `Cache-Control: private, no-cache` |
| `POST /:petId/images` | `pets:update` | Bytes de la foto (JPEG, PNG o WebP; hasta 5 MB) | 201 `{ image }` |
| `PUT /:petId/images/order` | `pets:update` | `{ "imageIds": [...] }` con todas las fotos una vez (si no, 400); la primera es la portada | 200 `{ pet }` |
| `DELETE /:petId/images/:imageId` | `pets:update` | — | 204 |

Las respuestas de gestión llevan `Cache-Control: no-store`. `pet` nunca incluye las notas internas de salud, y enviarlas con `POST` o `PATCH` devuelve 400. Las URLs de fotos que recibe el equipo son las de gestión, no las públicas.

## 3. Errores propios

| Código | HTTP | Cuándo |
|---|---|---|
| `NOT_FOUND` | 404 | Mascota inexistente, eliminada o **de otra organización**; organización de la que no eres miembro |
| `FORBIDDEN` | 403 | Miembro sin el permiso |
| `CONFLICT` | 409 | Slug ocupado, transición no permitida, estado cambiado a la vez, máximo de 10 fotos, mascota archivada, eliminación o archivo no permitidos |
| `PAYLOAD_TOO_LARGE` | 413 | Foto de más de 5 MB o JSON de más de 64 KB |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | El contenido no es una imagen admitida (se comprueba el contenido, no la cabecera) |
