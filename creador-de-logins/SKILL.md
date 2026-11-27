---
name: creador-de-logins
description: Crea el login de un proyecto en Cloudflare Workers + D1 con el modelo de isnomCMS (correo y contraseña, «Recordarme 30 días», límite de intentos, Turnstile, passkeys, verificación en dos pasos con códigos de recuperación, «olvidé mi contraseña» por correo con Resend, invitaciones y página de acceso en español). Úsala cuando el usuario pida login, inicio de sesión, cuentas, registro, invitar usuarios, 2FA o «un login como el de isnomCMS» para un Worker o una app web.
---

# Creador de logins (modelo isnomCMS para Workers)

isnomCMS (PHP, Hostinger) tiene el login que Jefté usa como referencia. Esta skill es su port a
Workers + D1. Solo las passkeys usan una librería (`@simplewebauthn/server@13`). Los archivos de `templates/` funcionan tal cual; cópialos y conéctalos
al router del proyecto.

| Archivo | Qué es |
|---|---|
| `templates/auth.ts` | Todo el núcleo: contraseñas, sesiones, intentos, Turnstile, TOTP, recuperación, `login()` y `completeTwoFactor()` |
| `templates/0001_auth.sql` | Tablas `users`, `sessions`, `login_attempts`, `recovery_codes` |
| `templates/login.html` | Página «Entrar» con pasos de 2FA, registro e invitación. Placeholders: `{{MARCA}}`, `{{LEMA}}`, `{{DESTINO}}`, `{{REGISTRO}}` (1/0), `{{PIE}}` |
| `templates/passkeys.ts` | Passkeys (WebAuthn): opciones y verificación para entrar y registrar, listar, quitar |
| `templates/passkey-navegador.js` | Lado del navegador, sin librerías: `window.passkey.entrar()` y `.registrar(etiqueta)`. Sírvelo en `/passkey-navegador.js` |
| `templates/estrellas.js` | Los campos secretos (contraseñas, claves, llaves de API) se ven como ★, nunca en texto ni con puntitos, y llevan un ojito para mostrarlos. Sírvelo junto a la página y basta con cargarlo: arma solo cada `<input type="password">`. Si la página muestra una llave ya creada, enmascárala también con ★ (primeros caracteres + ★★★… + últimos 4). |
| `templates/correo.ts` | Envío con Resend y plantilla de correo de una columna: etiqueta, título grande, «línea de rumbo» que termina en ✦, y bloques opcionales (`cifras` como tablero, `datos` clave→valor, `cita`, `secciones` con punto de color). Tablas + estilos en línea (Gmail, Apple Mail, Outlook) y versión texto. Pasa `firma`/`firmaUrl` para el pie de marca. |
| `templates/recuperar.ts` | «¿Olvidaste tu contraseña?»: enlace de 1 h y un uso, cierra sesiones y avisa por correo |
| `templates/rutas.ts` | Rutas `/api/auth/*` de ejemplo, listas para pegar en un router |

## Qué copia de isnomCMS y cómo cambia

| isnomCMS (PHP) | Aquí (Workers) |
|---|---|
| `password_hash` / bcrypt | PBKDF2-SHA256, 100 000 iteraciones (tope de Web Crypto en Workers), formato `pbkdf2$iter$sal$hash` |
| `$_SESSION` + `session_regenerate_id` | Token aleatorio en cookie `__Host-sesion` (HttpOnly, Secure, SameSite=Lax); en D1 solo su SHA-256. Cada login crea un token nuevo |
| `RememberToken` (selector:validator, 30 días) | Misma sesión con `remember=1` y `Max-Age` de 30 días; sin «recordarme» dura 12 h y es cookie de sesión |
| `LoginAttempt` (8 fallos / 15 min por IP o correo) | Igual, tabla `login_attempts`. El éxito limpia los fallos |
| `verifyTurnstile` (action, hostname, ≤ 5 min) | Igual. Se apaga sola si faltan `TURNSTILE_SITEKEY` o `TURNSTILE_SECRET` |
| `Csrf::verify()` | Cabecera `Origin` igual al origen + SameSite=Lax (`sameOrigin(req)`) |
| `beginTwoFactor` (pendiente 5 min) | Fila en `sessions` con `pending_2fa=1` y cookie `__Host-2fa` de 5 min |
| `TotpService` + `SecretCipher` + recuperación | TOTP RFC 6238 (±30 s, cada paso se acepta una vez), secreto cifrado AES-GCM con `APP_KEY`, 8 códigos de recuperación de un solo uso |
| Passkeys (WebAuthn) + «Iniciar sesión con Passkey» bajo un separador «O» | Igual, con `passkeys.ts`. Retos de un uso en `webauthn_challenges` (5 min, cookie `__Host-reto`). La passkey cuenta como los dos pasos: no pide TOTP |
| — | «¿Olvidaste tu contraseña?» con Resend (`recuperar.ts`): solo aparece si hay correo configurado |
| Mensajes | Mismos textos: «Correo o contraseña incorrectos.», «Demasiados intentos. Intenta de nuevo en unos minutos.», «No pudimos validar el CAPTCHA. Intenta de nuevo.», «Código incorrecto o ya utilizado.» |

