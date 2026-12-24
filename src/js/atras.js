// ══════════════════════════════════════════════════════════════════════
// BOTÓN ATRÁS DEL CELULAR
// Sin esto, atrás sacaba de la app. Ahora, en orden:
//   1. si hay una ventana (.modal) abierta, la cierra;
//      (en Registro, con la ficha de una escuela abierta, vuelve a la lista)
//   2. si no, vuelve a la pantalla anterior;
//   3. si no hay anterior y no está en Inicio, va a Inicio;
//   4. en Inicio, sale de la app (pide un segundo toque).
// Se deja siempre una entrada «trampa» en el historial para atrapar el atrás.
// ══════════════════════════════════════════════════════════════════════
const _atras = { armado: false, volviendo: false, pila: [] };
const _VISTAS_IRA = ['trazo', 'tendido', 'bulto'];

function _atrasVistaActiva() {
  const v = document.querySelector('.view.active');
  return v ? v.id.replace(/^view-/, '') : null;
}

function _atrasArmar() {
  if (_atras.armado) return;
  try { window.history.pushState({ atras: 1 }, ''); _atras.armado = true; } catch (e) { /* sin historial */ }
}

function _atrasRecordar(destino) {
  if (_atras.volviendo) return;
  const actual = _atrasVistaActiva();
  if (!actual || actual === destino) return;
  _atras.pila.push(actual);
  if (_atras.pila.length > 30) _atras.pila.shift();
}

// Envolver la navegación para recordar de dónde se vino.
const _atrasSwitchTabOrig = switchTab;
switchTab = function (tab, el) {
  _atrasRecordar(tab);
  return _atrasSwitchTabOrig(tab, el);
};
const _atrasIrAOrig = irA;
irA = function (seccion) {
  _atrasRecordar(seccion);
  return _atrasIrAOrig(seccion);
};

function _atrasIr(vista) {
  _atras.volviendo = true;
  try {
    if (_VISTAS_IRA.includes(vista)) { irA(vista); return; }
    const tab = [...document.querySelectorAll('.nav-tab')]
      .find(t => (t.getAttribute('onclick') || '').includes("'" + vista + "'"));
    switchTab(vista, tab || null);
  } finally {
    _atras.volviendo = false;
  }
}

function _atrasModalAbierto() {
  const abiertos = [...document.querySelectorAll('.modal')]
    .filter(m => getComputedStyle(m).display !== 'none');
  return abiertos.length ? abiertos[abiertos.length - 1] : null;
}

function _atrasCerrarModal(m) {
  if (m.id === 'ka-modal' && typeof kaCerrar === 'function') { kaCerrar(); return; }   // la ficha del bulto / de la etiqueta
  if (m.id && _modalState.has(m.id)) { closeModal(m.id); return; }
  // El ✕ de cada ventana está en su encabezado y llama a su propia función
  // de cierre (que a veces limpia el formulario): se le da clic.
  const btn = m.querySelector('.modal-header button');
  if (btn) btn.click();
  else m.style.display = 'none';
}

// Un cambio del «#» de la dirección también dispara popstate y NO es el botón
// atrás: pasa al entrar con un enlace que trae la sesión (invitación, cambio
// de contraseña, acceso temporal), porque Supabase borra el «#…» al leerlo.
// Sin esto, la app creía que era «atrás» en Inicio y se salía sola.
let _atrasHash = window.location.hash;
window.addEventListener('popstate', () => {
  _atras.armado = false;
  if (window.location.hash !== _atrasHash) { _atrasHash = window.location.hash; _atrasArmar(); return; }
  // Una pregunta de la app abierta («¿Seguro?», «¿Cuántas?»): atrás la cancela, igual que Escape.
  // Antes cambiaba la pantalla de atrás y la pregunta quedaba encima.
  if (document.querySelector('.dlg-app-overlay')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    _atrasArmar(); return;
  }
  const m = _atrasModalAbierto();
  if (m) { _atrasCerrarModal(m); _atrasArmar(); return; }
  const actual = _atrasVistaActiva();
  // En Inicio no se regresa por pantallas viejas: se sale de la app (con un segundo toque, para no salirse sin querer).
  if (actual === 'inicio') {
    _atras.pila = [];
    const ahora = Date.now();
    if (ahora - (_atras.avisoSalir || 0) < 2500) { window.history.back(); return; }
    _atras.avisoSalir = ahora;
    if (typeof showToast === 'function') showToast('Toque atrás otra vez para salir', 'info', 2500);
    _atrasArmar(); return;
  }
  // Pantalla interna: la ficha de una escuela en Registro vuelve a la lista
  if (actual === 'registro' && typeof registroCantAtras === 'function' && registroCantAtras()) { _atrasArmar(); return; }
  while (_atras.pila.length) {
    const v = _atras.pila.pop();
    if (v !== actual && document.getElementById('view-' + v)) { _atrasIr(v); _atrasArmar(); return; }
  }
  if (actual && actual !== 'inicio') { _atrasIr('inicio'); _atrasArmar(); return; }
  window.history.back(); // en Inicio y sin nada abierto: salir
});

// Chrome salta las entradas que se agregan sin que el usuario haya tocado la
// página, así que también se arma (si hace falta) con cada toque.
document.addEventListener('click', _atrasArmar, true);
_atrasArmar();
