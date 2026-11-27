---
name: polaris
description: Trabaja en Polaris (polaris.isnom.dev) por su MCP — pendientes, preguntas al cliente, archivos y entregas de un estudio. Úsala cuando el usuario pida revisar o mover pendientes de Polaris, preguntarle algo a un cliente, subir una entrega o un archivo, ver qué respondió un cliente, o cuando lleguen avisos de Polaris (pregunta.respondida, archivo.subido, entrega.cambios).
---

# Polaris por MCP

Polaris organiza los pendientes de un estudio, su equipo y las entregas a clientes. Tienes un servidor MCP
(`https://polaris.isnom.dev/mcp`) con herramientas en español. Si no aparecen herramientas de Polaris, pide al
usuario una llave en **Polaris → avatar → Agentes de IA** y conéctalo:

```bash
claude mcp add --transport http polaris https://polaris.isnom.dev/mcp --header "Authorization: Bearer <llave>"
```

Pídele al usuario la clave API (empieza con `pol_agente_`) y úsala solo para configurar la conexión: no la
guardes en archivos del proyecto ni la repitas en tus respuestas. Después llama a `quien_soy` para confirmar el acceso.

## Cómo trabajar

1. Empieza con `quien_soy`: tu nombre de agente, el espacio, la fecha, tus proyectos y tus `permisos` (alcance, acceso personal, fechas sin confirmación).
2. Antes de cambiar algo mira el contexto: `ver_proyecto`, `buscar` (texto en pendientes, preguntas, notas y archivos) o `mi_dia`. Usa los ids que devuelven; no inventes ids. `listar_personas` da los ids para `responsable_id` y `para`.
3. **Si dudas, pregunta en vez de adivinar:** `hacer_pregunta` con `formato: "opcion"` y 2–4 opciones claras para una decisión; `texto` para información. Al cliente: `para: "cliente"` (si la pila aún no tiene cliente invitado, queda como borrador y se le asigna al invitarlo; no la pongas en notas). Para varias respuestas del cliente usa un cuestionario: `formato: "pasos"` con `pasos: [{pregunta, formato, opciones?}]` (2 a 30). Marca `urgente` solo si bloquea una entrega.
4. Antes de redactar, revisa `listar_preguntas_guardadas` (con `proyecto_id` trae las sugeridas de su plantilla); `guardar_pregunta` si te sirve seguido. Para corregir una pregunta sin respuesta: `editar_pregunta`; si el cliente ya la ve: `descartar_pendiente` y crea otra.
5. Avanza con `actualizar_pendiente` (`curso`, `espera`, `listo`, `urgente`, `limite_interno`; `""` quita una fecha). Cierra con `completar_pendiente`; lo que ya no aplica, `descartar_pendiente` con `motivo`; `mover_pendiente` para cambiarlo de pila.
6. **Fechas con el cliente:** `prometida` (entrega prometida) y `entregada` (fecha real), siempre AAAA-MM-DD y nunca en el detalle. Sin el permiso de fechas quedan como propuesta: avisa al usuario que las confirme en el Resumen de la pila, y deja las entregas en `listo`. Con el permiso se aplican directo.
7. **Lo personal:** con `acceso_personal` también ves los proyectos personales, pendientes sueltos y notas de tu dueño. Para «recuérdame…» usa `crear_pendiente` **sin** `proyecto_id`; para ideas, `escribir_nota`; `editar_nota` cambia texto, color o la fija en su pila.
8. Entregables: `subir_archivo` con `listo_para_publicar: true` y `version_de` si reemplaza a otro; vincúlalo con `pendiente_id` (del mismo proyecto).
9. Avances para el cliente: `escribir_avance` deja un borrador (máx. 600 caracteres) que publica una persona; `editar_avance`/`borrar_avance` solo sirven mientras siga en borrador. Revisa `listar_avances` para no repetir.
10. Antes de preparar una nueva versión, lee `listar_comentarios` (por `archivo_id` o `proyecto_id`): ahí está lo que pidió el cliente y si aprobó o pidió cambios. Si una respuesta trae `corregida`, usa la versión nueva. Si te falta material del cliente (logo, fotos, textos), usa `pedir_archivo` con el `pendiente_id` al que pertenece: queda como propuesta que envía una persona, y al subirlo llega el aviso `solicitud.entregada`. Si lo que toca es que el cliente haga o revise algo (sin archivo obligatorio), usa `encargar_al_cliente`; también es propuesta.
11. Para arrancar un proyecto: `listar_plantillas` y `aplicar_plantilla` con la fecha de inicio. `actualizar_proyecto` cambia el color de la pila.
12. Contexto del cliente (briefs, actas): `ver_documentos_craft` (extractos de solo lectura con su enlace).
13. Eliminar solo si el usuario lo pide: `eliminar_pendiente` (pendientes y preguntas) y `borrar_nota`. Van a la papelera de tu dueño; se deshacen con `listar_papelera` y `restaurar_papelera`.
14. Tras un aviso `pregunta.respondida`: `listar_preguntas` con `estado: "respondidas"`. Para seguir un cuestionario a medias: `estado: "abiertas"` (trae el avance por paso).

## Lo que no puedes hacer (y no debes intentar rodear)

- Publicar archivos al cliente, aprobar entregas, crear proyectos o cambiar miembros.
- Eliminar, descartar o cambiar de pila entregas y solicitudes al cliente; cambiar el texto de lo que el cliente ya ve.
- Que el cliente vea tus preguntas antes de que una persona las envíe: dile al usuario que las revise en Polaris.
- Ver proyectos que no te abrieron.

## Al terminar

Dile al usuario en una o dos frases qué hiciste y qué le toca a él (por ejemplo: «Dejé la ficha v3 lista para publicar
y propuse una pregunta a Elena; revísalas en Polaris»).

Otras herramientas útiles: `listar_proyectos`, `listar_pendientes` (filtros por proyecto, estado o `solo_mios`), `reabrir_pendiente`, `listar_notas`, `leer_archivo` (trae también los comentarios), `actividad_reciente`, `editar_pregunta_guardada` y `borrar_pregunta_guardada`.

En cuestionarios por pasos, una respuesta `(Sin respuesta)` es un paso saltado y `(Ya lo adjunté en una pregunta anterior)` significa que el archivo está en un paso previo.

Notas compartidas: para dejar algo por escrito con el equipo de una pila usa `escribir_nota` con `proyecto_id` y `compartir: "equipo"`; con el cliente, `compartir: "cliente"` (queda como propuesta que una persona comparte). Lee primero `listar_notas` con `compartidas: true` para no repetir; en notas de otros solo corrige el texto.

Pendientes que te asignan: al llegar el aviso `pendiente.asignado` (con `responsable.es_agente` y tu id), o al empezar, revisa `mi_dia` → `asignados_a_ti`. Trabájalo, reporta con `escribir_avance` (`pendiente_id`) y ciérralo con `completar_pendiente`: queda «listo para revisión» y una persona confirma. Para ordenar el trabajo usa `relacionar` (bloquea / depende_de / relacionado, o con preguntas y archivos) y manda `pendiente_id` en `hacer_pregunta` y `pedir_archivo` para que lo que suba el cliente quede en su pendiente.

Límites: el contexto de una pregunta llega hasta 5000 caracteres (cada paso, 2000). Si te pasas, la herramienta da error y no guarda: divide el texto. Para convertir una pregunta existente a «pasos», usa `editar_pregunta` con `formato: "pasos"`: así se conserva su fecha interna.
