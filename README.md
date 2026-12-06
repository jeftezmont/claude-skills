<h1 align="center">Skills de Claude · isnom</h1>

<p align="center">
  <b>Habilidades para Claude Code sacadas de proyectos propios de Jefté Montenegro.</b><br>
  <i>Claude Code skills distilled from Jefté Montenegro's own projects.</i>
</p>

<p align="center">
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude%20Code-skills-D97757">
  <img alt="Skills" src="https://img.shields.io/badge/skills-4-2EA44F">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-plantillas-3178C6?logo=typescript&logoColor=white">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white">
</p>

<p align="center">
  <a href="#-espa%C3%B1ol">🇲🇽 Español</a> · <a href="#-english">🇺🇸 English</a>
</p>

---

# 🇲🇽 Español

Skills para Claude Code sacadas de proyectos propios. Viven en `~/.claude/skills/`.

## 🧰 Skills

| Skill | Basada en | Qué hace |
|---|---|---|
| [`creador-de-logins`](creador-de-logins/SKILL.md) | isnomCMS | Login para Cloudflare Workers + D1: correo y contraseña, «Recordarme 30 días», límite de intentos, Turnstile, passkeys, verificación en dos pasos con códigos de recuperación, «olvidé mi contraseña» con Resend e invitaciones. Página de acceso en español. |
| [`creador-de-miniaturas`](creador-de-miniaturas/SKILL.md) | cvltmag | Miniaturas con el diseño de las tarjetas OG de cvltmag: SVG dinámico en un Worker, PNG/JPG con Chrome y reducción de fotos a WebP en el navegador. También miniaturas animadas (`og:video`) para Mensajes. |
| [`polaris`](polaris/SKILL.md) | Polaris (hoy Kimá) | Trabaja en Kimá por su MCP: pendientes, preguntas al cliente, archivos y entregas, con las reglas de visto bueno humano. |
| [`testflight`](testflight/SKILL.md) | Apps de Apple | Sube builds, pone las notas, los asigna a un grupo (AMIGOS) y los manda a la revisión beta de TestFlight con la API de App Store Connect. Nunca manda nada a la revisión de la App Store. |