## Pasos

1. **Tablas.** Copia `0001_auth.sql` a `migrations/` (súmale las tablas del proyecto, p. ej. espacios o roles)
   y aplícala: con `cf` es `cf d1 migrations apply <DATABASE_ID> --dir migrations` (pide el ID, no el nombre).
2. **Secretos y llaves.** Nunca en el código ni en el chat.
   - `APP_KEY` = 32 bytes aleatorios en base64 (`openssl rand -base64 32`), como secret.
   - **Turnstile siempre activo en producción.** Crea el widget con `cf turnstile widgets create --name "<App> login" --domains <dominio> --widget-mode managed`,
     guarda la salida en un archivo 600 (trae el secreto), pon `TURNSTILE_SITEKEY` como texto y sube `TURNSTILE_SECRET` con
     `cf deploy --secrets-file <archivo>`; borra el archivo. En local déjalo apagado (las llaves de prueba devuelven otro hostname).
   - **Correo:** `RESEND_API_KEY` (secret) y `FROM_EMAIL` (texto, dominio verificado en Resend; los proyectos de Jefté usan isnom.org).
     Pide a la persona que cargue la llave ella misma (`cf workers secrets update RESEND_API_KEY`, que pide el valor sin mostrarlo); no la busques en sus archivos.
   - **Passkeys:** `npm i @simplewebauthn/server@13`. El RP ID y el origen salen del `Origin` de la petición.
3. **Rutas.** Copia `auth.ts` y adapta `templates/rutas.ts`. Contrato que espera `login.html`:
   - `GET  /api/auth/config` → `{signedIn, signup, turnstileSitekey, turnstileAction}`
   - `POST /api/auth/login` `{email,password,remember,turnstile}` → `200 {ok,redirect}` · `202 {twoFactor:true}` · `4xx {error}`
   - `POST /api/auth/2fa` `{code}` → `200 {ok,redirect}`
   - `POST /api/auth/registro` `{name,workspace,email,password,turnstile}` (solo si hay registro abierto)
   - `GET/POST /api/auth/invitacion` (`?token=` / `{token,name,password}`)
   - `POST /api/auth/salir`
   - 2FA desde ajustes: `POST /api/auth/2fa/iniciar` → `{secret, otpauth}`; `POST /api/auth/2fa/activar {code}` → `{recoveryCodes}`; `POST /api/auth/2fa/desactivar {code}`
   - Passkeys: `POST /api/auth/passkey/opciones-entrada`, `POST /api/auth/passkey/entrar {credential}`; con sesión:
     `POST /api/auth/passkey/opciones-registro`, `POST /api/auth/passkey/registrar {credential,label}`, `GET /api/auth/passkeys`, `POST /api/auth/passkey/borrar {id}`
   - Recuperar: `POST /api/auth/recuperar {email,turnstile}` (siempre la misma respuesta), `GET/POST /api/auth/restablecer` (`?token=` / `{token,password}`)
   - `config` también responde `email` y `passkeys` para que la página muestre u oculte esas opciones.
4. **Página.** Copia `login.html` a los estáticos (p. ej. `/entrar`), rellena los placeholders y ajusta solo
   las variables de `:root` a la marca del proyecto. La estructura de isnomCMS es: marca → línea → formulario
   (aviso, correo, contraseña, «Recordarme durante 30 días», Turnstile, Entrar) → alternativa.
5. **Proteger la app.** En cada ruta privada: `const s = await getSession(env, req)`; sin sesión, `302 /entrar`
   para HTML y `401 {error}` para `/api/*`. Rechaza con 403 toda petición que cambie datos si `!sameOrigin(req)`.
6. **Probar** (mínimo): contraseña mala → 401; 9.º fallo → 429; entrar con y sin «recordarme» (mirar `Max-Age`);
   salir borra la fila; 2FA: activar, salir, entrar → 202, código bueno → 200, el mismo código otra vez → 401;
   un código de recuperación sirve una sola vez; passkeys con un autenticador de software ES256 (atestación `none`):
   registrar, entrar, origen falso → 401, reto reusado → 401, passkey quitada → 401. `cf dev` sirve para probar en local,
   pero reescribe `Origin` al dominio de la ruta: usa ese origen en la prueba. En producción no mandes `CF-Connecting-IP` (error 1000).

## Reglas

- Nunca guardes tokens, contraseñas ni secretos TOTP en claro. Nunca los devuelvas en logs.
- Mismo mensaje para «no existe» y «contraseña mala»; `verifyPassword` gasta el mismo tiempo en ambos casos.
- Las invitaciones guardan solo el hash del token, caducan (7 días sugeridos) y se usan una vez.
- Con correo, la invitación se manda y además queda el enlace para copiar; sin correo, solo el enlace (dilo en la interfaz).
- «Olvidé mi contraseña» solo se muestra si hay correo; al usarlo se cierran todas las sesiones y se avisa por correo.
- No metas credenciales reales del usuario en pruebas; crea cuentas de prueba y bórralas al terminar.
