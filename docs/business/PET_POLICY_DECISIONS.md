# Decisiones de negocio: mascotas

**Fecha:** 2026-12-25 · **Estado:** **confirmadas y aplicadas** en la Fase 4.2 (1B, 2C, 3B y 4C). Decide: responsable del proyecto.

| # | Pregunta | Decisión | Reglas |
|---|---|---|---|
| 1 | ¿Quién ve la ficha de una mascota reservada? | **1B** Ficha mínima | BR-PET-06 |
| 2 | ¿Quién ve la información sanitaria? | **2C** Resumen público y notas internas | BR-PET-07 |
| 3 | ¿Se puede eliminar una mascota adoptada o en proceso? | **3B** No; se archiva | BR-PET-08, BR-PET-09 |
| 4 | ¿Cambia la dirección al renombrar? | **4C** Sí, y las anteriores redirigen | BR-PET-10 |

## Qué se aplicó

**1B.** El servidor solo entrega de una mascota `withheld` la dirección, el nombre, la especie, el estado y la foto de portada. No entrega organización, contacto, ciudad, historia, salud, raza, edad, otras fotos ni identificador. Las demás fotos responden 404 en su dirección pública; el equipo las ve por otra ruta, con sesión.

**2C.** `healthSummary` es público. Las notas internas tienen ruta y permisos propios: consultar (`pets:view-health-notes`) y modificar (`pets:update-health-notes`). **Los textos que ya existían pasaron a ser internos**: podían contener datos que nadie revisó para publicar. Cada equipo debe completar el resumen público.

**3B.** Una mascota adoptada o con un proceso activo no se elimina. Archivar la retira del público y de las listas, conserva todo y registra quién y cuándo. La archiva y restaura quien tiene `pets:delete`. Una mascota restaurada vuelve **reservada** (o adoptada, si lo estaba): publicarla de nuevo es una decisión expresa del equipo.

> **Dependencia de Adopciones.** Para eliminar hay que demostrar que no existe ningún proceso abierto, y eso solo lo sabrá `modules/adoptions`. Hasta entonces la respuesta es «desconocido» y **ninguna mascota se puede eliminar**, solo archivar. Contrato: `AdoptionProcesses` en `modules/pets/src/application/ports.ts`.

**4C.** Cada dirección usada queda reservada para siempre a su mascota, aunque se archive o elimine. Las anteriores y el identificador permanente (`/mascotas/{id}`, adecuado para QR) responden 301 hacia la actual.

## Preguntas que siguen abiertas

1. ¿Las fichas `in_process` y `adopted` deben seguir completas, con contacto? Hoy sí: la decisión 1B solo trata las reservadas.
2. ¿Cuánto tiempo se conservan los datos y fotos de mascotas archivadas o eliminadas? Hoy, indefinidamente. Conviene fijarlo con asesoría legal.
3. Al implementar Adopciones: ¿puede eliminarse una mascota con procesos ya cerrados sin adopción?

---

# Alternativas evaluadas

Se conservan como contexto. «Hoy» describe el comportamiento **anterior** a la Fase 4.2.

## 1. Fichas de mascotas reservadas (`withheld`)

**Hoy.** Al reservar, la mascota sale del catálogo, pero su ficha sigue abierta para quien tenga el enlace, con un aviso de publicación en pausa. Sus fotos también siguen disponibles.

| Opción | A favor | En contra |
|---|---|---|
| **1A** Dejarlo así | Los enlaces compartidos siguen funcionando | «Reservar» parece ocultar más de lo que oculta: historia, salud y teléfono siguen a la vista |
| **1B** Ficha mínima: nombre, foto y «no disponible por ahora» | No rompe enlaces y deja de exponer detalles | Hay que definir qué campos quedan |
| **1C** Responder «no encontrada» | Máxima discreción | Quien guardó el enlace cree que hubo un error; no se distingue de una eliminada |

**Recomendación: 1B.** Las causas habituales de una reserva (enfermedad, cuarentena, un conflicto) son justo las que conviene no detallar. Si se elige 1C, conviene que el equipo siga pudiendo ver la ficha.