Primer uso real: [Polaris](https://github.com/jeftezmont/polaris).

## 🧭 Cómo funcionan

Cada skill es una carpeta con un `SKILL.md` (cuándo usarla y cómo) y, si hace falta, plantillas y scripts. Claude Code lee la descripción de cada `SKILL.md` y carga la skill cuando tu petición encaja.

```mermaid
flowchart LR
    U["Tu petición<br/>en Claude Code"] --> M{"¿Encaja con la descripción<br/>de alguna skill?"}
    M -->|"login, cuentas, 2FA"| L["creador-de-logins<br/>templates/ → tu Worker"]
    M -->|"miniaturas, imagen OG"| T["creador-de-miniaturas<br/>templates/ y scripts/"]
    M -->|"pendientes de Kimá"| P["polaris<br/>MCP de Kimá"]
    M -->|"subir a TestFlight"| F["testflight<br/>scripts/revision-testflight.mjs"]
    M -->|"ninguna"| N["Claude trabaja sin skill"]
```

### Flujo de `testflight`

```mermaid
sequenceDiagram
    actor U as Jefté
    participant C as Claude Code
    participant X as Script del proyecto (Xcode)
    participant A as App Store Connect (API)

    U->>C: «Sube el build a TestFlight» (con su visto bueno)
    C->>X: Archiva y sube el build
    C->>A: revision-testflight.mjs --bundle … --build …
    A-->>C: El build sale de PROCESSING
    C->>A: Pone las notas y asigna el grupo (AMIGOS)
    C->>A: Manda a revisión beta de TestFlight
    A-->>C: Estado del build
```

## 🗂️ Estructura

```
creador-de-logins/       SKILL.md + templates/ (auth.ts, passkeys.ts, correo.ts, login.html, SQL…)
creador-de-miniaturas/   SKILL.md + templates/ (miniatura.ts, loop.swift, og-rangos.js) + scripts/ (render.mjs, loop.mjs)
polaris/                 SKILL.md
testflight/              SKILL.md + scripts/revision-testflight.mjs
```

## 🚀 Instalar en otra máquina

```bash
git clone https://github.com/jeftezmont/claude-skills.git ~/.claude/skills
```

Si `~/.claude/skills` ya existe, clona en otra carpeta y copia las carpetas de las skills.

Para `testflight`, las credenciales de App Store Connect (`ASC_KEY_ID`, `ASC_ISSUER_ID` y la clave `.p8`) viven fuera del repositorio, en `~/.appstoreconnect/`; nunca se escriben en un repo.

## 📄 Licencia y autoría

Sin licencia publicada: todos los derechos reservados. Hecho por [Jefté Montenegro](https://github.com/jeftezmont).

---

# 🇺🇸 English

Claude Code skills distilled from my own projects. They live in `~/.claude/skills/`. The skills themselves are written in Spanish.

## 🧰 Skills

| Skill | Based on | What it does |
|---|---|---|
| [`creador-de-logins`](creador-de-logins/SKILL.md) | isnomCMS | A login for Cloudflare Workers + D1: email and password, "Remember me for 30 days", attempt limits, Turnstile, passkeys, two-step verification with recovery codes, "forgot my password" through Resend, and invitations. Spanish sign-in page. |
| [`creador-de-miniaturas`](creador-de-miniaturas/SKILL.md) | cvltmag | Thumbnails in the style of cvltmag's OG cards: dynamic SVG in a Worker, PNG/JPG with headless Chrome, and in-browser photo reduction to WebP. Also animated thumbnails (`og:video`) for Messages. |
| [`polaris`](polaris/SKILL.md) | Polaris (now Kimá) | Works in Kimá through its MCP: to-dos, client questions, files and deliverables, with human-approval rules. |
| [`testflight`](testflight/SKILL.md) | Apple apps | Uploads builds, sets the notes, assigns them to a group (AMIGOS) and sends them to TestFlight beta review using the App Store Connect API. It never submits anything to App Store review. |

First real use: [Polaris](https://github.com/jeftezmont/polaris).

## 🧭 How they work

Each skill is a folder with a `SKILL.md` (when to use it and how) and, when needed, templates and scripts. Claude Code reads each `SKILL.md` description and loads the skill when your request fits.

```mermaid
flowchart LR
    U["Your request<br/>in Claude Code"] --> M{"Does it match a skill's<br/>description?"}
    M -->|"login, accounts, 2FA"| L["creador-de-logins<br/>templates/ → your Worker"]
    M -->|"thumbnails, OG image"| T["creador-de-miniaturas<br/>templates/ and scripts/"]
    M -->|"Kimá to-dos"| P["polaris<br/>Kimá MCP"]
    M -->|"upload to TestFlight"| F["testflight<br/>scripts/revision-testflight.mjs"]
    M -->|"none"| N["Claude works without a skill"]
```

### The `testflight` flow

```mermaid
sequenceDiagram
    actor U as Jefté
    participant C as Claude Code
    participant X as Project script (Xcode)
    participant A as App Store Connect (API)

    U->>C: "Upload the build to TestFlight" (with approval)
    C->>X: Archives and uploads the build
    C->>A: revision-testflight.mjs --bundle … --build …
    A-->>C: The build leaves PROCESSING
    C->>A: Sets the notes and assigns the group (AMIGOS)
    C->>A: Sends it to TestFlight beta review
    A-->>C: Build status
```

## 🗂️ Structure

```
creador-de-logins/       SKILL.md + templates/ (auth.ts, passkeys.ts, correo.ts, login.html, SQL…)
creador-de-miniaturas/   SKILL.md + templates/ (miniatura.ts, loop.swift, og-rangos.js) + scripts/ (render.mjs, loop.mjs)
polaris/                 SKILL.md
testflight/              SKILL.md + scripts/revision-testflight.mjs
```

## 🚀 Install on another machine

```bash
git clone https://github.com/jeftezmont/claude-skills.git ~/.claude/skills
```

If `~/.claude/skills` already exists, clone elsewhere and copy the skill folders over.

For `testflight`, the App Store Connect credentials (`ASC_KEY_ID`, `ASC_ISSUER_ID` and the `.p8` key) live outside the repository, in `~/.appstoreconnect/`; they are never written to a repo.

## 📄 License and author

No published license: all rights reserved. Made by [Jefté Montenegro](https://github.com/jeftezmont).
