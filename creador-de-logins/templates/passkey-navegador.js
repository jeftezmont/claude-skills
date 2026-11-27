// passkey-navegador.js — lado del navegador para passkeys (creador-de-logins). Sin librerías.
// Expone window.passkey = { soportado, entrar(), registrar(etiqueta) }.
// entrar() devuelve la respuesta JSON del servidor ({ok, redirect} o {error}).
(function () {
  function aBuf(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function aB64(buf) { var u = new Uint8Array(buf), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function post(url, body) {
    return fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Respuesta inválida del servidor." }; }); });
  }
  function serializar(c) {
    var r = c.response, out = { id: c.id, rawId: aB64(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {}, authenticatorAttachment: c.authenticatorAttachment || undefined, response: { clientDataJSON: aB64(r.clientDataJSON) } };
    if (r.attestationObject) { out.response.attestationObject = aB64(r.attestationObject); out.response.transports = r.getTransports ? r.getTransports() : []; }
    if (r.authenticatorData) { out.response.authenticatorData = aB64(r.authenticatorData); out.response.signature = aB64(r.signature); out.response.userHandle = r.userHandle ? aB64(r.userHandle) : undefined; }
    return out;
  }
  function cancelado(e) { return e && (e.name === "NotAllowedError" || e.name === "AbortError"); }

  window.passkey = {
    soportado: !!(window.PublicKeyCredential && navigator.credentials),
    entrar: function (base) {
      base = base || "/api/auth/passkey";
      return post(base + "/opciones-entrada").then(function (d) {
        if (!d.ok) return d;
        var o = d.options;
        var pk = { challenge: aBuf(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: (o.allowCredentials || []).map(function (c) { return { type: "public-key", id: aBuf(c.id), transports: c.transports }; }) };
        return navigator.credentials.get({ publicKey: pk }).then(function (c) { return post(base + "/entrar", { credential: serializar(c) }); },
          function (e) { return { ok: false, cancelado: cancelado(e), error: cancelado(e) ? "" : "Este dispositivo no pudo usar la passkey." }; });
      });
    },
    registrar: function (etiqueta, base) {
      base = base || "/api/auth/passkey";
      return post(base + "/opciones-registro").then(function (d) {
        if (!d.ok) return d;
        var o = d.options;
        var pk = { challenge: aBuf(o.challenge), rp: o.rp, user: { id: aBuf(o.user.id), name: o.user.name, displayName: o.user.displayName }, pubKeyCredParams: o.pubKeyCredParams, timeout: o.timeout, attestation: o.attestation, authenticatorSelection: o.authenticatorSelection, excludeCredentials: (o.excludeCredentials || []).map(function (c) { return { type: "public-key", id: aBuf(c.id), transports: c.transports }; }), extensions: o.extensions };
        return navigator.credentials.create({ publicKey: pk }).then(function (c) { return post(base + "/registrar", { credential: serializar(c), label: etiqueta || "" }); },
          function (e) { return { ok: false, cancelado: cancelado(e), error: e && e.name === "InvalidStateError" ? "Este dispositivo ya tiene una passkey para tu cuenta." : (cancelado(e) ? "" : "No se pudo crear la passkey.") }; });
      });
    },
  };
})();