**Coste:** pequeño. Un cambio en la API pública (los datos deben quitarse en el servidor, no solo ocultarse en la web) y otro en la ficha. Sin migración.

## 2. Información sanitaria (`medical_notes`)

**Hoy.** Es un único texto libre y público. El formulario lo advierte bajo el campo.

| Opción | A favor | En contra |
|---|---|---|
| **2A** Todo público | Transparencia: quien adopta conoce los cuidados necesarios | Un texto libre puede acabar incluyendo datos de personas (veterinarios, rescatistas, direcciones) |
| **2B** Todo privado hasta iniciar una adopción | Minimiza la exposición | Se pierde información útil para decidir y aumentan las consultas repetidas |
| **2C** Dos partes: resumen público (esterilización, vacunas, necesidades especiales) y notas internas del equipo | Cada dato con su público | Requiere migración y revisar los textos ya escritos |

**Recomendación: 2C**, y mantener 2A hasta entonces. Ocultar un tratamiento o una enfermedad crónica a quien va a adoptar sería peor que mostrarla, así que el resumen público debería incluir siempre las necesidades especiales.

**Por decidir si se elige 2C:** los textos actuales, ¿pasan a ser públicos o internos? Lo prudente es dejarlos internos y pedir al equipo que complete el resumen, aunque las fichas queden sin datos de salud mientras tanto.

**Coste:** medio. Migración aditiva, formulario, API y revisión manual de los textos.

## 3. Eliminar mascotas adoptadas o con un proceso activo

**Hoy.** Se puede eliminar en cualquier estado, con el permiso `pets:delete` y confirmación. Es un borrado lógico: la fila y las fotos se conservan en el servidor, pero no hay pantalla para recuperarla.

| Opción | A favor | En contra |
|---|---|---|
| **3A** Dejarlo así | Simple | Una adopción o un seguimiento podrían quedarse sin su mascota |
| **3B** Impedirlo si está `in_process` o `adopted`; ofrecer **archivar** (sale de las listas, conserva el historial) | Protege la trazabilidad del compromiso de adopción | Añade un concepto más |
| **3C** Permitirlo solo a propietarios o administradores, con motivo obligatorio | Cubre errores de registro | El historial puede perderse igualmente |

**Recomendación: 3B**, y aplicarla **junto con el módulo de Adopciones**, que es quien sabrá si hay un proceso real. Para los registros creados por error bastaría con devolver antes la mascota a «Disponible».

**Relacionado, con impacto legal:** cuánto tiempo se conservan los datos y fotos de mascotas eliminadas. Hoy, indefinidamente. Conviene fijar un plazo con asesoría, sobre todo por las publicaciones de particulares.

**Coste:** pequeño para impedirlo; medio si incluye archivar y restaurar.

## 4. Identificadores permanentes en las direcciones

**Hoy.** La dirección usa el nombre (`/mascotas/nieve`). Al renombrar se genera otra y la anterior devuelve «no encontrada», así que se rompen los enlaces compartidos en redes, los carteles con QR y los resultados de buscadores.

| Opción | A favor | En contra |
|---|---|---|
| **4A** Dejarlo así | Direcciones siempre acordes con el nombre | Enlaces rotos |
| **4B** Fijar la dirección al crear la mascota | Muy simple; nada se rompe | Un nombre corregido deja una dirección desactualizada para siempre |
| **4C** Guardar las direcciones anteriores y redirigir a la actual | Nada se rompe y la dirección queda bien | Una tabla más; una dirección usada no se puede reutilizar |
| **4D** Añadir un código fijo (`/mascotas/nieve-k3f9`) y buscar solo por él | Permanente aunque cambie el nombre; ideal para QR | Direcciones menos limpias; obliga a redirigir todas las actuales |

**Recomendación: 4C.** Conviene decidirlo **antes de publicar en producción o de imprimir QR**: los enlaces que se rompan antes no se podrán recuperar, porque las direcciones anteriores no se guardan.

**Coste:** pequeño. Una tabla nueva, una consulta adicional cuando la ficha no aparece y su redirección.
