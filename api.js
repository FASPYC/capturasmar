// ===================== CONEXIÓN CON MARCOSTABOT (sustituye a google.script.run) =====================
// Las páginas usan exactamente el mismo código que en Telegram; aquí solo cambia el camino hasta el servidor.
var API_URL = 'https://script.google.com/macros/s/AKfycbzrHhosW0f0POujDtQlLH-bnAGzz80iXQyuxYo4-QTf5txYbL8RQDhPCuHziBEW4j8mZg/exec';

// Respuestas que se guardan en el móvil para poder abrir la app sin cobertura
var API_GUARDAR = { iniciarFormulario: 1, pesoIniciar: 1, obtenerEspecies: 1, puestosFormulario: 1, nombresFormulario: 1, sorteoFormulario: 1, mangaFormulario: 1 };

var API_ESTADO = { online: navigator.onLine, ultimoOk: 0 };
function apiAvisarEstado(online) {
  API_ESTADO.online = online;
  if (online) API_ESTADO.ultimoOk = Date.now();
  try { window.dispatchEvent(new CustomEvent('apiestado', { detail: online })); } catch (e) {}
}

function apiLS(k, v) {
  try {
    if (arguments.length > 1) { localStorage.setItem(k, JSON.stringify(v)); return v; }
    var x = localStorage.getItem(k); return x ? JSON.parse(x) : null;
  } catch (e) { return null; }
}

// Petición simple al servidor. Devuelve una promesa con el resultado o el error del servidor
function apiPost(cuerpo, ms) {
  cuerpo.app = 'MARAPP';
  var ctl = window.AbortController ? new AbortController() : null;
  var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 30000) : null;
  return fetch(API_URL, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(cuerpo), signal: ctl ? ctl.signal : undefined
  }).then(function (r) { return r.json(); })
    .then(function (j) {
      if (t) clearTimeout(t);
      apiAvisarEstado(true);
      if (!j.ok) { var e = new Error(j.e || 'Error'); e.servidor = true; throw e; }
      return j.r;
    }, function (e) {
      if (t) clearTimeout(t);
      apiAvisarEstado(false);
      var er = new Error('network error: sin conexión');
      er.red = true;
      throw er;
    });
}

// Llamada a una función del servidor (misma forma que google.script.run)
function apiLlamar(fn, args, ok, ko) {
  var k = window.APP_K || '';
  var extra = {};
  // Hora del móvil de cada captura: la del primer intento de envío (se guarda para los reintentos)
  var c = fn === 'registrarGrupos' ? args[6] : (fn === 'registrarPuntos' ? args[3] : (fn === 'pesoGuardar' ? args[5] : null));
  if (c) {
    var hk = 'mart_' + c, h = apiLS(hk);
    if (!h) h = apiLS(hk, Date.now());
    extra.t = h;
    // La manga es la que ha elegido el juez en la app
    if (fn === 'registrarGrupos') args[7] = window.APP_MANGA || args[7];
    if (fn === 'registrarPuntos') args[4] = window.APP_MANGA || args[4];
    if (fn === 'pesoGuardar') args[6] = window.APP_MANGA || args[6];
  }
  extra.pu = window.APP_PUESTO || '';
  var clave = 'marc_' + fn + '_' + JSON.stringify(args.slice(1));
  apiPost({ a: 'call', k: k, fn: fn, args: args, t: extra.t, pu: extra.pu })
    .then(function (r) {
      if (API_GUARDAR[fn]) apiLS(clave, r);
      // Mismo tipo de registro que Telegram: grupos en app.html, peso en peso.html
      if (fn === 'iniciarFormulario' && r && r.modo === 'PUNTOS') { location.replace('peso.html'); return; }
      if (ok) ok(r);
    }, function (e) {
      if (e.red && API_GUARDAR[fn]) {
        var g = apiLS(clave);
        if (g !== null) {
          // Sin cobertura: la lista de capturas más reciente que se vio en el móvil
          if (fn === 'iniciarFormulario') {
            var ul = apiLS('marlistas_' + k);
            if (ul) { g.listas = ul.listas || g.listas; g.ultimas = ul.ultimas || g.ultimas; }
          }
          if (fn === 'iniciarFormulario' && g.modo === 'PUNTOS') { location.replace('peso.html'); return; }
          if (fn === 'pesoIniciar') { var rs = apiLS('marpesoD_' + k); if (rs) g.resumen = rs; }
          if (ok) ok(g); return;
        }
      }
      if (fn === 'pesoIniciar' && /cambiado el tipo de registro/i.test(e.message || '')) { location.replace('app.html'); return; }
      if (ko) ko(e);
    });
}

function apiRunner(ok, ko) {
  var p = {};
  return new Proxy(p, {
    get: function (_, nombre) {
      if (nombre === 'withSuccessHandler') return function (f) { return apiRunner(f, ko); };
      if (nombre === 'withFailureHandler') return function (f) { return apiRunner(ok, f); };
      if (nombre === 'withUserObject') return function () { return apiRunner(ok, ko); };
      return function () { apiLlamar(String(nombre), Array.prototype.slice.call(arguments), ok, ko); };
    }
  });
}
var google = { script: {} };
Object.defineProperty(google.script, 'run', { get: function () { return apiRunner(null, null); } });

window.addEventListener('online', function () { apiAvisarEstado(true); });
window.addEventListener('offline', function () { apiAvisarEstado(false); });

// Para que la app abra sin cobertura
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
