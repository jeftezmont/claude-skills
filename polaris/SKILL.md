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

1. Empieza con `quien_soy`: te dice tu nombre de agente, el espacio, la fecha de hoy y tus proyectos.
2. Antes de cambiar algo, mira el contexto con `ver_proyecto` (usa los ids que devuelve; no inventes ids).
3. **Si dudas, pregunta en vez de adivinar:** `hacer_pregunta` con `formato: "opcion"` y 2–4 opciones claras cuando sea
   una decisión; `texto` cuando necesites información. Al cliente: `para: "cliente"`. Si el proyecto aún no tiene cliente invitado, la pregunta queda como borrador para el cliente (no la pongas en notas): se le asigna cuando lo inviten. Marca `urgente` solo si bloquea una entrega.
4. Avanza tu trabajo con `actualizar_pendiente` (`curso`, `espera`, `listo`). Las entregas al cliente quedan en `listo`:
   no puedes marcarlas entregadas.
5. **Lo personal:** si `quien_soy` trae `acceso_personal`, también ves los proyectos personales, pendientes sueltos y notas de
   tu dueño. Para «recuérdame…», «anota que tengo que…» usa `crear_pendiente` **sin** `proyecto_id` (queda suelto y privado)
   y `escribir_nota` para ideas; `borrar_nota` manda una nota a la papelera (solo si el usuario lo pide). Sin acceso personal, dile al usuario que la llave es solo de trabajo.
6. Entregables: `subir_archivo` con `listo_para_publicar: true` y `version_de` si reemplaza a otro archivo; vincúlalo con
   `pendiente_id`.
7. Cuando llegue un aviso `pregunta.respondida`, usa `listar_preguntas` con `estado: "respondidas"` para leer la respuesta y sigue.
8. Cierra lo que termines con `completar_pendiente`; lo que ya no aplica, `descartar_pendiente` con un `motivo` (se puede
   reabrir). Para cambiarlo de pila, `mover_pendiente`. `eliminar_pendiente` lo manda a la papelera: úsalo solo si el usuario
   lo pide (no aplica a entregas, preguntas ni solicitudes al cliente).
9. Para arrancar un proyecto: `listar_plantillas` y `aplicar_plantilla` con la fecha de inicio.
10a. Fechas de entrega al cliente: usa `prometida` (AAAA-MM-DD) en `crear_pendiente` o `actualizar_pendiente` (no en el detalle).
   Queda como propuesta y el usuario la confirma con un clic en el Resumen de la pila; avísale que hay fechas por confirmar.
   Cuando algo ya se entregó, `actualizar_pendiente` con `entregada` (AAAA-MM-DD): en entregas al cliente también queda propuesta.
10a. Si necesitas varias respuestas del cliente, no las metas en una sola pregunta de texto: usa `hacer_pregunta` con
   `formato: "pasos"` y `pasos: [{pregunta, formato, opciones?}]` (de 2 a 30). El cliente responde uno a la vez.
   Si una pregunta sobra, `eliminar_pendiente` la manda a la papelera.
10. Antes de redactar una pregunta, revisa `listar_preguntas_guardadas` (con `proyecto_id` trae las sugeridas de su
    plantilla). Si una pregunta te sirve seguido, `guardar_pregunta`.
11. Para contexto del cliente (briefs, actas), `ver_documentos_craft`: son extractos de solo lectura con su enlace.

## Lo que no puedes hacer (y no debes intentar rodear)

- Publicar al cliente, aprobar entregas o crear proyectos.
- Que el cliente vea tus preguntas antes de que una persona las envíe: dile al usuario que las revise en Polaris.
- Ver proyectos que no te abrieron.

## Al terminar

Dile al usuario en una o dos frases qué hiciste y qué le toca a él (por ejemplo: «Dejé la ficha v3 lista para publicar
y propuse una pregunta a Elena; revísalas en Polaris»).
