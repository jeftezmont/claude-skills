// estrellas.js — los campos secretos (contraseñas, claves, llaves) se ven como ★ en lugar de puntitos, con su ojito.
// Basta con cargarlo: arma solo cada <input type="password"> de la página. El campo sigue siendo de contraseña,
// así que el navegador y los gestores de contraseñas lo tratan igual; solo cambia cómo se ve.
(function () {
  var st = document.createElement('style');
  st.textContent = '.estrellas{position:relative;display:block}' +
    '.estrellas>input{width:100%;padding-right:42px!important}' +
    '.estrellas>input.oculto{color:transparent!important;-webkit-text-fill-color:transparent;caret-color:var(--ink,#111)}' +
    '.estrellas>input.oculto::placeholder{color:var(--ink2,#888);-webkit-text-fill-color:var(--ink2,#888)}' +
    '.estrellas .capa{position:absolute;left:0;top:0;bottom:0;right:42px;pointer-events:none;display:flex;align-items:center;overflow:hidden;white-space:nowrap;letter-spacing:.06em;color:var(--ink,#111)}' +
    '.estrellas .ojo{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;background:transparent;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:var(--ink2,#666);padding:0}' +
    '.estrellas .ojo:hover{background:rgba(0,0,0,.06)}.estrellas .ojo svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}';
  document.head.appendChild(st);
  var OJO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  var TACHADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3"></path></svg>';
  var armados = [];
  function arma(inp) {
    if (inp.dataset.estrellas) return; inp.dataset.estrellas = '1';
    var w = document.createElement('span'); w.className = 'estrellas';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    var capa = document.createElement('span'); capa.className = 'capa'; capa.setAttribute('aria-hidden', 'true'); w.appendChild(capa);
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ojo'; w.appendChild(b);
    var cs = getComputedStyle(inp);
    capa.style.paddingLeft = (parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)) + 'px';
    capa.style.fontSize = cs.fontSize;
    var visto = '';
    function pinta() {
      var ver = inp.type === 'text', clave = (ver ? 'v' : 'o') + inp.value.length;
      if (clave === visto) return; visto = clave;
      inp.classList.toggle('oculto', !ver);
      capa.textContent = ver ? '' : new Array(inp.value.length + 1).join('★');
      b.innerHTML = ver ? TACHADO : OJO;
      b.setAttribute('aria-label', ver ? 'Ocultar' : 'Mostrar'); b.title = ver ? 'Ocultar' : 'Mostrar';
    }
    b.addEventListener('click', function () { inp.type = inp.type === 'password' ? 'text' : 'password'; pinta(); inp.focus(); });
    inp.addEventListener('input', pinta); inp.addEventListener('change', pinta);
    armados.push(pinta); pinta();
  }
  function todo() { document.querySelectorAll('input[type=password]').forEach(arma); }
  todo(); document.addEventListener('DOMContentLoaded', todo);
  // Autorrelleno y formularios que se vacían sin avisar.
  setInterval(function () { armados.forEach(function (f) { f(); }); }, 400);
  window.estrellas = { arma: arma, todo: todo };
})();
