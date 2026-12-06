---
name: testflight
description: Sube builds de una app de Apple (iPhone, iPad y Mac) a TestFlight, les pone las notas de «Qué hay de nuevo», los asigna a un grupo de testers (por omisión AMIGOS) y los manda a la revisión beta de TestFlight, todo con la API de App Store Connect. Úsala cuando el usuario pida subir un build, mandarlo a TestFlight o a revisión beta, asignar un build a un grupo, o revisar en qué estado va un build. Nunca manda nada a la revisión de la App Store.
---

# TestFlight: subir, asignar y mandar a revisión beta

Todo se hace con la **API de App Store Connect** firmando cada llamada con la clave de API del usuario.
Xcode y `xcrun altool` solo **suben**; no asignan grupos ni mandan a revisión. Para eso está `scripts/revision-testflight.mjs`.

## Reglas

- **Los builds los aprueba el usuario.** No subas ni mandes a revisión sin un «sí» suyo para ese build en esta conversación.
- **Solo revisión beta de TestFlight.** Nunca crees versiones de App Store ni `appStoreVersionSubmissions`.
- **Credenciales solo del entorno**: `ASC_KEY_ID`, `ASC_ISSUER_ID` y la clave en `~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8`.
  No escribas los IDs ni la clave en un repo, no los imprimas y no los pongas en mensajes. Si no están en el entorno, pídeselos al usuario
  o búscalos donde él ya los dejó (sin mostrarlos) y cárgalos en un archivo temporal de la sesión.
- La clave necesita rol **App Manager** o **Admin**.

## Pasos

1. **Subir.** Usa el script del proyecto si existe (en Kimá: `apple/Kima/scripts/testflight.sh` para iPhone/iPad y `--mac --no-bump` para Mac;
   el primero sube el número de build). Si no hay, `xcodebuild archive` + `-exportArchive` con `destination=upload`.
   Haz commit del cambio de número de build.
2. **Esperar, notas, grupo y revisión** en un solo comando (tarda unos minutos mientras Apple procesa; córrelo en segundo plano):
   ```bash
   node ~/.claude/skills/testflight/scripts/revision-testflight.mjs --bundle <bundle id> --build <número> --grupo AMIGOS --notas "Qué hay de nuevo"
   ```
   - Espera hasta que los builds con ese número salgan de `PROCESSING` (por omisión espera 2: iOS y Mac; `--plataformas 1` si subiste uno).
   - Pone las notas en todas las localizaciones del build.
   - Asigna los builds `VALID` al grupo (lo busca por nombre).
   - Manda cada uno a revisión beta, salvo que ya esté en revisión o aprobado, o que el grupo sea interno (no la necesita).
3. **Ver el estado** sin cambiar nada: el mismo comando con `--revisar`.

Notas en el idioma del proyecto, una o dos frases de lo que cambió para quien prueba.

## Cuando algo falla

| Síntoma | Causa y arreglo |
|---|---|
| No se puede asignar o mandar a revisión | El build sigue en `PROCESSING`: espera (el script ya lo hace). |
| Build en «Missing Compliance» | Falta `ITSAppUsesNonExemptEncryption` en el Info.plist (`NO` si solo usa HTTPS); para el build atascado, responde la pregunta de cifrado en App Store Connect. |
| `INVALID` | Apple mandó un correo con el motivo (íconos, permisos, firma). Corrige y sube otro número. |
| 401 / 403 | Credenciales mal cargadas o la clave no tiene rol suficiente. |
| La revisión beta pide datos | Falta «Información de prueba» (contacto y cuenta demo) en TestFlight → la primera vez se llena en App Store Connect. |
| Otra instancia «no puede» | Normalmente no tiene la `.p8` o las variables (otra carpeta, nube o sandbox), o usa `altool`, que no asigna. |
