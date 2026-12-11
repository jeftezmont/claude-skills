# Skills de Claude · isnom

Skills para Claude Code sacadas de proyectos propios. Viven en `~/.claude/skills/`.

| Skill | Basada en | Qué hace |
|---|---|---|
| [`creador-de-logins`](creador-de-logins/SKILL.md) | isnomCMS | Login para Cloudflare Workers + D1: correo y contraseña, «Recordarme 30 días», límite de intentos, Turnstile, passkeys, verificación en dos pasos con códigos de recuperación, «olvidé mi contraseña» con Resend e invitaciones. Página de entrar en español. |
| [`creador-de-miniaturas`](creador-de-miniaturas/SKILL.md) | cvltmag, angelesq-2027, sesiones | Miniaturas para compartir con el diseño de cada sitio: SVG dinámico en un Worker, PNG/JPG con Chrome, loops animados (`og:video`) con fotos o con una página HTML cuadro por cuadro, Worker con rangos para que Mensajes los reproduzca y comprobación en vivo. También reduce fotos a WebP en el navegador. |
| [`polaris`](polaris/SKILL.md) | Polaris | Trabaja en Polaris por su MCP: pendientes, preguntas al cliente, archivos y entregas, con las reglas de visto bueno humano. |
| [`testflight`](testflight/SKILL.md) | Apps de Apple | Sube builds, pone las notas, los asigna a un grupo (AMIGOS) y los manda a la revisión beta de TestFlight con la API de App Store Connect. |

Primer uso real: [Polaris](https://github.com/jeftezmont/polaris).

## Instalar en otra máquina

```bash
git clone https://github.com/jeftezmont/claude-skills.git ~/.claude/skills
```

Si `~/.claude/skills` ya existe, clona en otra carpeta y copia las dos carpetas de skills.
