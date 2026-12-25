# Decisiones del proceso de adopción (Fase 5)

**Confirmadas:** 2026-12-25. La máquina de estados está en [`STATE_MACHINES.md`](../domain/STATE_MACHINES.md) §5.6 y la API en [`API_ADOPTIONS_CONTRACT.md`](../technical/API_ADOPTIONS_CONTRACT.md).

| # | Pregunta | Sistema anterior | Decisión | Reglas |
|---|---|---|---|---|
| 1 | ¿Cuántas solicitudes puede recibir una mascota a la vez? | Una: la primera la sacaba del catálogo | **Varias; el equipo elige.** Al aprobar una, las demás quedan en espera hasta la entrega | BR-ADP-09, BR-ADP-10 |
| 2 | ¿Cuándo pasa a «Adoptado»? | Al aprobar | **Al confirmar la entrega.** Si una adopción aprobada se cae, la mascota vuelve **reservada** | BR-ADP-11, BR-ADP-12 |
| 3 | ¿Quién ve los datos de quien postula? | Todo el equipo | **Solo quien decide** (`adoptions:update-status`). El resto ve mascota, estado y fecha | BR-ADP-13 |
| 4 | ¿Acta de adopción en PDF? | Se generaba al aprobar, en una carpeta pública | **Aplazada**: su texto, el DNI y la firma requieren revisión legal | — |

## Criterios prudentes aplicados sin consulta

Se pueden cambiar sin rehacer el módulo.

- Quien puede decidir en una organización no postula a sus mascotas, y nadie revisa su propia solicitud aunque entre después al equipo.
- Quien postuló puede retirarse mientras la solicitud está abierta, también si ya fue aprobada.
- La nota del equipo es interna: quien postula no la recibe ni sabe que existe.
- Además de los dos correos que ya existían (solicitud nueva y aprobación), se avisa a quien postuló si no fue aceptado, si se canceló o si la mascota se fue con otra familia; y al equipo si se retira alguien aprobado.
- Una mascota sin solicitudes abiertas se puede eliminar aunque tuviera otras ya cerradas sin adopción: es un borrado lógico y quien postuló conserva su registro.
- Una organización con solicitudes abiertas no se puede archivar: esas personas se quedarían sin respuesta.

## Preguntas que siguen abiertas

1. ¿Cuánto tiempo se conservan las respuestas de solicitudes cerradas? Son datos personales; hoy, indefinidamente. Conviene fijarlo con asesoría legal.
2. ¿Qué ocurre con las solicitudes si una persona pide eliminar su cuenta? Hoy la base lo impide (`RESTRICT`) y no existe esa función.
3. ¿Hace falta un límite de solicitudes abiertas por persona? Hoy no lo hay; solo un límite técnico de 20 envíos por hora.
4. ¿Debe saber quien espera que ya se aprobó a otra persona? Hoy su solicitud sigue «En revisión», aunque la ficha pública indica que hay un proceso iniciado.
5. ¿Cómo se revierte una entrega confirmada (devolución de la mascota)? `adopted` es terminal.
6. El compromiso que acepta quien postula conserva el texto anterior, que anuncia un seguimiento posterior. Los seguimientos aún no están implementados en 2.0.
