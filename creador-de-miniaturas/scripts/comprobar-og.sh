#!/usr/bin/env bash
# Comprueba en vivo las miniaturas de una o varias páginas: lee og:image y og:video de cada una y revisa que la
# imagen responda 200 y el video 206 a `Range: bytes=0-1` (sin 206, Mensajes descarta el video).
# Uso: bash comprobar-og.sh https://sitio/ https://sitio/otra/ [--esperar <ruta-del-video>]
#   Con --esperar, reintenta hasta un minuto a que la página apunte a ese archivo (el deploy tarda en verse).
# Resuelve con el DNS de Cloudflare (DoH) por si el caché local aún no conoce el dominio.
set -euo pipefail
c=(-s --retry 2 --doh-url https://1.1.1.1/dns-query)
paginas=(); esperar=""
while [ $# -gt 0 ]; do
  case "$1" in --esperar) esperar="$2"; shift 2 ;; *) paginas+=("$1"); shift ;; esac
done
fallo=0
for url in "${paginas[@]}"; do
  html=""
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    # Guarda la página en una variable: con pipefail, `curl | grep -q` falla cuando grep cierra el tubo antes.
    html=$(curl "${c[@]}" "$url?v=$RANDOM" || true)
    if [ -z "$esperar" ] || [[ "$html" == *"$esperar"* ]]; then break; fi
    sleep 5
  done
  img=$(sed -n 's/.*property="og:image" content="\([^"]*\)".*/\1/p' <<<"$html" | head -1)
  vid=$(sed -n 's/.*property="og:video" content="\([^"]*\)".*/\1/p' <<<"$html" | head -1)
  [ -n "$img" ] || { echo "✗ $url: sin og:image"; fallo=1; continue; }
  ci=$(curl "${c[@]}" -o /dev/null -w '%{http_code}' "$img")
  linea="$url → imagen $ci"
  [ "$ci" = "200" ] || fallo=1
  if [ -n "$vid" ]; then
    cv=$(curl "${c[@]}" -o /dev/null -w '%{http_code}' -H 'Range: bytes=0-1' "$vid")
    linea="$linea · video $cv"
    [ "$cv" = "206" ] || { linea="$linea (debe ser 206)"; fallo=1; }
  fi
  echo "$linea"
done
[ $fallo = 0 ] && echo "✓ Todo responde como debe" || { echo "✗ Revisa lo de arriba"; exit 1; }
