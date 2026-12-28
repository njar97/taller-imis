// ══════════════════════════════════════════════════════════════════════
let produccionFiltro = 'todos';
let produccionData = [];
let cortesExpandidos = new Set();
// Cache de demanda por "nombre_prenda|talla_key": { pendientes, escuelas, pool, stock }
// Se computa al cargarProduccion para mostrar badges "X esperando" por bulto.
let demandaProdCache = {};

// Filtro «solo esta prenda y talla» (viene de Inicio → Cómo vamos → En costura)
let prodSoloTalla = null;          // { cod, talla }
let prodSoloTallaOrigen = null;    // filas de produccion_en_proceso de esa talla
// Filtro «solo este bulto» (se llegó escaneando su etiqueta): id del bulto
let prodSoloBulto = null;
// Bultos guardados (cortados que por ahora no se confeccionan): no salen en la
// lista; se ven en su apartado «Guardados». Conservan el paso en que iban.
let prodGuardados = new Set();     // ids de produccion_bulto
let prodVerGuardados = false;      // true = se está viendo el apartado
async function prodCargarGuardados() {
  try {
    const g = await supaFetch('produccion_bulto','GET',null,'?guardado=eq.true&select=id&limit=2000');
    prodGuardados = new Set((g || []).map(x => x.id));
  } catch (_) { prodGuardados = new Set(); }
}
async function prodGuardarBulto(bultoId, guardar) {
  try {
    await supaUpdate('produccion_bulto', bultoId, { guardado: !!guardar, guardado_en: guardar ? new Date().toISOString() : null });
    if (guardar) prodGuardados.add(bultoId); else prodGuardados.delete(bultoId);
    if (!prodGuardados.size) prodVerGuardados = false;
    renderProduccion();
    showToast(guardar ? 'Bulto guardado. Está en el apartado «Guardados».' : 'Bulto de vuelta en la lista.', 'success', 3500);
  } catch (e) { alert('Error: ' + e.message); }
}
function prodVerApartadoGuardados(ver) {
  prodVerGuardados = !!ver; cortesExpandidos = new Set();
  renderProduccion();
  window.scrollTo(0, 0);
}

// Etiqueta de bulto con QR: la dirección trae ?b=<primeras letras del id del
// bulto> y la app abre ESE bulto con sus operaciones a la vista.
window._prodHintBulto = (() => {
  try {
    const v = new URLSearchParams(window.location.search).get('b') || '';
    return /^[0-9a-f]{6,12}$/i.test(v) ? v.toLowerCase() : null;
  } catch (_) { return null; }
})();

// Al arrancar (o al terminar de entrar con la contraseña): si se llegó con el
// QR de un bulto, pasa a Producción → Bultos, que es donde se abre.
function prodEntrarPorEnlace() {
  if (!window._prodHintBulto && !window._prodHintCodigo) return;
  window._prodHintSub = 'dashboard';
  window._prodHintTalla = null;
  abrirPestana('produccion');
}

// Con la lista ya cargada: busca el bulto del QR, quita los filtros que lo
// esconderían, abre su talla, lo deja a la vista y despliega sus operaciones.
// Bultos cuyo código coincide con lo escrito a mano. «3BA» encuentra «3BA34»
// (el código impreso lleva la cantidad pegada) y «KCH» encuentra «KCH».
function prodBuscarPorCodigo(texto) {
  const t = String(texto || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!t) return [];
  const cod = x => String(x.codigo_bulto || '').split('-')[0].toUpperCase();
  const con = produccionData.filter(x => x.produccion_bulto_id);
  const exactos = con.filter(x => cod(x) === t);
  const lista = exactos.length ? exactos
    : con.filter(x => cod(x).startsWith(t) && /^\d*$/.test(cod(x).slice(t.length)));
  const vivos = lista.filter(x => x.estado_manual !== 'terminado');
  return vivos.length ? vivos : lista;
}
function prodAbrirBultoElegido(bultoId) {
  if (typeof cerrarEscanerQR === 'function') cerrarEscanerQR();
  prodSoloTalla = null;
  prodSoloBulto = bultoId;
  renderProduccion();
  window.scrollTo(0, 0);
}
async function prodAbrirBultoDeEnlace() {
  const escrito = window._prodHintCodigo;
  if (escrito) {
    window._prodHintCodigo = null;
    const hallados = prodBuscarPorCodigo(escrito);
    // v3.121: K escrita a mano que no es de ningún bulto → asignarle prenda, talla, cantidad y estado.
    if (!hallados.length && /^K[A-Z]{2}$/.test(escrito) && typeof kaAbrir === 'function') { kaAbrir(escrito); return; }
    if (!hallados.length) { showToast(`No hay ningún bulto con el código ${escrito}.`, 'error', 7000); return; }
    if (hallados.length === 1) { prodFichaBulto(hallados[0].produccion_bulto_id); return; }
    // Varios bultos con ese código (cortes distintos): se elige cuál.
    const modal = document.getElementById('qr-modal'), ops = document.getElementById('qr-opciones');
    if (modal && ops) {
      modal.style.display = 'flex';
      const msg = document.getElementById('qr-msg');
      if (msg) { msg.textContent = `Hay ${hallados.length} bultos con ${escrito}. ¿Cuál es?`; msg.style.color = '#fff'; }
      ops.innerHTML = hallados.slice(0, 8).map(x => {
        const nombre = (x.cod_prenda && CATALOGO[x.cod_prenda]?.nombre) || x.cod_prenda || '';
        const t26 = prodTalla2026(x.cod_prenda, x.talla_key_salida) || '';
        return `<button type="button" onclick="prodFichaBulto('${x.produccion_bulto_id}')" style="display:block;width:100%;margin-top:6px;padding:14px 12px;border:0;border-radius:12px;background:#fff;font-size:16px;text-align:left;cursor:pointer"><strong>${_prodEsc(String(x.codigo_bulto || '').split('-')[0])}</strong> · ${_prodEsc(nombre)} ${_prodEsc(t26)} · ${Number(x.cantidad_original) || 0} · corte ${_prodEsc(x.codigo_corte || '')}</button>`;
      }).join('');
    }
    return;
  }
  const pista = window._prodHintBulto;
  if (!pista) return;
  window._prodHintBulto = null;
  try { history.replaceState(null, '', window.location.pathname + window.location.hash); } catch (_) {}
  const b = produccionData.find(x =>
    String(x.produccion_bulto_id || '').toLowerCase().startsWith(pista) ||
    String(x.salida_id || '').toLowerCase().startsWith(pista));
  if (!b || !b.produccion_bulto_id) {
    // v3.118: etiqueta K impresa desde la app. Si ya la pusieron en un bulto, se abre ese.
    const k = typeof ekBuscarPorQR === 'function' ? await ekBuscarPorQR(pista) : null;
    const kb = k && k.produccion_bulto_id && produccionData.find(x => x.produccion_bulto_id === k.produccion_bulto_id);
    if (kb) { prodFichaBulto(kb.produccion_bulto_id); return; }
    // v3.121: K nueva (de la compu o de la app sin bulto) → se asigna ahí mismo.
    if (k && !k.anulada && !k.produccion_bulto_id && typeof kaAbrir === 'function') { kaAbrir(k.codigo); return; }
    if (k) {
      showToast(k.anulada ? `La etiqueta ${k.codigo} está anulada. No la use.`
        : `La etiqueta ${k.codigo} salió sin registro de corte. Póngale el código a su bulto con «⋯ → Cambiar código» o avise a Javier.`, 'warn', 10000);
      return;
    }
    showToast('No se encontró el bulto de esa etiqueta.', 'error', 7000);
    return;
  }
  // v3.133: la misma ficha para todo (escaneado, escrito o desde Producción).
  prodFichaBulto(b.produccion_bulto_id);
}
// v3.133 (Javier, 23-dic): UNA sola ficha del bulto, venga de donde venga.
function prodFichaBulto(bultoId) {
  if (typeof cerrarEscanerQR === 'function') cerrarEscanerQR();
  if (typeof kaAbrirBulto === 'function') return kaAbrirBulto(bultoId);
  return prodAbrirBultoElegido(bultoId);
}
function prodQuitarSoloBulto() {
  prodSoloBulto = null; cortesExpandidos = new Set();
  renderProduccion();
}
// Arriba cuando se ve un solo bulto (etiqueta o código): un renglón con
// «Todos» para volver, qué bulto es y «⋯» para sus opciones.
function _prodFranjaSoloBulto(b) {
  const nombre = (b.cod_prenda && CATALOGO[b.cod_prenda]?.nombre) || b.cod_prenda || '';
  const t26 = prodTalla2026(b.cod_prenda, b.talla_key_salida);
  // Bulto pasado a otra talla (rebaja): se avisa con qué talla se cortó.
  const tCorte = (b.talla_key_corte && b.talla_key_corte !== b.talla_key_salida) ? prodTalla2026(b.cod_prenda, b.talla_key_corte) : null;
  const codigo = String(b.codigo_bulto || '').split('-')[0];
  const cant = Number(b.cantidad_final || b.cantidad_original) || 0;
  const bt = 'flex:none;min-height:44px;padding:8px 12px;border:1px solid #9CA3AF;border-radius:10px;background:#fff;font-size:15px;font-weight:700;cursor:pointer';
  return `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;padding:8px;border-radius:12px;background:#DBEAFE">
      <button type="button" style="${bt}" onclick="prodQuitarSoloBulto()">← Todos</button>
      <div style="flex:1;min-width:0;line-height:1.2">
        <div style="font-size:20px;font-weight:700;overflow-wrap:anywhere">${_prodEsc(codigo)}</div>
        <div style="font-size:14px;color:#1F2937">${_prodEsc(nombre)}${t26 ? ' ' + _prodEsc(t26) : ''}${tCorte ? ` <span style="color:#B45309;font-weight:700">(se cortó como ${_prodEsc(tCorte)})</span>` : ''} · ${cant}</div>
      </div>
      <button type="button" style="${bt};font-size:20px" onclick="toggleMasBulto('${b.produccion_bulto_id}')" aria-label="Opciones del bulto">⋯</button>
    </div>`;
}
function prodQuitarSoloTalla() {
  // En la tabla la talla que se estaba viendo sigue abierta, para no perderse.
  if (prodSoloTalla) prodImTalla = prodSoloTalla.cod + '|' + prodSoloTalla.talla;
  prodSoloTalla = null; prodSoloTallaOrigen = null; cortesExpandidos = new Set();
  renderProduccion();
  const el = document.getElementById('prod-im-sel');
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
}
async function prodCargarOrigenTalla() {
  if (!prodSoloTalla) return;
  try {
    prodSoloTallaOrigen = await supaFetch('produccion_en_proceso', 'GET', null,
      `?cod_prenda=eq.${encodeURIComponent(prodSoloTalla.cod)}&talla_2026=eq.${encodeURIComponent(prodSoloTalla.talla)}&select=fecha,cantidad,estado,fuente&order=fecha`);
  } catch (_) { prodSoloTallaOrigen = []; }
}
function _prodEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// v3.124 (Javier, 22-dic): los bultos «como Imelda»: una tabla, un renglón por talla, y al
// tocarla sus bultos en renglones (Corte · Rollo · Piezas · Va en). Se recuerda por aparato.
let prodVista = 'imelda';
try { prodVista = localStorage.getItem('prod-vista') || 'imelda'; } catch (e) { /* sin almacenamiento */ }
let prodImTalla = null;             // 'COD|T14' abierta en la tabla
const prodImBultos = new Set();     // bultos con su tarjeta abierta debajo del renglón
function prodCambiarVista() {
  prodVista = prodVista === 'imelda' ? 'tarjetas' : 'imelda';
  try { localStorage.setItem('prod-vista', prodVista); } catch (e) { /* nada */ }
  renderProduccion();
}
function prodImAbrirTalla(k) { prodImTalla = prodImTalla === k ? null : k; renderProduccion(); }
function prodImAbrirBulto(id) { if (!prodImBultos.delete(id)) prodImBultos.add(id); renderProduccion(); }
function _prodNombre26(cod) {
  return (typeof dashPrendaNombre === 'function' ? dashPrendaNombre(cod) : null) || CATALOGO[cod]?.nombre || cod || '?';
}
// Prenda y talla del pedido 2026 de un bulto (la blusa cuenta como camisa).
function _prodClave26(b) {
  const cod = typeof codPedido2026 === 'function' ? codPedido2026(b.cod_prenda) : b.cod_prenda;
  return { cod, talla: prodTalla2026(b.cod_prenda, b.talla_key_salida) || String(b.talla_key_salida || '?') };
}
function _prodVaEn(b) {
  if (b.anulado) return 'Anulado';
  if (prodEstadoEfectivo(b) === 'terminado') return '✓ Bodega';
  const n = Number(b.etapas_hechas) || 0, tot = Number(b.total_etapas) || 0;
  if (!FASE2_ACTIVA || !tot) return prodEstadoEfectivo(b) === 'en_proceso' ? 'En costura' : 'Sin avance';
  const pasos = tot <= PROD_PASOS_MAX ? (prodPasosDe[b.cod_prenda] || []) : [];
  if (pasos.length === tot) return n >= tot ? 'Listo para bodega' : pasos[n].nombre;
  return n ? `${n} de ${tot}` : 'Sin avance';
}
function _prodImBultosTabla(lista) {
  const orden = b => (b.anulado ? 2 : prodEstadoEfectivo(b) === 'terminado' ? 1 : 0);
  const av = b => (Number(b.total_etapas) ? (Number(b.etapas_hechas) || 0) / b.total_etapas : 0);
  const filas = [...lista].sort((x, y) => orden(x) - orden(y) || av(y) - av(x)
    || String(x.codigo_corte).localeCompare(String(y.codigo_corte)) || (Number(x.numero_rollo) || 0) - (Number(y.numero_rollo) || 0));
  return `<table class="tp-tabla prod-im-b">
      <thead><tr><th scope="col">Corte</th><th scope="col">Rollo</th><th scope="col">Piezas</th><th scope="col">Va en</th></tr></thead>
      <tbody>${filas.map(b => {
    const id = b.produccion_bulto_id, ab = prodImBultos.has(id);
    return `<tr class="${orden(b) ? 'listo' : ''}${ab ? ' sel' : ''}">
        <td><button type="button" aria-expanded="${ab}" onclick="prodImAbrirBulto('${id}')"><b>${_prodEsc(b.letra_corte || b.codigo_corte || '?')}</b><small>${_prodEsc(b.codigo_bulto || '')}</small></button></td>
        <td class="tp-im-n">${_prodEsc(b.numero_rollo ?? '')}</td>
        <td class="tp-im-n">${b.anulado ? '' : Number(prodEstadoEfectivo(b) === 'terminado' && b.cantidad_final || b.cantidad_original) || 0}</td>
        <td class="prod-im-va">${_prodEsc(_prodVaEn(b))}${prodGuardados.has(id) ? '<small>guardado</small>' : ''}</td></tr>
        ${ab ? `<tr><td colspan="4" class="prod-im-det">${renderProdBulto(b)}</td></tr>` : ''}`;
  }).join('')}</tbody></table>`;
}
function _prodImTabla(lista) {
  const g = new Map();
  for (const b of lista) {
    const { cod, talla } = _prodClave26(b);
    if (!g.has(cod)) g.set(cod, new Map());
    if (!g.get(cod).has(talla)) g.get(cod).set(talla, []);
    g.get(cod).get(talla).push(b);
  }
  const orden = ['C', 'CC', 'P', 'PB', 'S', 'F', 'FB', 'FCE'], pos = c => { const i = orden.indexOf(c); return i < 0 ? 99 : i; };
  const v = n => (n > 0 ? n.toLocaleString('en-US') : '');
  const num = t => parseInt(String(t).replace(/^\D+/, ''), 10) || 0;
  return `<div class="card prod-im-caja"><table class="tp-tabla tp-im">
      <thead><tr><th scope="col">Prenda</th><th scope="col">T</th><th scope="col">Bultos</th><th scope="col">Piezas</th><th scope="col">Listas</th><th scope="col">Falta</th></tr></thead>
      <tbody>${[...g.entries()].sort((x, y) => pos(x[0]) - pos(y[0])).map(([cod, ts]) => {
    const tallas = [...ts.entries()].sort((x, y) => num(x[0]) - num(y[0]) || String(x[0]).localeCompare(String(y[0])));
    const abierta = tallas.some(([t]) => prodImTalla === cod + '|' + t);
    return tallas.map(([t, bs], i) => {
      const k = cod + '|' + t, ab = prodImTalla === k, cu = bs.filter(b => !b.anulado);
      const li = cu.filter(b => prodEstadoEfectivo(b) === 'terminado').reduce((s2, b) => s2 + (Number(b.cantidad_final || b.cantidad_original) || 0), 0);
      const fa = cu.filter(b => prodEstadoEfectivo(b) !== 'terminado').reduce((s2, b) => s2 + (Number(b.cantidad_original) || 0), 0);
      return `<tr class="${i ? '' : 'tp-im-ini'}${ab ? ' sel' : ''}"${ab ? ' id="prod-im-sel"' : ''}>${i ? '' : `<th scope="rowgroup"${abierta ? ' class="abierta"' : ''} rowspan="${tallas.length + (abierta ? 1 : 0)}">${_prodEsc(_prodNombre26(cod))}</th>`}
        <td class="tp-c${ab ? ' sel' : ''}"><button type="button" aria-expanded="${ab}" onclick="prodImAbrirTalla('${_prodEsc(k)}')"><b>${_prodEsc(String(t).replace(/^T(?=\d)/, ''))}</b></button></td>
        <td class="tp-im-n">${cu.length}</td><td class="tp-im-n">${v(li + fa)}</td><td class="tp-im-n tp-im-e">${v(li)}</td>
        <td class="tp-im-n tp-im-f${fa ? '' : ' ok'}">${fa ? v(fa) : '✓'}</td></tr>
        ${ab ? `<tr><td colspan="5" class="prod-im-det">${_prodImBultosTabla(bs)}</td></tr>` : ''}`;
    }).join('');
  }).join('')}</tbody></table></div>`;
}
function _prodBotonVista() {
  return `<button type="button" class="btn btn-ghost btn-sm" onclick="prodCambiarVista()">${prodVista === 'imelda' ? 'Ver en tarjetas' : 'Ver como Imelda'}</button>`;
}
// De quién es lo que hay que sacar de esa talla, con los mismos números de «Cómo vamos».
function _prodSacarDe() {
  try {
    if (!dashboardCache.resumen || !(dashboardCache.resumen.etqCuenta || []).length) return [];
    return _focoGrupos().map(g => ({ de: g.nombre, n: g.prod.filter(x => x.cod === prodSoloTalla.cod && x.talla === prodSoloTalla.talla).reduce((t, x) => t + x.n, 0) })).filter(x => x.n > 0);
  } catch (e) { return []; }
}
// La talla que se tocó en Inicio, en grande y arriba de todo: cuánto hay que sacar y de
// quién, cuántos bultos tiene y de dónde sale el número.
function _prodFranjaSoloTalla(lista) {
  if (!prodSoloTalla) return '';
  const ab = lista.filter(b => !b.anulado && prodEstadoEfectivo(b) !== 'terminado');
  const pz = ab.reduce((t, b) => t + (Number(b.cantidad_original) || 0), 0);
  const de = _prodSacarDe(), sacar = de.reduce((t, x) => t + x.n, 0), f = n => n.toLocaleString('en-US');
  const filas = prodSoloTallaOrigen || [];
  const origen = !filas.length ? '' : `
      <details${ab.length ? '' : ' open'}>
        <summary>De dónde sale el número</summary>
        <table>${filas.map(x => `
          <tr><td>${_prodEsc(x.fuente || 'sin nota')}${x.estado === 'GUARDADO' ? ' <strong>· guardado</strong>' : ''}</td><td>${Number(x.cantidad) || 0}</td></tr>`).join('')}
        </table>
      </details>`;
  const sinFase2 = FASE2_ACTIVA ? '' : `
      <div class="solo-asistencia" style="margin-top:6px;font-size:12px">Para ver en qué operación va cada bulto, encender «Fase 2» en Ajustes.</div>`;
  return `
    <div class="card prod-elegida">
      <div class="prod-elegida-cab"><h2>${_prodEsc(_prodNombre26(prodSoloTalla.cod))} ${_prodEsc(prodSoloTalla.talla)}</h2>${sacar ? `<div><b>${f(sacar)}</b><small>por sacar</small></div>` : ''}</div>
      ${de.length ? `<div class="prod-elegida-de">${de.map(x => `<span>${_prodEsc(x.de)} <b>${f(x.n)}</b></span>`).join('')}</div>` : ''}
      <p>${ab.length ? `${ab.length} ${ab.length === 1 ? 'bulto abierto' : 'bultos abiertos'} · ${f(pz)} piezas` : 'Está en costura, pero sin bultos cargados en la app.'}</p>${origen}${sinFase2}
      <div class="prod-elegida-bot"><button class="btn btn-ghost btn-sm" onclick="prodQuitarSoloTalla()">Ver todas las tallas</button>${ab.length || lista.length ? _prodBotonVista() : ''}</div>
    </div>`;
}

async function initProduccion() {
  // El subnav (📦 Bultos · 📐 Plan · 👷 Operarias · 📝 Captura) queda
  // siempre a la vista: antes se quería esconder sin Fase 2, pero el
  // selector no encontraba la tarjeta y en la práctica siempre se veía.
  // Sin él no había cómo pasar de los bultos al Plan.
  const navSub = document.getElementById('prod-subnav');
  if (navSub) navSub.style.display = '';
  // Atajo desde Inicio («Bulto terminado», «¿Cómo van los bultos?»)
  const sub = window._prodHintSub || 'dashboard';
  window._prodHintSub = null;
  // Atajo desde «Cómo vamos»: solo los bultos de una prenda y talla
  prodSoloTalla = window._prodHintTalla || null;
  window._prodHintTalla = null;
  prodSoloTallaOrigen = null;
  prodSoloBulto = null;
  if (prodSoloTalla) {   // un filtro que quedó puesto de antes no puede esconder la talla elegida
    produccionFiltro = 'todos'; prodVerGuardados = false; prodImBultos.clear();
    ['prod-filtro-corte', 'prod-filtro-prenda'].forEach(i => { const e = document.getElementById(i); if (e) e.value = ''; });
    window.scrollTo(0, 0);
  }
  switchSubProd(sub);
}

// Talla 2026 de la clave de un bulto (P1181 → T12). En 2026 el pedido es
// por talla, SIN largo: el largo ya no se muestra.
let prodEquivIdx = null;
function prodTalla2026(cod, key) {
  if (!prodEquivIdx || !cod || typeof tallaBodega2026 !== 'function') return null;
  const t = tallaBodega2026(cod, key, prodEquivIdx);
  if (!t) return null;
  return /^(T|\dX$)/i.test(String(t)) ? String(t).toUpperCase() : 'T' + t;   // 1X, 2X, 3X van sin la T
}
// «⋯» → Corregir cantidad: el bulto trae más o menos prendas de las anotadas.
// Lo ya anotado con la cantidad vieja (bulto entero) pasa a la nueva.
async function prodCorregirCantidad(bultoId, actual) {
  const txt = await pedirTexto(`¿Cuántas prendas trae de verdad este bulto?\n\nAhora dice: ${actual}`, actual);
  if (txt === null) return;
  const n = parseInt(txt);
  if (!(n > 0) || n === Number(actual)) return;
  try {
    await supaUpdate('produccion_bulto', bultoId, { cantidad_ajustada: n, actualizado_en: new Date().toISOString() });
    // PATCH no devuelve cuerpo: el aviso de «JSON vacío» no es un error.
    try {
      await supaFetch('produccion_registro_operacion', 'PATCH', { cantidad_realizada: n }, `?produccion_bulto_id=eq.${bultoId}&tipo=eq.normal&cantidad_realizada=eq.${Number(actual)}`);
    } catch (e) { if (!/json/i.test(String(e && e.message))) throw e; }
    await prodRecargarEnSuLugar(bultoId, prodSoloBulto === bultoId);
    showToast(`Cantidad corregida: ${actual} → ${n}.`, 'success', 3500);
  } catch (e) { alert('Error: ' + e.message); }
}
// «⋯» → Cambiar código: el bulto quedó con otra etiqueta (letras y números).
async function prodCambiarCodigo(bultoId) {
  const b = produccionData.find(x => x.produccion_bulto_id === bultoId);
  const actual = b ? String(b.codigo_bulto || '').split('-')[0] : '';
  const txt = await pedirTexto(`Código nuevo del bulto (el que dice la etiqueta)\n\nAhora es: ${actual}`, '');
  if (txt === null) return;
  const cod = String(txt).toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8);
  if (!cod || cod === actual) return;
  if (produccionData.some(x => x.produccion_bulto_id !== bultoId && String(x.codigo_bulto || '').split('-')[0].toUpperCase() === cod)) {
    alert(`Ya hay otro bulto con el código ${cod}.`);
    return;
  }
  try {
    await supaUpdate('produccion_bulto', bultoId, { etiqueta: cod, actualizado_en: new Date().toISOString() });
    await prodRecargarEnSuLugar(bultoId, prodSoloBulto === bultoId);
    showToast(`Código cambiado: ${actual} → ${cod}.`, 'success', 3500);
  } catch (e) { alert('Error: ' + e.message); }
}
function toggleMasBulto(id) {
  const el = document.getElementById('mas-' + id);
  if (el) el.style.display = el.style.display === 'none' ? 'flex' : 'none';
}

// ¿El bulto de la etiqueta o del código escrito ya está en la lista cargada?
function _prodEnlaceEnLista() {
  if (!produccionData.length || !Object.keys(prodPasosDe).length) return false;
  if (window._prodHintCodigo) return prodBuscarPorCodigo(window._prodHintCodigo).length > 0;
  const pista = window._prodHintBulto;
  return !!pista && produccionData.some(x => String(x.produccion_bulto_id || '').toLowerCase().startsWith(pista));
}
async function cargarProduccion() {
  try {
    // Con la lista ya en el teléfono el bulto se abre de una vez, sin volver a traer todo.
    if (_prodEnlaceEnLista()) { await prodAbrirBultoDeEnlace(); return; }
    if (!prodEquivIdx) {
      try {
        const eq = await supaFetch('talla_equivalencia', 'GET', null, '?select=cod_prenda,talla_vieja,talla_2026,largo_2026_cm');
        prodEquivIdx = new Map((eq || []).map(e => [e.cod_prenda + '|' + e.talla_vieja, e]));
      } catch (_) { prodEquivIdx = new Map(); }
    }
    document.getElementById('prod-resumen-hoy').textContent = 'Cargando...';
    document.getElementById('prod-cortes-container').innerHTML = '';

    produccionData = await supaFetch('vw_produccion_estado','GET',null,
      '?select=salida_id,produccion_bulto_id,tendido_id,codigo_corte,letra_corte,fecha_corte,numero_rollo,letra_talla,talla_key_salida,talla_key_corte,anulado,observaciones,cod_prenda,cantidad_original,cantidad_final,sufijo_division,estado_manual,total_etapas,etapas_hechas,fecha_terminado,codigo_bulto&limit=2000');
    produccionData = filtrarCortesVigentes(produccionData, 'fecha_corte');

    // Los bultos nacen en la base al guardar el tendido (v3.53) y la base no
    // acepta dos para la misma salida. Esto queda solo de respaldo: si faltara
    // alguno se crea, y si otro teléfono lo creó primero se toma ese.
    const sinRegistro = produccionData.filter(b => !b.produccion_bulto_id);
    for (const b of sinRegistro) {
      try {
        const [nuevo] = await supaFetch('produccion_bulto','POST',{
          tendido_rollo_salida_id: b.salida_id,
          estado: 'pendiente',
        });
        b.produccion_bulto_id = nuevo.id;
        b.estado = 'pendiente';
      } catch(e) {
        try {
          const ya = await supaFetch('produccion_bulto','GET',null,
            `?select=id&tendido_rollo_salida_id=eq.${b.salida_id}&bulto_origen_id=is.null&limit=1`);
          if (ya && ya[0]) b.produccion_bulto_id = ya[0].id;
        } catch(_) {}
        if (!b.produccion_bulto_id) console.warn('No se pudo crear produccion_bulto:', e.message);
      }
    }

    // Cargar demanda + pool + stock para badges (en paralelo, no bloqueante).
    // La demanda sale de ALUMNOS: en temporadas por cantidades (2026) no aplica.
    if (typeof tiOcultar2026 === 'function' && tiOcultar2026()) demandaProdCache = {};
    else cargarDemandaProd().catch(e => console.warn('Demanda prod:', e.message));

    // Cargar progreso Fase 2 (solo si está activa)
    if (FASE2_ACTIVA) {
      await Promise.all([cargarProgreso(), cargarAsignacionesPorBulto(), prodCargarPasos(), prodCargarGuardados()]);
    } else {
      progresoCache = {};
      asignacionesPorBulto = {};
    }

    if (prodSoloTalla && !prodSoloTallaOrigen) await prodCargarOrigenTalla();
    renderProduccion();
    await prodAbrirBultoDeEnlace();
  } catch(e) {
    // Sin señal: no dejar la pantalla en blanco. Si ya había lista, se queda la de antes.
    window._prodHintBulto = null; window._prodHintCodigo = null;
    const res = document.getElementById('prod-resumen-hoy');
    if (res) res.textContent = 'No se pudo cargar.';
    const cont = document.getElementById('prod-cortes-container');
    if (produccionData && produccionData.length && Object.keys(prodPasosDe).length) {
      try { renderProduccion(); } catch (_) {}
      showToast('No se pudo poner al día (revise la señal). Se ve lo último que se cargó.', 'warn', 8000);
    } else if (cont) {
      cont.innerHTML = `<div class="card" style="text-align:center;padding:18px">
        <div style="font-size:17px;font-weight:700">No se pudo cargar Producción</div>
        <div style="font-size:14px;color:#6B7280;margin:6px 0 12px">Revise la señal. Lo que ya guardó está bien.<br><span style="font-size:12px">${_prodEsc(e.message)}</span></div>
        <button type="button" class="btn btn-primary" style="min-height:46px" onclick="cargarProduccion()">Volver a intentar</button></div>`;
    }
  }
}

// Cuenta alumnos pendientes (no empacados/entregados) por prenda+talla, y suma
// pool acaparado disponible + stock libre, para mostrar badges en cada bulto.
// Llamado desde cargarProduccion. Re-render después si llega tarde.
async function cargarDemandaProd() {
  try {
    const [alumnos, pool, stock, bultos] = await Promise.all([
      supaFetchAll('alumno', '?activo=eq.true&select=escuela_id,prenda_top,talla_top_key,estado_top,prenda_bottom,talla_bottom_key,estado_bottom&limit=10000'),
      supaFetchAll('escuela_acaparado', '?select=nombre_prenda,talla_key,cantidad_acaparada,cantidad_consumida'),
      supaFetchAll('vw_bodega_stock', '?select=nombre_prenda,cod_prenda,talla_key,stock_actual'),
      supaFetchAll('vw_produccion_estado',
        '?estado_manual=neq.terminado&select=cod_prenda,talla_key_salida,cantidad_original,total_etapas,etapas_hechas'),
    ]);
    const c = {};
    const bump = (prenda, talla, esc) => {
      if (!prenda || !talla) return;
      const k = prenda + '|' + talla;
      if (!c[k]) c[k] = { pendientes: 0, escuelas: new Set(), pool: 0, stock: 0, corte: 0, prod: 0 };
      c[k].pendientes++;
      if (esc) c[k].escuelas.add(esc);
    };
    for (const a of alumnos) {
      if (a.prenda_top && a.talla_top_key
          && a.estado_top !== 'empacado' && a.estado_top !== 'entregado') {
        bump(a.prenda_top, a.talla_top_key, a.escuela_id);
      }
      if (a.prenda_bottom && a.talla_bottom_key
          && a.estado_bottom !== 'empacado' && a.estado_bottom !== 'entregado') {
        bump(a.prenda_bottom, a.talla_bottom_key, a.escuela_id);
      }
    }
    for (const p of pool) {
      const k = p.nombre_prenda + '|' + p.talla_key;
      if (!c[k]) c[k] = { pendientes: 0, escuelas: new Set(), pool: 0, stock: 0, corte: 0, prod: 0 };
      c[k].pool += Math.max(0, (Number(p.cantidad_acaparada)||0) - (Number(p.cantidad_consumida)||0));
    }
    for (const s of stock) {
      const k = (s.nombre_prenda || s.cod_prenda) + '|' + s.talla_key;
      if (!c[k]) c[k] = { pendientes: 0, escuelas: new Set(), pool: 0, stock: 0, corte: 0, prod: 0 };
      c[k].stock = Number(s.stock_actual) || 0;
    }
    // Split bultos no terminados: corte (sin etapas iniciadas) vs producción (en proceso)
    for (const b of bultos) {
      if (!b.cod_prenda || !b.talla_key_salida) continue;
      const nombre = (typeof prendaCanon === 'function') ? prendaCanon(b.cod_prenda) : b.cod_prenda;
      const k = nombre + '|' + b.talla_key_salida;
      if (!c[k]) c[k] = { pendientes: 0, escuelas: new Set(), pool: 0, stock: 0, corte: 0, prod: 0 };
      const enProceso = (Number(b.total_etapas)||0) > 0 && (Number(b.etapas_hechas)||0) > 0;
      const cant = Number(b.cantidad_original) || 0;
      if (enProceso) c[k].prod += cant;
      else c[k].corte += cant;
    }
    // Congelar escuelas a su .size
    for (const k of Object.keys(c)) c[k].escuelas = c[k].escuelas.size;
    demandaProdCache = c;
    if (typeof renderProduccion === 'function') renderProduccion();
  } catch(e) { console.warn('cargarDemandaProd:', e.message); }
}

// Helper: devuelve el badge HTML para un grupo (cod_prenda, talla_key).
// Usa prendaCanon (cod → nombre canónico de la base) para matchear con alumnos.
function _badgeDemandaProd(cod_prenda, talla_key) {
  if (!cod_prenda || !talla_key || !demandaProdCache) return '';
  if (typeof tiOcultar2026 === 'function' && tiOcultar2026()) return '';   // cuenta alumnos (2025)
  const nombre = (typeof prendaCanon === 'function') ? prendaCanon(cod_prenda) : cod_prenda;
  const d = demandaProdCache[nombre + '|' + talla_key];
  if (!d || d.pendientes === 0) return '';
  // Suministro: corte + producción + stock + pool. La diferencia con
  // pendientes es el surplus (positivo = cubierto, negativo = faltante).
  const suministro = (d.corte||0) + (d.prod||0) + (d.stock||0) + (d.pool||0);
  const surplus = suministro - d.pendientes;
  const colorEst = surplus < 0 ? '#c44' : '#6a8';
  const lblEst = surplus < 0 ? `faltan ${-surplus}` : `cubierto +${surplus}`;
  return `
    <div class="prod-demanda-badge" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;font-size:11px"
         onclick="event.stopPropagation();abrirEmpacarPrendaTalla('${nombre.replace(/'/g,"\\'")}','${talla_key.replace(/'/g,"\\'")}')"
         title="Clic para empacar esta prenda+talla">
      <span style="background:#FFF4E6;border:1px solid #F2C97D;padding:2px 6px;border-radius:4px">
        🏫 ${d.escuelas} escuela${d.escuelas===1?'':'s'} · ${d.pendientes} pend
      </span>
      ${d.corte > 0 ? `<span style="background:#FFEEDD;border:1px solid #E0B080;padding:2px 6px;border-radius:4px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-tijera"/></svg> corte ${d.corte}</span>` : ''}
      ${d.prod > 0 ? `<span style="background:#E6F4E0;border:1px solid #8CC56F;padding:2px 6px;border-radius:4px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-hilo"/></svg> prod ${d.prod}</span>` : ''}
      ${d.pool > 0 ? `<span style="background:#FFF9E6;border:1px solid #FFD24D;padding:2px 6px;border-radius:4px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> pool ${d.pool}</span>` : ''}
      ${d.stock > 0 ? `<span style="background:#E8F0FA;border:1px solid #99c;padding:2px 6px;border-radius:4px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> stock ${d.stock}</span>` : ''}
      <span style="background:transparent;color:${colorEst};font-weight:700">${lblEst}</span>
    </div>
  `;
}

// Click en el badge → abre la SESIÓN DE EMPAQUE unificada (Fase 2). La
// sesión muestra disponibilidad por pieza; el filtro por prenda puntual
// ya no hace falta (el usuario ve qué escuelas tienen empacables).
function abrirEmpacarPrendaTalla(prenda, talla) {
  if (typeof switchTab === 'function') switchTab('empaque');
}

// Estado de un bulto. «Terminado» es SOLO el que ya entró a bodega (botón
// «Terminar» o la última operación, que lo pide). Tener todas las operaciones
// marcadas no lo termina por sí solo: así nunca se ve terminado sin estar en
// bodega y «Revertir» siempre surte efecto. Con 0 operaciones se respeta lo
// que se le puso a mano (los «en proceso» de antes).
function prodEstadoEfectivo(b) {
  if (b.estado_manual === 'terminado') return 'terminado';
  if (FASE2_ACTIVA && b.total_etapas > 0 && b.etapas_hechas > 0) return 'en_proceso';
  return b.estado_manual || b.estado || 'pendiente';
}
function renderProduccion() {
  const hoy = hoyLocal();
  // Función local: calcular estado efectivo
  const estadoEf = prodEstadoEfectivo;

  // Los bultos anulados (duplicados) se ven en gris pero no suman en ninguna cuenta.
  const cuentan = produccionData.filter(b => !b.anulado);
  const terminadosHoy = cuentan.filter(b => b.fecha_terminado === hoy && estadoEf(b) === 'terminado');
  const piezasHoy = terminadosHoy.reduce((s,b) => s + (b.cantidad_final || b.cantidad_original || 0), 0);
  const totalBultos = cuentan.length;
  const totalTerminados = cuentan.filter(b => estadoEf(b) === 'terminado').length;
  const totalPiezasOrig = cuentan.reduce((s,b) => s + (b.cantidad_original || 0), 0);
  const totalPiezasTerm = cuentan.filter(b => estadoEf(b) === 'terminado').reduce((s,b) => s + (b.cantidad_final || b.cantidad_original || 0), 0);
  const pctGeneral = totalPiezasOrig > 0 ? Math.round(100 * totalPiezasTerm / totalPiezasOrig) : 0;

  document.getElementById('prod-resumen-hoy').innerHTML = `
    <div><strong>Hoy:</strong> ${terminadosHoy.length} bulto(s) · ${piezasHoy} pieza(s)</div>
    <div style="margin-top:4px"><strong>General:</strong> ${totalPiezasTerm}/${totalPiezasOrig} piezas (${pctGeneral}%) · ${totalTerminados}/${totalBultos} bultos</div>
  `;

  // Actualizar opciones de filtros (corte + prenda)
  actualizarFiltrosProd();

  // Aplicar filtros
  const fCorte = document.getElementById('prod-filtro-corte')?.value || '';
  const fPrenda = document.getElementById('prod-filtro-prenda')?.value || '';

  let filtrados = produccionData;
  if (produccionFiltro === 'pendientes') {
    filtrados = filtrados.filter(b => estadoEf(b) !== 'terminado');
  } else if (produccionFiltro === 'terminados') {
    filtrados = filtrados.filter(b => estadoEf(b) === 'terminado');
  }
  if (fCorte) filtrados = filtrados.filter(b => (b.codigo_corte + '||' + (b.letra_corte||'')) === fCorte);
  if (fPrenda) filtrados = filtrados.filter(b => b.cod_prenda === fPrenda);
  if (prodSoloTalla) {
    const cod26 = c => (typeof codPedido2026 === 'function' ? codPedido2026(c) : c);
    filtrados = filtrados.filter(b => cod26(b.cod_prenda) === prodSoloTalla.cod
      && prodTalla2026(b.cod_prenda, b.talla_key_salida) === prodSoloTalla.talla);
    filtrados.forEach(b => cortesExpandidos.add(b.talla_key_salida));   // se ven abiertos de una vez
  }
  // Guardados: fuera de la lista normal; solos en su apartado.
  const nGuardados = filtrados.filter(b => prodGuardados.has(b.produccion_bulto_id)).length;
  if (prodVerGuardados && !nGuardados) prodVerGuardados = false;
  filtrados = filtrados.filter(b => prodGuardados.has(b.produccion_bulto_id) === prodVerGuardados);
  if (prodVerGuardados) filtrados.forEach(b => cortesExpandidos.add(b.talla_key_salida));
  let franjaTalla = _prodFranjaSoloTalla(filtrados), btnGuardados = '';
  // Etiqueta escaneada: solo ese bulto, pase lo que pase con los demás filtros.
  const elSolo = prodSoloBulto ? produccionData.find(b => b.produccion_bulto_id === prodSoloBulto) : null;
  if (prodSoloBulto && !elSolo) prodSoloBulto = null;
  // Con un solo bulto no se ven las pestañas, el resumen ni los filtros.
  const _subnav = document.getElementById('prod-subnav');
  const _resumen = document.getElementById('prod-resumen-hoy');
  const _tarjeta = _resumen && _resumen.closest ? _resumen.closest('.card') : null;
  if (_subnav) _subnav.style.display = elSolo ? 'none' : '';
  if (_tarjeta) _tarjeta.style.display = elSolo || prodSoloTalla ? 'none' : '';   // la talla elegida va arriba de todo
  if (elSolo) {
    const c = document.getElementById('prod-cortes-container');
    c.innerHTML = _prodFranjaSoloBulto(elSolo) + renderProdBulto(elSolo);
    const et = document.getElementById(`etapas-${elSolo.produccion_bulto_id}`);
    if (et && et.style.display !== 'block') toggleEtapasBulto(elSolo.produccion_bulto_id);
    return;
  } else if (prodVerGuardados) {
    franjaTalla += `
    <div class="alert alert-warn" style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <strong>Guardados · ${filtrados.length} ${filtrados.length === 1 ? 'bulto' : 'bultos'} · ${filtrados.reduce((t, b) => t + (Number(b.cantidad_original) || 0), 0)} piezas</strong>
        <button class="btn btn-ghost btn-sm" onclick="prodVerApartadoGuardados(false)">Volver a la lista</button>
      </div>
      <div style="font-size:12px;margin-top:2px">Cortados que por ahora no se confeccionan.</div>
    </div>`;
  } else if (nGuardados) {
    btnGuardados = `<button class="btn btn-ghost btn-sm" onclick="prodVerApartadoGuardados(true)">Guardados (${nGuardados})</button>`;
  }

  // Estilizar botones de estado
  ['todos','pendientes','terminados'].forEach(f => {
    const btn = document.getElementById(`prod-filtro-${f}`);
    if (btn) btn.className = (f === produccionFiltro) ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm';
  });

  // Con la talla elegida el botón de vista va en su tarjeta; aquí solo «Guardados».
  const botones = btnGuardados + (prodSoloTalla ? '' : _prodBotonVista());
  if (botones) franjaTalla += `<div class="prod-vista-fila">${botones}</div>`;
  if (prodVista === 'imelda' && filtrados.length) {
    document.getElementById('prod-cortes-container').innerHTML = franjaTalla
      + (prodSoloTalla ? `<div class="card prod-im-caja">${_prodImBultosTabla(filtrados)}</div>`
        : _prodImTabla(filtrados))
      + linkCortesAnteriores('bultos');
    return;
  }

  // Agrupar por KEY (talla_key_salida = la KEY real del bulto, no la original del trazo)
  const porKey = {};
  filtrados.forEach(b => {
    const k = b.talla_key_salida;
    if (!porKey[k]) {
      const p = parsearKey(k) || { cod: null, talla: null, largo: null, detalle: null };
      porKey[k] = {
        key: k,
        cod_prenda: b.cod_prenda || p.cod,
        nombre_prenda: (b.cod_prenda && CATALOGO[b.cod_prenda]?.nombre) || (p.cod && CATALOGO[p.cod]?.nombre) || '?',
        talla: p.talla,
        largo: p.largo,
        detalle: p.detalle,
        bultos: [],
      };
    }
    porKey[k].bultos.push(b);
  });

  // Orden: prenda → talla asc → largo asc → detalle
  const ordenPrenda = { 'C':1, 'B':2, 'CC':3, 'F':4, 'FB':5, 'FCE':6, 'P':7, 'PB':8, 'S':9 };
  const keys = Object.keys(porKey).sort((a, b) => {
    const A = porKey[a], B = porKey[b];
    const oa = ordenPrenda[A.cod_prenda] || 99;
    const ob = ordenPrenda[B.cod_prenda] || 99;
    if (oa !== ob) return oa - ob;
    if ((A.talla||0) !== (B.talla||0)) return (A.talla||0) - (B.talla||0);
    if ((A.largo||0) !== (B.largo||0)) return (A.largo||0) - (B.largo||0);
    return (A.detalle||'').localeCompare(B.detalle||'');
  });

  const cont = document.getElementById('prod-cortes-container');
  if (keys.length === 0) {
    cont.innerHTML = franjaTalla + (prodSoloTalla ? '' : '<div class="alert alert-info">No hay bultos con ese filtro.</div>') + linkCortesAnteriores('bultos');
    return;
  }

  cont.innerHTML = franjaTalla + keys.map(k => {
    const grupo = porKey[k];
    const cuentanG = grupo.bultos.filter(b => !b.anulado);
    const total = cuentanG.length;
    const terminados = cuentanG.filter(b => estadoEf(b) === 'terminado').length;
    const piezasOrig = cuentanG.reduce((s,b) => s + (b.cantidad_original || 0), 0);
    const piezasTerm = cuentanG.filter(b => estadoEf(b) === 'terminado').reduce((s,b) => s + (b.cantidad_final || b.cantidad_original || 0), 0);
    const pct = piezasOrig > 0 ? Math.round(100 * piezasTerm / piezasOrig) : 0;
    const expandido = cortesExpandidos.has(k);

    // Línea descriptiva de la talla
    const desc = [];
    if (grupo.talla !== null && grupo.talla !== undefined) desc.push(`talla ${grupo.talla}`);
    if (grupo.largo !== null && grupo.largo !== undefined) desc.push(`largo ${grupo.largo}`);
    if (grupo.detalle) desc.push(grupo.detalle);
    // 2026: nombre de la prenda + talla nueva, sin largo; la clave queda chiquita.
    const t26 = prodTalla2026(grupo.cod_prenda, grupo.key);
    const tituloGrupo = t26 ? `${grupo.nombre_prenda} ${t26}` : grupo.key;
    const subGrupo = t26
      ? `clave ${grupo.key}${grupo.detalle ? ' · ' + grupo.detalle : ''}`
      : `${grupo.nombre_prenda}${desc.length ? ' · ' + desc.join(' · ') : ''}`;

    return `
      <div class="prod-corte-card ${expandido?'expandido':''}">
        <div class="prod-corte-header" onclick="toggleCorte('${k.replace(/'/g,"\\'")}')">
          <div style="flex:1">
            <div class="prod-corte-titulo${t26 ? ' prod-corte-titulo-palabras' : ''}">${tituloGrupo}</div>
            <div class="prod-corte-prenda">${subGrupo}</div>
            <div class="prod-corte-meta">
              <strong>${piezasTerm}/${piezasOrig} piezas (${pct}%)</strong> · ${terminados}/${total} bultos
            </div>
            <div class="prod-progress"><div class="prod-progress-bar" style="width:${pct}%"></div></div>
            ${_badgeDemandaProd(grupo.cod_prenda, grupo.key)}
          </div>
          <div style="font-size:20px;margin-left:8px">${expandido?'▼':'▶'}</div>
        </div>
        <div class="prod-bultos-list">
          ${grupo.bultos.map(b => renderProdBulto(b)).join('')}
        </div>
      </div>
    `;
  }).join('') + (elSolo ? '' : linkCortesAnteriores('bultos'));
  // Un solo bulto a la vista: sus operaciones abiertas de una vez (también si la lista se vuelve a pintar).
  if (elSolo) {
    const et = document.getElementById(`etapas-${elSolo.produccion_bulto_id}`);
    if (et && et.style.display !== 'block') toggleEtapasBulto(elSolo.produccion_bulto_id);
  }
}

function actualizarFiltrosProd() {
  // Cortes únicos
  const cortes = new Map();
  produccionData.forEach(b => {
    const k = b.codigo_corte + '||' + (b.letra_corte||'');
    const label = `Corte ${b.letra_corte||'?'} · ${b.codigo_corte}`;
    cortes.set(k, label);
  });
  const selCorte = document.getElementById('prod-filtro-corte');
  if (selCorte) {
    const prev = selCorte.value;
    let html = '<option value="">Todos los cortes</option>';
    [...cortes.entries()].sort((a,b) => a[1].localeCompare(b[1])).forEach(([k, l]) => {
      html += `<option value="${k}">${l}</option>`;
    });
    selCorte.innerHTML = html;
    if (prev && [...cortes.keys()].includes(prev)) selCorte.value = prev;
  }

  // Prendas únicas
  const prendas = new Set();
  produccionData.forEach(b => { if (b.cod_prenda) prendas.add(b.cod_prenda); });
  const selPrenda = document.getElementById('prod-filtro-prenda');
  if (selPrenda) {
    const prev = selPrenda.value;
    let html = '<option value="">Todas las prendas</option>';
    [...prendas].sort().forEach(p => {
      const nombre = CATALOGO[p]?.nombre || p;
      html += `<option value="${p}">${nombre}</option>`;
    });
    selPrenda.innerHTML = html;
    if (prev && prendas.has(prev)) selPrenda.value = prev;
  }
}

// Bultos con sus pasos desplegados en la lista (plegados al entrar; se abren al tocar).
const prodPasosAbiertos = new Set();
function prodTogglePasos(bultoId) {
  if (prodPasosAbiertos.has(bultoId)) prodPasosAbiertos.delete(bultoId); else prodPasosAbiertos.add(bultoId);
  const abierto = prodPasosAbiertos.has(bultoId);
  const caja = document.getElementById(`pasos-${bultoId}`);
  if (caja) caja.style.display = abierto ? 'block' : 'none';
  const fl = document.getElementById(`pasos-fl-${bultoId}`);
  if (fl) fl.textContent = abierto ? '▼' : '▶';
}
function renderProdBulto(b) {
  // Estado efectivo: si Fase 2 ON y hay etapas, se deriva
  const estadoEfectivo = prodEstadoEfectivo(b);

  const anulado = !!b.anulado;   // duplicado: se ve en gris, no suma y no se puede revertir
  const clase = anulado ? '' : estadoEfectivo === 'terminado' ? 'terminado' : (estadoEfectivo === 'en_proceso' ? 'proceso' : '');
  const cantActual = b.cantidad_original;
  const cantFinal = anulado ? `no cuenta (decía ${cantActual})`
    : b.cantidad_final && b.cantidad_final !== cantActual
    ? `${b.cantidad_final} de ${cantActual} piezas`
    : `${cantActual} piezas`;

  // Progreso
  let progresoHtml = '';
  let pasosFila = '', botonPaso = '';   // van a lo ancho, debajo del nombre del bulto
  // Prenda con pocos pasos: línea de pasos y un solo botón con el que sigue.
  const pasosB = (FASE2_ACTIVA && b.total_etapas > 0 && b.total_etapas <= PROD_PASOS_MAX) ? (prodPasosDe[b.cod_prenda] || []) : [];
  const porPasos = pasosB.length === b.total_etapas && pasosB.length > 0;
  const guardado = prodGuardados.has(b.produccion_bulto_id);
  if (guardado) {
    const iba = (b.total_etapas > 0 && pasosB.length === b.total_etapas)
      ? (pasosB[Math.min(b.etapas_hechas || 0, pasosB.length - 1)] || {}).nombre
      : (b.total_etapas > 0 ? `operación ${Math.min((b.etapas_hechas || 0) + 1, b.total_etapas)} de ${b.total_etapas}` : null);
    progresoHtml = `<div style="margin-top:4px;font-size:14px;font-weight:700;color:#6B7280">Guardado${iba ? ` <span style="font-weight:400;font-size:12px">· iba en: ${_prodEsc(iba)}</span>` : ''}</div>`;
  } else if (porPasos) {
    const nombres = pasosB.map(x => x.nombre).concat(['Bodega']);
    const enBodega = estadoEfectivo === 'terminado';
    const actual = enBodega ? nombres.length - 1 : Math.min(b.etapas_hechas || 0, nombres.length - 1);
    pasosFila = _prodLineaPasos(nombres, actual, !enBodega);
    const abiertoP = prodPasosAbiertos.has(b.produccion_bulto_id);
    progresoHtml = `<div style="margin-top:4px;font-size:14px;font-weight:700;color:${enBodega ? '#16A34A' : '#2563EB'}"><span id="pasos-fl-${b.produccion_bulto_id}" style="font-size:11px">${abiertoP ? '▼' : '▶'}</span> ${enBodega ? 'En bodega' : actual >= nombres.length - 1 ? 'Listo para bodega' : 'Está en: ' + _prodEsc(nombres[actual])} <span style="font-weight:400;color:#6B7280;font-size:12px">· paso ${Math.min(actual + 1, nombres.length)} de ${nombres.length}</span></div>`;
  } else if (FASE2_ACTIVA && b.total_etapas > 0) {
    const pct = Math.round(100 * b.etapas_hechas / b.total_etapas);
    progresoHtml = `
      <div style="margin-top:4px;font-size:11px;color:#555">
        Etapas: ${b.etapas_hechas}/${b.total_etapas}
        <div style="width:100%;height:4px;background:#E0E0E0;border-radius:2px;overflow:hidden;margin-top:2px">
          <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#4CAF50,#8BC34A)"></div>
        </div>
      </div>
    `;
  }

  if (anulado) {
    progresoHtml = '<div style="margin-top:4px;font-size:14px;font-weight:700;color:#6B7280">Anulado · no suma en ninguna cuenta</div>';
    pasosFila = ''; botonPaso = '';
  }

  // Badges de trazabilidad
  let badges = '';
  if (b.sufijo_division) {
    badges += `<span class="prod-badge prod-badge-div"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-tijera"/></svg> derivado ${b.sufijo_division}</span>`;
  }
  // Chip compacto de asignaciones (solo si Fase 2 activa y hay asignaciones)
  if (FASE2_ACTIVA && asignacionesPorBulto[b.produccion_bulto_id]?.length > 0) {
    const asigs = asignacionesPorBulto[b.produccion_bulto_id];
    const iniciales = asigs.map(a => (a.operaria_nombre || '?')[0].toUpperCase()).join('·');
    const tooltip = asigs.map(a => `${a.operaria_nombre}: ${a.operacion_nombre}`).join(' | ');
    badges += `<span class="prod-badge prod-badge-asig" title="${tooltip}"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lista"/></svg> ${iniciales}</span>`;
  }

  // Chip de asignaciones (si hay)
  let asigHtml = '';
  const asignaciones = asignacionesPorBulto[b.produccion_bulto_id] || [];
  if (asignaciones.length > 0) {
    const texto = asignaciones.map(a => `${a.operaria_nombre} (${a.operacion_nombre})`).join(' · ');
    asigHtml = `<div style="font-size:11px;color:#0D47A1;margin-top:4px;background:#E3F2FD;padding:3px 6px;border-radius:4px;border-left:3px solid #1976D2"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lista"/></svg> ${texto}</div>`;
  }

  // Acciones
  let acciones = '';
  // Con operaciones (Fase 2): el botón grande es «Avance N/25» y abre las operaciones;
  // «Terminar» pasa a «⋯» (Javier 18-nov: «solo hay un gran botón que dice terminar»).
  const conEtapas = FASE2_ACTIVA && b.total_etapas > 0;
  let terminarEnMas = '';
  let terminarTodo = false;   // va al final de «⋯», aparte y en rojo
  if (estadoEfectivo === 'terminado') {
    acciones = anulado ? '' : `<button class="prod-btn-accion prod-btn-revertir" onclick="revertirBulto('${b.produccion_bulto_id}')">↶ Revertir</button>`;
  } else if (conEtapas && b.etapas_hechas >= b.total_etapas) {
    // Todas las operaciones hechas y todavía sin entrar a bodega
    acciones = `<button class="prod-btn-accion prod-btn-terminar" onclick="terminarBulto('${b.produccion_bulto_id}', ${cantActual})">✓ Terminar · pasar a bodega</button>`;
    if (porPasos) {
      botonPaso = `<button class="prod-btn-accion prod-btn-terminar" style="display:block;width:100%;margin-top:10px;font-size:16px;padding:12px;border-radius:12px" onclick="terminarBulto('${b.produccion_bulto_id}', ${cantActual})">Pasar a bodega →</button>`;
      acciones = '';
    }
    terminarEnMas = `<button class="prod-btn-accion" onclick="toggleEtapasBulto('${b.produccion_bulto_id}')">▾ Operaciones ${b.etapas_hechas}/${b.total_etapas}</button>`;
  } else if (conEtapas && porPasos) {
    const n = b.etapas_hechas || 0;
    botonPaso = `<button class="prod-btn-accion" id="paso-lista-${b.produccion_bulto_id}" style="display:block;width:100%;margin-top:10px;background:#16A34A;color:#fff;border-color:#16A34A;font-size:16px;padding:12px;border-radius:12px;text-align:center;line-height:1.3" onclick="prodPasoListo('${b.produccion_bulto_id}')">Terminó ${_prodEsc(pasosB[n].nombre)}<br><span style="font-weight:400">pasar a ${_prodEsc(n + 1 < pasosB.length ? pasosB[n + 1].nombre : 'Bodega')} →</span></button>`;
    terminarEnMas = `<button class="prod-btn-accion" onclick="toggleEtapasBulto('${b.produccion_bulto_id}')">▾ Quién lo hizo · deshacer</button>`;
    terminarTodo = true;
  } else if (conEtapas) {
    acciones = `<button class="prod-btn-accion" style="background:#1565c0;color:#fff;border-color:#1565c0" onclick="prodFichaBulto('${b.produccion_bulto_id}')">▶ Avance ${b.etapas_hechas || 0}/${b.total_etapas}</button>`;
    terminarTodo = true;
  } else {
    // Con Fase 2 activa, el "terminar" es atajo con confirmación
    const onclickTerm = FASE2_ACTIVA
      ? `terminarBultoAtajo('${b.produccion_bulto_id}', ${cantActual})`
      : `terminarBulto('${b.produccion_bulto_id}', ${cantActual})`;
    acciones = `<button class="prod-btn-accion prod-btn-terminar" onclick="${onclickTerm}">✓ Terminar</button>`;
  }
  // Guardado: no se avanza ni se termina desde la lista; solo se puede sacar de guardado.
  if (guardado) {
    acciones = `<button class="prod-btn-accion" onclick="prodGuardarBulto('${b.produccion_bulto_id}', false)">Sacar de guardado</button>`;
    terminarEnMas = ''; pasosFila = ''; botonPaso = '';
  }
  // Lo de todos los días es «Terminar»; lo demás va detrás de «⋯».
  // Orden: lo de consulta, lo que corrige el bulto, lo que lo parte o lo junta,
  // guardarlo y, aparte y en rojo, mandarlo entero a bodega.
  let mas = terminarEnMas;
  const vivo = !guardado && estadoEfectivo !== 'terminado';
  if (vivo) {
    mas += `<button class="prod-btn-accion" onclick="prodCorregirCantidad('${b.produccion_bulto_id}', ${cantActual})">Corregir cantidad</button>`;
    mas += `<button class="prod-btn-accion" onclick="prodCambiarCodigo('${b.produccion_bulto_id}')">Cambiar código</button>`;
  }
  if (vivo && cantActual > 1) {
    mas += `<button class="prod-btn-accion prod-btn-dividir" onclick="abrirDividir('${b.produccion_bulto_id}', ${cantActual}, '${b.codigo_bulto}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-tijera"/></svg> Dividir</button>`;
  }
  if (vivo) {
    mas += `<button class="prod-btn-accion prod-btn-unir" onclick="abrirUnir('${b.produccion_bulto_id}', '${b.talla_key_salida}', '${b.codigo_bulto}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-enlace"/></svg> Unir</button>`;
    mas += `<button class="prod-btn-accion" onclick="prodGuardarBulto('${b.produccion_bulto_id}', true)">Guardar este bulto</button>`;
  }
  if (vivo && terminarTodo) {
    mas += `<button class="prod-btn-accion" style="flex-basis:100%;margin-top:8px;border-color:#DC2626;color:#B91C1C;background:#fff" onclick="terminarBultoAtajo('${b.produccion_bulto_id}', ${cantActual})">Terminar todo · pasar a bodega</button>`;
  }
  // Terminado con operaciones: «Etapas» sigue en «⋯» para ver quién hizo qué
  if (conEtapas && estadoEfectivo === 'terminado') {
    mas += `<button class="prod-btn-accion" onclick="toggleEtapasBulto('${b.produccion_bulto_id}')">▾ Operaciones</button>`;
  }
  if (mas) {
    acciones += `<button class="prod-btn-accion prod-btn-mas" onclick="toggleMasBulto('${b.produccion_bulto_id}')" aria-label="Más opciones" title="Dividir, unir, etapas">⋯</button>`;
  }

  const fechaInfo = estadoEfectivo === 'terminado' && b.fecha_terminado ? ` · ${b.fecha_terminado}` : '';
  const obsInfo = b.observaciones ? `<div style="font-size:13px;color:#856404;margin-top:4px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-alerta"/></svg> ${_prodEsc(b.observaciones)}</div>` : '';

  if (prodSoloBulto === b.produccion_bulto_id) {
    return `
    <div id="bulto-row-${b.produccion_bulto_id}">
      ${mas ? `<div class="prod-bulto-mas" id="mas-${b.produccion_bulto_id}" style="display:none;margin:0 0 8px;padding:8px;border:1px solid #D1D5DB;border-radius:12px;background:#fff">${mas}</div>` : ''}
      ${obsInfo}
      ${guardado || estadoEfectivo === 'terminado' ? `<div class="prod-bulto-acciones" style="margin-bottom:8px">${acciones}</div>` : ''}
      <div id="etapas-${b.produccion_bulto_id}" style="display:none"></div>
    </div>`;
  }
  return `
    <div class="prod-bulto-row ${clase}" id="bulto-row-${b.produccion_bulto_id}" style="flex-wrap:wrap${anulado ? ';background:#F3F4F6;color:#6B7280' : ''}">
      <div style="flex:1;min-width:0${porPasos && !guardado ? ';cursor:pointer' : ''}"${porPasos && !guardado ? ` onclick="prodTogglePasos('${b.produccion_bulto_id}')"` : ''}>
        <div>
          <span class="prod-bulto-nombre">Rollo ${b.numero_rollo ?? '?'}${b.sufijo_division ? ' (' + b.sufijo_division + ')' : ''} · ${cantFinal}</span>
        </div>
        <div class="prod-bulto-corte">Corte ${b.letra_corte||'?'} · ${b.codigo_corte}${fechaInfo} · <span class="prod-bulto-codigo">${b.codigo_bulto}</span></div>
        ${progresoHtml}
        ${asigHtml}
        ${badges?`<div class="prod-bulto-badges">${badges}</div>`:''}
        ${obsInfo}
        ${mas ? `<div class="prod-bulto-mas" id="mas-${b.produccion_bulto_id}" style="display:none">${mas}</div>` : ''}
      </div>
      <div class="prod-bulto-acciones">${acciones}</div>
      ${porPasos && !guardado ? `<div id="pasos-${b.produccion_bulto_id}" style="display:${prodPasosAbiertos.has(b.produccion_bulto_id) ? 'block' : 'none'};flex-basis:100%;width:100%;margin-top:8px">${pasosFila}${botonPaso}</div>` : ''}
      <div id="etapas-${b.produccion_bulto_id}" style="display:none;margin-top:8px;flex-basis:100%;width:100%"></div>
    </div>
  `;
}

function toggleCorte(k) {
  if (cortesExpandidos.has(k)) cortesExpandidos.delete(k);
  else cortesExpandidos.add(k);
  renderProduccion();
}

function cambiarFiltroProduccion(filtro) {
  produccionFiltro = filtro;
  renderProduccion();
}

async function terminarBulto(produccionBultoId, cantidadOriginal) {
  const cantStr = await pedirTexto(
    `¿Cuántas prendas salieron buenas?\n\nEl bulto trae ${cantidadOriginal}. Si hubo defectos, escriba las que sí salieron.`,
    cantidadOriginal
  );
  if (cantStr === null) return;
  const cantidadFinal = String(cantStr).trim() === '' ? Number(cantidadOriginal) : parseInt(cantStr, 10);
  if (!(cantidadFinal > 0)) { showToast('Escriba cuántas prendas salieron. No se anotó nada.', 'warn', 6000); return; }

  // La nota que ya tenga el bulto (rebaja, casi listo…) se conserva: esto solo agrega.
  let nota = null;
  if (cantidadFinal !== cantidadOriginal) {
    const quePaso = await pedirTexto(`Salieron ${cantidadFinal} y el bulto trae ${cantidadOriginal}.\n\n¿Qué pasó? Puede dejarlo vacío.`);
    if (quePaso === null) return;                      // «Cancelar» cancela todo: no entra nada a bodega
    nota = String(quePaso).trim() || null;
  }

  const b = produccionData.find(x => x.produccion_bulto_id === produccionBultoId);
  try {
    // Terminar y entrar a bodega es UN solo paso en la base: o quedan las dos
    // cosas o ninguna. Si el bulto ya entró, la base lo rechaza y se avisa.
    await supaFetch('rpc/terminar_bulto', 'POST', {
      p_id: produccionBultoId,
      p_cantidad: cantidadFinal,
      p_nombre_prenda: (b && (b.nombre_prenda || (typeof prendaCanon === 'function' ? prendaCanon(b.cod_prenda) : null))) || null,
      p_nota: nota,
    });
  } catch (e) {
    const ya = /ya est[áa] (en bodega|terminado)/i.test(e.message || '');
    alert(ya
      ? 'Ese bulto ya está en bodega. No se anotó otra vez.'
      : 'No se pudo terminar el bulto: no se guardó nada, ni en el bulto ni en bodega.\n\nRevise la señal y pruebe otra vez.\n\n(' + e.message + ')');
    if (ya) cargarProduccion().catch(() => {});
    return;
  }
  try {
    if (b) {
      b.estado = 'terminado';
      b.estado_manual = 'terminado';
      b.fecha_terminado = hoyLocal();
      b.cantidad_final = cantidadFinal;
      if (nota) b.observaciones = [b.observaciones, nota].filter(Boolean).join(' · ');
    }
    renderProduccion();
    // 2026 (por cantidades): sin demanda por alumno ni «apartar para escuelas»
    // (eso se hace en 🧺 Empacar). Solo avisar que entró a bodega.
    if (typeof tiOcultar2026 === 'function' && tiOcultar2026()) {
      showToast(`✓ Bulto terminado: ${cantidadFinal} pieza(s)${b ? ' de ' + b.talla_key_salida : ''} entraron a bodega.`, 'success', 6000);
      return;
    }
    // Recargar demanda para que los badges reflejen la nueva entrada
    cargarDemandaProd().catch(() => {});
    // Sugerir acaparar
    if (b) {
      const nombre = (typeof prendaCanon === 'function')
        ? prendaCanon(b.cod_prenda) : (b.nombre_prenda || b.cod_prenda);
      sugerirAutoAcaparar(nombre, b.talla_key_salida, cantidadFinal);
    }
  } catch(e) {
    alert('Error: ' + e.message);
  }
}

// ─── Sugerencia auto-acaparar al terminar bulto ───────────────────────
// Cuando un bulto se marca terminado y entra a bodega, ofrecemos acaparar
// las piezas para las escuelas que más las necesitan. Botón por escuela
// con la cantidad sugerida (min(falta de esa escuela, libre)).
async function sugerirAutoAcaparar(nombrePrenda, tallaKey, cantidadEntrada) {
  if (!nombrePrenda || !tallaKey) return;
  const modal = document.getElementById('auto-acaparar-modal');
  if (!modal) return;
  document.getElementById('auto-aca-subt').textContent =
    `${cantidadEntrada} ${nombrePrenda} ${tallaKey} entraron a bodega`;
  document.getElementById('auto-aca-lista').innerHTML =
    '<div class="text-muted" style="font-size:12px">Calculando demanda por escuela...</div>';
  modal.style.display = 'flex';

  try {
    const [alumnos, pool, stock, escuelas] = await Promise.all([
      supaFetchAll('alumno', `?activo=eq.true&or=(and(prenda_top.eq.${nombrePrenda},talla_top_key.eq.${encodeURIComponent(tallaKey)}),and(prenda_bottom.eq.${nombrePrenda},talla_bottom_key.eq.${encodeURIComponent(tallaKey)}))&select=escuela_id,prenda_top,talla_top_key,estado_top,prenda_bottom,talla_bottom_key,estado_bottom&limit=10000`),
      supaFetchAll('escuela_acaparado', `?nombre_prenda=eq.${encodeURIComponent(nombrePrenda)}&talla_key=eq.${encodeURIComponent(tallaKey)}&select=escuela_id,cantidad_acaparada,cantidad_consumida`),
      supaFetchAll('vw_bodega_stock', `?nombre_prenda=eq.${encodeURIComponent(nombrePrenda)}&talla_key=eq.${encodeURIComponent(tallaKey)}&select=stock_actual`),
      supaFetchAll('escuela', '?activa=eq.true&select=id,alias,nombre,codigo_cde&order=alias'),
    ]);
    const escMap = {}; for (const e of escuelas) escMap[e.id] = e;

    // Pendientes por escuela (cuenta piezas no empacadas/entregadas que matcheen prenda+talla)
    const pend = {};
    for (const a of alumnos) {
      const c = pend[a.escuela_id] = pend[a.escuela_id] || 0;
      let add = c;
      if (a.prenda_top === nombrePrenda && a.talla_top_key === tallaKey
          && a.estado_top !== 'empacado' && a.estado_top !== 'entregado') add++;
      if (a.prenda_bottom === nombrePrenda && a.talla_bottom_key === tallaKey
          && a.estado_bottom !== 'empacado' && a.estado_bottom !== 'entregado') add++;
      pend[a.escuela_id] = add;
    }
    // Pool por escuela
    const poolPorEsc = {};
    for (const p of pool) {
      const d = Math.max(0, (Number(p.cantidad_acaparada)||0) - (Number(p.cantidad_consumida)||0));
      poolPorEsc[p.escuela_id] = (poolPorEsc[p.escuela_id] || 0) + d;
    }
    const acapTotal = Object.values(poolPorEsc).reduce((s,n) => s + n, 0);
    const stockTotal = (stock[0] && Number(stock[0].stock_actual)) || 0;
    const libre = Math.max(0, stockTotal - acapTotal);

    const filas = Object.keys(pend)
      .map(eid => {
        const e = escMap[eid]; if (!e) return null;
        const necesita = pend[eid];
        const acaparado = poolPorEsc[eid] || 0;
        const falta = Math.max(0, necesita - acaparado);
        return { eid, alias: e.alias || e.nombre, necesita, acaparado, falta };
      })
      .filter(Boolean)
      .filter(f => f.falta > 0)
      .sort((a,b) => b.falta - a.falta);

    if (filas.length === 0) {
      document.getElementById('auto-aca-lista').innerHTML = `
        <div class="alert alert-info" style="font-size:12px">
          ✅ Sin demanda pendiente para ${nombrePrenda} ${tallaKey} en este momento.
          Las piezas quedan en stock libre (${libre} disponibles).
        </div>`;
      return;
    }

    document.getElementById('auto-aca-lista').innerHTML = `
      <div style="font-size:12px;margin-bottom:8px">
        <strong>Libre para acaparar:</strong> ${libre} pieza${libre===1?'':'s'}
        (stock total ${stockTotal} − acaparado por otras escuelas ${acapTotal})
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow-y:auto">
        ${filas.map(f => {
          const sugerido = Math.min(f.falta, libre);
          const disabled = sugerido <= 0;
          return `
            <div style="display:flex;align-items:center;gap:8px;padding:8px;border:1px solid #E0E4EA;border-radius:6px">
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${escapeHtmlProd(f.alias)}</div>
                <div style="font-size:11px;color:#666">Necesita ${f.necesita} · Ya acaparado ${f.acaparado} · Falta ${f.falta}</div>
              </div>
              <input type="number" min="0" max="${Math.min(f.falta, libre)}" value="${sugerido}"
                     id="auto-aca-cant-${f.eid}" style="width:60px;padding:4px;text-align:right" ${disabled?'disabled':''}>
              <button class="btn btn-success btn-sm" onclick="confirmarAutoAcaparar('${f.eid}','${nombrePrenda.replace(/'/g,"\\'")}','${tallaKey.replace(/'/g,"\\'")}')" ${disabled?'disabled':''}>
                📥 Acaparar
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } catch(e) {
    document.getElementById('auto-aca-lista').innerHTML =
      `<div class="alert alert-error">Error: ${e.message}</div>`;
  }
}

function cerrarAutoAcaparar() {
  const m = document.getElementById('auto-acaparar-modal');
  if (m) m.style.display = 'none';
}


async function confirmarAutoAcaparar(escId, nombrePrenda, tallaKey) {
  const input = document.getElementById('auto-aca-cant-' + escId);
  const cant = parseInt(input?.value || 0, 10);
  if (!cant || cant <= 0) return alert('Cantidad inválida');
  try {
    const cod = (typeof _codPrenda === 'function') ? _codPrenda(nombrePrenda) : nombrePrenda.slice(0,3).toUpperCase();
    // 1) SALIDA_EMPAQUE (descuenta stock) — para escuela, sin alumno
    const movs = await supaFetch('bodega_movimiento', 'POST', {
      tipo: 'SALIDA_EMPAQUE',
      cod_prenda: cod, nombre_prenda: nombrePrenda, talla_key: tallaKey,
      cantidad: cant, escuela_id: escId,
      fecha: hoyLocal(),
      observaciones: 'Acaparado para escuela (auto desde producción)',
    });
    const movId = Array.isArray(movs) ? movs[0]?.id : movs?.id;
    // 2) Insertar en escuela_acaparado
    await supaFetch('escuela_acaparado', 'POST', {
      escuela_id: escId,
      cod_prenda: cod, nombre_prenda: nombrePrenda, talla_key: tallaKey,
      cantidad_acaparada: cant, cantidad_consumida: 0,
      movimiento_bodega_id: movId,
      observaciones: 'Auto-sugerido al terminar bulto',
    });
    // Marcar la fila como hecha
    const btn = document.querySelector(`#auto-aca-cant-${escId}`)?.nextElementSibling;
    if (btn) { btn.disabled = true; btn.textContent = '✓ Acaparado'; }
    if (input) input.disabled = true;
    // Refrescar dashboard de producción y badges
    cargarDemandaProd().catch(() => {});
  } catch(e) {
    alert('Error: ' + e.message);
  }
}

async function revertirBulto(produccionBultoId) {
  if (!await confirmar('¿Sacar este bulto de bodega?\n\nVuelve a producción y sus prendas salen de bodega.')) return;
  try {
    // Un solo paso en la base: el bulto vuelve a costura Y sus piezas salen de
    // bodega, o no pasa ninguna de las dos cosas.
    await supaFetch('rpc/revertir_bulto', 'POST', { p_id: produccionBultoId });
    await cargarProduccion();
  } catch(e) {
    alert('No se pudo sacar de bodega: no se cambió nada.\n\n(' + e.message + ')');
  }
}

// Atajo: marcar terminado con confirmación (cuando Fase 2 está activa)
async function terminarBultoAtajo(produccionBultoId, cantidadOriginal) {
  if (!await confirmar('¿Marcar este bulto como terminado sin registrar etapas?\n\nNo queda anotado quién hizo cada operación. Úselo solo cuando no se pueda anotar el detalle.')) return;
  await terminarBulto(produccionBultoId, cantidadOriginal);
}

// Expandir/contraer las etapas de un bulto en el dashboard
async function toggleEtapasBulto(produccionBultoId) {
  const cont = document.getElementById(`etapas-${produccionBultoId}`);
  if (!cont) return;
  if (cont.style.display === 'block') {
    cont.style.display = 'none';
    return;
  }
  cont.style.display = 'block';
  cont.innerHTML = '<div class="text-muted" style="font-size:11px">Cargando etapas...</div>';
  await prodRefrescarEtapas(produccionBultoId);
}

// Por bulto y operación: quién la está haciendo ahora y quién la terminó (puede ser más de una persona).
//   _etapasHaciendo[bulto][operacion] = [{asignacion_id, operaria_id, operaria_nombre}]
//   _etapasHechas[bulto][operacion]   = [{operaria_id, nombre, cantidad, fecha}]
const _etapasHaciendo = {};
const _etapasHechas = {};
// Trae las operaciones del bulto con sus personas (quién la hace, quién la terminó).
async function prodCargarEtapas(bultoId) {
    const [etapas, asig, regs] = await Promise.all([
      supaFetch('vw_bulto_etapas','GET',null, `?produccion_bulto_id=eq.${bultoId}&order=orden&limit=60`),
      supaFetch('vw_bulto_asignaciones','GET',null, `?produccion_bulto_id=eq.${bultoId}&limit=200`).catch(() => []),
      supaFetch('produccion_registro_operacion','GET',null, `?produccion_bulto_id=eq.${bultoId}&tipo=eq.normal&select=operacion_id,operaria_id,operaria,cantidad_realizada,fecha,segundos&order=creado_en&limit=300`).catch(() => []),
      operariasCache.length ? null : supaFetch('operaria','GET',null,'?order=nombre&limit=300').then(o => { operariasCache = o || []; }).catch(() => {}),
    ]);
    const m = {};
    (asig || []).forEach(a => { (m[a.operacion_id] = m[a.operacion_id] || []).push(a); });
    _etapasHaciendo[bultoId] = m;
    const h = {};
    (regs || []).forEach(r => {
      const o = operariasCache.find(x => x.id === r.operaria_id);
      (h[r.operacion_id] = h[r.operacion_id] || []).push({ operaria_id: r.operaria_id, nombre: (o && o.nombre) || r.operaria || '?', cantidad: r.cantidad_realizada, fecha: r.fecha, segundos: Number(r.segundos) || 0 });
    });
    _etapasHechas[bultoId] = h;
    _prodUltEtapas[bultoId] = etapas || [];
    return etapas || [];
}
// Las trae y las pinta (sin cerrar la lista). También pone al día la ficha del bulto si está abierta.
async function prodRefrescarEtapas(bultoId) {
  const cont = document.getElementById(`etapas-${bultoId}`);
  const enFicha = typeof kaFichaAbierta === 'function' && kaFichaAbierta(bultoId);
  if (!cont && !enFicha) return;
  try {
    const etapas = await prodCargarEtapas(bultoId);
    renderEtapasBulto(bultoId, etapas);
  } catch(e) {
    if (cont) cont.innerHTML = `<div class="text-muted" style="color:#B00">No se pudo cargar: ${escapeHtmlProd(e.message)}</div>`;
    if (enFicha) showToast('No se pudo poner al día: ' + e.message, 'error', 7000);
  }
}
function _prodNombres(lista) {
  const n = lista.map(x => escapeHtmlProd(x));
  return n.length <= 1 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
}

function renderEtapasBulto(bultoId, etapas) {
  // La ficha del bulto (si está abierta para este) se pinta con lo mismo.
  if (typeof kaFichaAbierta === 'function' && kaFichaAbierta(bultoId)) kaBultoPintarCon(etapas);
  const cont = document.getElementById(`etapas-${bultoId}`);
  if (!cont) return;
  if (!etapas || etapas.length === 0) {
    cont.innerHTML = '<div class="text-muted" style="font-size:11px">Este bulto no tiene operaciones configuradas.</div>';
    return;
  }
  _prodUltEtapas[bultoId] = etapas;
  const haciendo = _etapasHaciendo[bultoId] || {};
  const hechasDe = _etapasHechas[bultoId] || {};
  const sigue = etapas.find(e => !e.registro_id);
  const fila = e => {
    const hecha = !!e.registro_id;
    const esSigue = sigue && e.operacion_id === sigue.operacion_id;
    const quienes = hecha ? [] : (haciendo[e.operacion_id] || []);
    let info = '';
    if (hecha) {
      const rs = hechasDe[e.operacion_id] || [];
      const det = rs.length > 1
        ? rs.map(r => `${escapeHtmlProd(r.nombre)} ${r.cantidad || '?'}`).join(' · ') + ` · ${e.fecha_hecha || ''}`
        : `${escapeHtmlProd(e.operaria_nombre || 'sin nombre')} · ${e.fecha_hecha || ''} · ${e.cantidad_hecha || '?'} pz`;
      info = `<span style="color:#155724;font-size:11px">✓ ${det}</span>`;
    } else if (quienes.length) {
      info = `<span style="color:#1565c0;font-size:12px;font-weight:700">En proceso: ${_prodNombres(quienes.map(q => q.operaria_nombre))}</span>`;
    } else if (esSigue) {
      info = `<span style="color:#1565c0;font-size:11px;font-weight:700">SIGUE ESTA</span>`;
    }
    const b = 'padding:8px 10px;font-size:13px;border-radius:6px;cursor:pointer;font-weight:600';
    const btn = hecha
      ? `<button class="btn-mini btn-mini-danger" onclick="prodDeshacerEtapa('${bultoId}','${e.operacion_id}')">↶</button>`
      : `<button type="button" style="${b};border:1px solid #1565c0;background:${quienes.length ? '#1565c0' : '#fff'};color:${quienes.length ? '#fff' : '#1565c0'}" onclick="prodAbrirPick('${bultoId}','${e.operacion_id}','haciendo')">En proceso</button>
         <button type="button" style="${b};border:1px solid #2e7d32;background:#2e7d32;color:#fff" onclick="prodTerminarEtapa('${bultoId}','${e.operacion_id}')">Terminado</button>`;
    const reprocesos = e.n_reprocesos > 0 ? ` <span style="color:#B58900;font-size:10px">(${e.n_reprocesos} reproc.)</span>` : '';
    return `
      <div style="padding:6px 8px;border:1px solid ${esSigue?'#90caf9':'#E8E8E8'};border-radius:6px;margin-bottom:4px;background:${hecha?'#F1F8F1':(esSigue||quienes.length)?'#E3F2FD':'#FAFAFA'}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:600">${e.orden}. ${e.operacion_nombre}${reprocesos}</div>
            ${info ? `<div>${info}</div>` : ''}
          </div>
          ${btn}
        </div>
        ${hecha ? '' : `<div id="pick-${bultoId}-${e.operacion_id}"></div>`}
      </div>
    `;
  };
  // Las ya terminadas quedan plegadas para que la lista no sea tan larga.
  const hechas = etapas.filter(e => e.registro_id);
  const faltan = etapas.filter(e => !e.registro_id);
  const lista =
    (hechas.length ? `<details style="margin-bottom:6px"><summary style="cursor:pointer;font-size:13px;font-weight:600;padding:6px 2px">Terminadas (${hechas.length} de ${etapas.length})</summary>${hechas.map(fila).join('')}</details>` : '')
    + faltan.map(fila).join('');
  // Bulto escaneado con pocos pasos: un solo botón grande con el paso que sigue.
  // La lista de siempre (quién lo hizo, menos piezas, deshacer) queda en «Opciones».
  if (prodSoloBulto === bultoId && etapas.length <= PROD_PASOS_MAX) {
    cont.innerHTML = _prodPanelPasos(bultoId, etapas, sigue, lista);
    return;
  }
  // v3.131 (Javier, 23-dic): «¿En qué paso va?» — un toque y lo de antes queda hecho, sin pedir operaria.
  const vaEn = faltan.length > 1 ? `<div style="border:1px solid #cfd8dc;border-radius:8px;padding:8px;margin-bottom:8px;background:#fff">
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">Va en</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${faltan.slice(1).map(e => `<button type="button" class="tp-chip" style="min-height:40px" onclick="prodVaEn('${bultoId}','${e.operacion_id}')">${e.orden}. ${escapeHtmlProd(String(e.operacion_nombre).split(' (')[0])}</button>`).join('')}</div></div>` : '';
  cont.innerHTML = vaEn + lista;
  if (sigue) {
    const el = document.getElementById(`pick-${bultoId}-${sigue.operacion_id}`);
    if (el && el.parentElement) el.parentElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

// ── Bulto escaneado: pasos grandes y un solo botón ────────────────────
// Vale para las prendas con pocos pasos (falda: Corte, Preparación, Armado,
// Limpia). Las de muchas operaciones siguen con la lista de siempre.
const PROD_PASOS_MAX = 6;
// Nombres de los pasos activos de cada prenda (para la lista de bultos).
let prodPasosDe = {};   // cod_prenda -> [{ id, nombre, min }]
// Operaciones de detalle dentro de cada paso (opcionales). Cada una pesa sus
// minutos: el avance del bulto es minutos hechos / minutos de la prenda.
let prodDetalleDe = {}; // paso_id -> [{ id, nombre, min }]
async function prodCargarPasos() {
  try {
    const ops = await supaFetch('produccion_operacion','GET',null,'?or=(activo.eq.true,detalle.eq.true)&select=id,cod_prenda,nombre,orden,activo,detalle,paso_id,tiempo_estandar_min,pago_prenda,maquina,codigo,requiere&order=cod_prenda,orden&limit=600');
    const m = {}, d = {};
    (ops || []).forEach(o => {
      const min = Number(o.tiempo_estandar_min) || 0;
      if (o.activo) (m[o.cod_prenda] = m[o.cod_prenda] || []).push({ id: o.id, nombre: o.nombre, min });
      else if (o.detalle && o.paso_id) (d[o.paso_id] = d[o.paso_id] || []).push({ id: o.id, nombre: o.nombre, min, pago: Number(o.pago_prenda) || 0, maquina: o.maquina || '', codigo: o.codigo || '', requiere: o.requiere || [] });
    });
    prodPasosDe = m; prodDetalleDe = d;
  } catch (_) { prodPasosDe = {}; prodDetalleDe = {}; }
}
const _prodUltEtapas = {};   // bulto -> últimas etapas pintadas
let prodAnota;                // quién anota (se elige una vez y se recuerda en este teléfono)
let _prodAnotaAbierto = false;
function prodAnotaAbrir(bultoId) {
  _prodAnotaAbierto = !_prodAnotaAbierto;
  if (_prodUltEtapas[bultoId]) renderEtapasBulto(bultoId, _prodUltEtapas[bultoId]);
}
function prodAnotaElegir(bultoId, operariaId) {
  prodAnota = operariaId || '';
  try { localStorage.setItem('prodAnota', prodAnota); } catch (_) {}
  _prodAnotaAbierto = false;
  if (_prodUltEtapas[bultoId]) renderEtapasBulto(bultoId, _prodUltEtapas[bultoId]);
}
// Quién anota: null = nunca se ha dicho · '' = sin nombre · id de la operaria
function _prodAnotaActual() {
  if (prodAnota === undefined) {
    try { prodAnota = localStorage.getItem('prodAnota'); } catch (_) { prodAnota = null; }
  }
  if (prodAnota && !(operariasCache || []).some(o => o.id === prodAnota)) return null;
  return prodAnota;
}
// Tocar una operación sin hacer: queda a nombre de quien anota. Si no se ha
// dicho quién, se anota igual, sin nombre (el nombre es opcional).
function prodDetalleTocar(bultoId, opId, pasoId) {
  return prodOperacionDetalle(bultoId, opId, pasoId, _prodAnotaActual() || null);
}
// «i» de cada operación: abre o cierra su detalle (minutos, pago, quién, cuándo).
const _prodInfoAbierta = new Set();
function prodInfoOperacion(bultoId, opId) {
  if (_prodInfoAbierta.has(opId)) _prodInfoAbierta.delete(opId); else _prodInfoAbierta.add(opId);
  if (_prodUltEtapas[bultoId]) renderEtapasBulto(bultoId, _prodUltEtapas[bultoId]);
}
function _prodMinTexto(min) {
  if (!min) return 'sin tiempo';
  const s = Math.round(min * 60);
  return s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
}
function _prodInfoCaja(bultoId, o) {
  const piezas = _prodPiezasBulto(bultoId) || 0;
  const linea = (a, b) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0"><span style="color:#6B7280">${a}</span><strong style="text-align:right">${b}</strong></div>`;
  const rs = o.rs || [];
  const hecho = rs.length
    ? rs.map(r => `${_prodEsc(r.nombre === '?' ? 'sin nombre' : r.nombre)} · ${r.cantidad || '?'} · ${_prodEsc(r.fecha || '')}`).join('<br>')
    : o.hecha ? 'sí (anotado con el paso completo)' : 'todavía no';
  const medido = rs.filter(r => r.segundos > 0).map(r => `${_prodCronoTexto(r.segundos)}${r.cantidad ? ' (' + _prodMinTexto(r.segundos / 60 / r.cantidad) + ' por prenda)' : ''}`).join('<br>');
  const medir = !o.hecha && !o.esPaso && !(o.falta || []).length && !_prodCronoLeer()
    ? `<button type="button" onclick="prodCronoEmpezar('${bultoId}','${o.id}','${o.pasoId}')" style="display:block;width:100%;margin-top:6px;padding:10px;border:1px solid #2563EB;border-radius:10px;background:#fff;color:#2563EB;font-size:15px;font-weight:700;cursor:pointer">⏱ Medir esta</button>` : '';
  return `
        <div style="margin-top:6px;padding:8px 12px;border:1px solid #BFDBFE;border-radius:10px;background:#EFF6FF;font-size:14px">
          ${linea('Orden', `${o.n} de ${o.de} en ${_prodEsc(o.paso)}`)}
          ${linea('Necesita antes', (o.requiere || []).includes('*') ? 'todas las demás' : (o.necesita || []).length ? _prodEsc(o.necesita.join(', ')) : 'nada (libre)')}
          ${o.maquina ? linea('Máquina', _prodEsc(o.maquina)) : ''}
          ${linea('Tiempo por prenda', _prodMinTexto(o.min))}
          ${o.min && piezas ? linea(`Tiempo del bulto (${piezas})`, _prodMinTexto(o.min * piezas)) : ''}
          ${o.pago ? linea('Pago por prenda', '$' + o.pago.toFixed(2)) : ''}
          ${o.pago && piezas ? linea('Pago del bulto', '$' + (o.pago * piezas).toFixed(2)) : ''}
          ${linea('Hecho', hecho)}
          ${medido ? linea('Medido', medido) : ''}${medir}
        </div>`;
}
// La lista de nombres va por grupos según el puesto: primero las de máquina,
// después los comodines (dueños y mesa de corte) y al final manualidades.
function _prodAnotaGrupos() {
  const grupos = [
    { titulo: 'MÁQUINA', gente: [] }, { titulo: 'COMODÍN EN MÁQUINA', gente: [] },
    { titulo: 'MANUALIDADES', gente: [] }, { titulo: 'OTROS', gente: [] },
  ];
  (operariasCache || []).filter(x => x.activo !== false && (!x.estado || x.estado === 'trabajando' || x.estado === 'en_prueba'))
    .sort((x, y) => String(x.nombre).localeCompare(String(y.nombre)))
    .forEach(x => {
      const p = String(x.puesto || '').toLowerCase();
      const i = /manual|plancha|limpia|empaque/.test(p) ? 2 : /due|corte/.test(p) ? 1 : /m[aá]quina|operaria|plana|rana/.test(p) ? 0 : 3;
      grupos[i].gente.push(x);
    });
  return grupos.filter(g => g.gente.length);
}
// Arriba de las operaciones: de quién es lo que se va a tocar (se dice una vez).
function _prodAnotaCaja(bultoId) {
  const quien = _prodAnotaActual();
  const o = quien ? (operariasCache || []).find(x => x.id === quien) : null;
  const texto = quien === null ? '<span style="color:#6B7280">Se anota sin nombre (elegir es opcional)</span>'
    : `Lo hizo: <strong style="font-size:17px">${o ? _prodEsc(o.nombre) : 'Sin nombre'}</strong>`;
  const fila = 'display:block;width:100%;text-align:left;padding:13px 12px;border:0;border-top:1px solid #E5E7EB;background:#fff;font-size:17px;cursor:pointer';
  const lista = !_prodAnotaAbierto ? '' : `
          <div style="margin-top:8px;border:1px solid #D1D5DB;border-radius:10px;overflow:hidden;max-height:320px;overflow-y:auto">
            ${_prodAnotaGrupos().map(g => `<div style="padding:5px 12px;background:#F3F4F6;font-size:12px;font-weight:700;color:#6B7280;border-top:1px solid #E5E7EB">${g.titulo}</div>`
              + g.gente.map(x => `<button type="button" style="${fila}${x.id === quien ? ';background:#DBEAFE;font-weight:700' : ''}" onclick="prodAnotaElegir('${bultoId}','${x.id}')">${_prodEsc(x.nombre)}</button>`).join('')).join('')}
            <button type="button" style="${fila};color:#6B7280" onclick="prodAnotaElegir('${bultoId}','')">Sin nombre</button>
          </div>`;
  return `
        <div style="padding:8px 10px;border-radius:10px;background:#F3F4F6">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <span style="font-size:15px">${texto}</span>
            <button type="button" onclick="prodAnotaAbrir('${bultoId}')" style="flex:none;padding:8px 12px;border:1px solid #9CA3AF;border-radius:8px;background:#fff;font-size:14px;cursor:pointer">${_prodAnotaAbierto ? 'Cerrar' : quien === null ? 'Elegir' : 'Cambiar'}</button>
          </div>${lista}
        </div>`;
}
function _prodMinPaso(e) {
  const d = prodDetalleDe[e.operacion_id];
  return d ? d.reduce((t, x) => t + x.min, 0) : (Number(e.tiempo_estandar_min) || 0);
}
// Avance del bulto en % (por tiempo). null si la prenda no tiene tiempos.
function _prodAvanceBulto(bultoId, etapas) {
  const hechasDe = _etapasHechas[bultoId] || {};
  let tot = 0, hecho = 0;
  etapas.forEach(e => {
    const m = _prodMinPaso(e); tot += m;
    if (e.registro_id) hecho += m;
    else (prodDetalleDe[e.operacion_id] || []).forEach(x => { if ((hechasDe[x.id] || []).length) hecho += x.min; });
  });
  return tot > 0 ? Math.round(100 * hecho / tot) : null;
}
// ── Operaciones del bulto: la que sigue arriba, llaves y cronómetro ────
// Todas las operaciones de la prenda en orden, con su estado en este bulto:
// hecha, con llave (le falta otra antes) o libre para anotarse.
function _prodOpsBulto(bultoId, etapas) {
  const hechasDe = _etapasHechas[bultoId] || {};
  const ops = [];
  etapas.forEach(e => {
    const det = prodDetalleDe[e.operacion_id] || [];
    const pasoHecho = !!e.registro_id;
    if (!det.length) {
      ops.push({ id: e.operacion_id, pasoId: e.operacion_id, paso: e.operacion_nombre, nombre: e.operacion_nombre, codigo: e.operacion_codigo || '',
        min: Number(e.tiempo_estandar_min) || 0, pago: 0, maquina: e.maquina || '', requiere: [], esPaso: true, hecha: pasoHecho, porPaso: false, rs: [], n: 1, de: 1 });
    } else {
      det.forEach((x, i) => {
        const rs = hechasDe[x.id] || [];
        ops.push({ ...x, pasoId: e.operacion_id, paso: e.operacion_nombre, esPaso: false, hecha: pasoHecho || rs.length > 0, porPaso: pasoHecho && !rs.length, rs, n: i + 1, de: det.length });
      });
    }
  });
  const porCodigo = {};
  ops.forEach(o => { if (o.codigo) porCodigo[o.codigo] = o; });
  ops.forEach((o, i) => {
    const req = (o.requiere || []).includes('*')
      ? ops.filter(x => x !== o)
      : (o.requiere || []).map(c => porCodigo[c]).filter(Boolean);
    // Los pasos sin operaciones propias (Corte) van antes que todo lo que sigue.
    ops.slice(0, i).forEach(x => { if (x.esPaso && !req.includes(x)) req.push(x); });
    o.necesita = req.filter(x => !x.esPaso).map(x => x.nombre);
    o.falta = o.hecha ? [] : req.filter(x => !x.hecha).map(x => x.nombre);
  });
  return ops;
}
// Cronómetro (opcional): uno a la vez, se recuerda en el teléfono aunque se cierre la app.
let _prodCrono;
function _prodCronoLeer() {
  if (_prodCrono === undefined) {
    try { _prodCrono = JSON.parse(localStorage.getItem('prodCrono') || 'null'); } catch (_) { _prodCrono = null; }
  }
  return _prodCrono;
}
function _prodCronoPoner(c) {
  _prodCrono = c;
  try { if (c) localStorage.setItem('prodCrono', JSON.stringify(c)); else localStorage.removeItem('prodCrono'); } catch (_) {}
}
function _prodCronoTexto(seg) {
  const s = Math.max(0, Math.round(seg)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0');
}
let _prodCronoT = null;
function _prodCronoLatido() {
  if (_prodCronoT) return;
  _prodCronoT = setInterval(() => {
    const c = _prodCronoLeer(), el = document.getElementById('prod-crono-t');
    if (!c) { clearInterval(_prodCronoT); _prodCronoT = null; return; }
    if (el) el.textContent = _prodCronoTexto((Date.now() - (c.ult || c.inicio)) / 1000);   // v3.149: el tiempo de la pieza que va
  }, 1000);
}
// v3.149 (Javier, 28-dic): «quiero ir midiendo pieza por pieza de cada bulto».
// Cada «Pieza lista» guarda el tiempo de esa pieza. Al terminar se anota el promedio por el total
// de prendas del bulto. Si no se tocó ninguna pieza, vale como antes: el tiempo corrido del bulto entero.
function prodCronoPieza() {
  const c = _prodCronoLeer(); if (!c) return;
  const ahora = Date.now(), seg = Math.max(1, Math.round((ahora - (c.ult || c.inicio)) / 1000));
  _prodCronoPoner({ ...c, vueltas: [...(c.vueltas || []), seg], ult: ahora });
}
function _prodCronoSeg(c, piezas) {
  const v = (c && c.vueltas) || [];
  if (v.length) return Math.max(1, Math.round(v.reduce((a, x) => a + x, 0) / v.length * Math.max(piezas || v.length, 1)));
  return Math.max(1, Math.round((Date.now() - c.inicio) / 1000));
}
function prodCronoEmpezar(bultoId, opId, pasoId) {
  _prodCronoPoner({ bultoId, opId, pasoId, inicio: Date.now() });
  if (_prodUltEtapas[bultoId]) renderEtapasBulto(bultoId, _prodUltEtapas[bultoId]);
}
function prodCronoCancelar(bultoId) {
  _prodCronoPoner(null);
  if (_prodUltEtapas[bultoId]) renderEtapasBulto(bultoId, _prodUltEtapas[bultoId]);
}
async function prodCronoTerminar(bultoId) {
  const c = _prodCronoLeer();
  if (!c || c.bultoId !== bultoId) return;
  const seg = _prodCronoSeg(c, _prodPiezasBulto(bultoId));
  _prodCronoPoner(null);
  await prodOperacionDetalle(bultoId, c.opId, c.pasoId, _prodAnotaActual() || null, seg);
}
function prodOpConLlave(falta) {
  showToast('Todavía no se puede: falta ' + falta + '.', 'info', 4000);
}
// Pantalla del bulto: arriba la operación que sigue (un botón), las hechas
// plegadas y abajo lo que falta, por paso. Las que tienen llave salen con candado.
function _prodDetallePaso(bultoId, sigue, etapas) {
  const ops = _prodOpsBulto(bultoId, etapas);
  if (!ops.some(o => !o.esPaso)) return null;
  const faltan = ops.filter(o => !o.hecha);
  const s = faltan.find(o => !o.falta.length) || faltan[0];
  if (!s) return '';
  const piezas = _prodPiezasBulto(bultoId) || 0;
  const crono = _prodCronoLeer();
  const midiendo = crono && crono.bultoId === bultoId ? ops.find(o => o.id === crono.opId && !o.hecha) : null;
  const arriba = midiendo || s;
  const tocar = o => o.esPaso ? `prodPasoSiguiente('${bultoId}','${o.id}')` : `prodDetalleTocar('${bultoId}','${o.id}','${o.pasoId}')`;
  const botonI = o => {
    const ab = _prodInfoAbierta.has(o.id);
    return `<button type="button" onclick="prodInfoOperacion('${bultoId}','${o.id}')" aria-label="Información de ${_prodEsc(o.nombre)}" style="flex:none;width:44px;border:1px solid ${ab ? '#2563EB' : '#D1D5DB'};border-radius:10px;background:${ab ? '#2563EB' : '#fff'};color:${ab ? '#fff' : '#2563EB'};font-size:18px;font-weight:700;font-style:italic;font-family:Georgia,serif;cursor:pointer">i</button>`;
  };
  const info = o => _prodInfoAbierta.has(o.id) ? _prodInfoCaja(bultoId, o) : '';
  const tiempo = arriba.min ? `${_prodMinTexto(arriba.min)} por prenda${piezas ? ' · ' + _prodMinTexto(arriba.min * piezas) + ' el bulto' : ''}` : '';
  let botones;
  if (midiendo) {
    _prodCronoLatido();
    botones = `
        <div style="display:flex;align-items:center;gap:10px;margin-top:10px">
          <div id="prod-crono-t" style="flex:none;font-size:30px;font-weight:700;font-variant-numeric:tabular-nums;color:#1D4ED8">${_prodCronoTexto((Date.now() - crono.inicio) / 1000)}</div>
          <button type="button" onclick="prodCronoTerminar('${bultoId}')" style="flex:1;padding:16px 8px;border:0;border-radius:14px;background:#16A34A;color:#fff;font-size:19px;font-weight:700;cursor:pointer">Terminé · anotar</button>
        </div>
        <button type="button" onclick="prodCronoCancelar('${bultoId}')" style="display:block;margin:8px auto 0;padding:8px 12px;border:0;background:none;color:#6B7280;font-size:14px;text-decoration:underline;cursor:pointer">Dejar de medir (no anota nada)</button>`;
  } else if (arriba.falta.length) {
    botones = `<div style="margin-top:8px;font-size:15px;color:#B45309">🔒 Falta antes: ${_prodEsc(arriba.falta.join(', '))}</div>`;
  } else {
    const otro = crono ? `<div style="margin-top:8px;font-size:13px;color:#6B7280;text-align:center">Hay un cronómetro andando en otro bulto.</div>` : '';
    botones = `
        <button type="button" id="paso-btn-${bultoId}" onclick="${tocar(arriba)}" style="display:block;width:100%;margin-top:10px;padding:16px;border:0;border-radius:14px;background:#16A34A;color:#fff;font-size:20px;font-weight:700;cursor:pointer">✓ Ya está hecha</button>
        ${arriba.esPaso || crono ? otro : `<button type="button" onclick="prodCronoEmpezar('${bultoId}','${arriba.id}','${arriba.pasoId}')" style="display:block;width:100%;margin-top:8px;padding:12px;border:1px solid #2563EB;border-radius:12px;background:#fff;color:#2563EB;font-size:16px;font-weight:700;cursor:pointer">⏱ Empezar a medir (opcional)</button>`}`;
  }
  const tarjeta = `
      <div style="margin-top:12px;border:2px solid ${midiendo ? '#2563EB' : '#16A34A'};border-radius:16px;padding:12px;background:${midiendo ? '#EFF6FF' : '#F0FDF4'}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <div style="min-width:0">
            <div style="font-size:13px;font-weight:700;color:${midiendo ? '#1D4ED8' : '#166534'}">${midiendo ? 'MIDIENDO' : 'SIGUE'} · ${_prodEsc(arriba.paso)}</div>
            <div style="font-size:22px;font-weight:700;margin-top:2px;overflow-wrap:anywhere">${_prodEsc(arriba.nombre)}</div>
            ${tiempo ? `<div style="font-size:13px;color:#6B7280;margin-top:2px">${tiempo}</div>` : ''}
          </div>
          ${arriba.esPaso ? '' : `<div style="display:flex;height:44px">${botonI(arriba)}</div>`}
        </div>${botones}${info(arriba)}
      </div>
      <div style="margin-top:8px">${_prodAnotaCaja(bultoId)}</div>`;
  const filaHecha = o => {
    const quien = o.rs.length ? [...new Set(o.rs.map(r => r.nombre === '?' ? 'sin nombre' : r.nombre))].join(', ') : '';
    const propio = !o.esPaso && o.rs.length > 0;
    return `
        <div style="display:flex;align-items:stretch;gap:6px;margin-top:6px">
          <button type="button" ${propio ? `onclick="prodOperacionDetalle('${bultoId}','${o.id}','${o.pasoId}')"` : 'disabled'} style="display:flex;flex:1;min-width:0;align-items:center;gap:10px;padding:10px;border:1px solid #16A34A;border-radius:10px;background:#F0FDF4;font-size:15px;text-align:left;color:#166534${propio ? ';cursor:pointer' : ''}">
            <span style="flex:none;font-weight:700">✓</span>
            <span style="flex:1;min-width:0">${_prodEsc(o.nombre)}${quien ? `<br><span style="font-size:13px">${_prodEsc(quien)}</span>` : ''}</span>
            ${propio ? '<span style="flex:none;font-size:12px;color:#6B7280">tocar = quitar</span>' : ''}
          </button>${o.esPaso ? '' : botonI(o)}
        </div>${info(o)}`;
  };
  const filaFalta = o => {
    const llave = o.falta.length > 0;
    const accion = llave ? `prodOpConLlave('${_prodEsc(o.falta.join(', ')).replace(/'/g, '')}')` : tocar(o);
    return `
        <div style="display:flex;align-items:stretch;gap:6px;margin-top:6px">
          <button type="button" onclick="${accion}" style="display:flex;flex:1;min-width:0;align-items:center;gap:10px;padding:12px 10px;border:1px solid #D1D5DB;border-radius:10px;background:${llave ? '#F3F4F6' : '#fff'};font-size:16px;text-align:left;color:${llave ? '#6B7280' : '#111'};cursor:pointer">
            <span style="flex:none;width:26px;height:26px;border-radius:50%;border:2px solid ${llave ? '#D1D5DB' : '#9CA3AF'};background:#fff;text-align:center;line-height:22px;font-size:13px">${llave ? '🔒' : ''}</span>
            <span style="flex:1;min-width:0">${_prodEsc(o.nombre)}${llave ? `<br><span style="font-size:13px">falta: ${o.falta.length > 3 ? o.falta.length + ' operaciones' : _prodEsc(o.falta.join(', '))}</span>` : ''}</span>
          </button>${o.esPaso ? '' : botonI(o)}
        </div>${info(o)}`;
  };
  const hechas = ops.filter(o => o.hecha);
  const resto = faltan.filter(o => o !== arriba);
  let grupo = '';
  const lista = resto.map(o => {
    const titulo = o.paso !== grupo ? `<div style="margin-top:10px;font-size:12px;font-weight:700;color:#6B7280">${_prodEsc(String(o.paso).toUpperCase())}</div>` : '';
    grupo = o.paso;
    return titulo + filaFalta(o);
  }).join('');
  return tarjeta
    + (hechas.length ? `
      <details style="margin-top:12px;border:1px solid #D1D5DB;border-radius:10px;padding:10px;background:#fff">
        <summary style="cursor:pointer;font-size:15px;font-weight:700;color:#166534">Hechas (${hechas.length} de ${ops.length})</summary>${hechas.map(filaHecha).join('')}
      </details>` : '')
    + (resto.length ? `
      <div style="margin-top:12px;font-size:13px;color:#6B7280">Después faltan ${resto.length}. Las libres se pueden tocar aunque no sean la que sigue.</div>${lista}` : '');
}
// Tocar una operación de detalle: la anota (o la quita si ya estaba). Cuando
// quedan todas las del paso, el bulto pasa solo al paso siguiente.
async function prodOperacionDetalle(bultoId, opId, pasoId, operariaId = null, segundos = null) {

  const llave = bultoId + '|' + opId;
  if (_etapaGuardando.has(llave)) return;
  _etapaGuardando.add(llave);
  try {
    const h = _etapasHechas[bultoId] || {};
    if ((h[opId] || []).length) {
      await supaFetch('produccion_registro_operacion','DELETE',null,`?produccion_bulto_id=eq.${bultoId}&operacion_id=eq.${opId}&tipo=eq.normal`);
    } else {
      const fila = {
        produccion_bulto_id: bultoId, operacion_id: opId, operaria_id: operariaId || null,
        fecha: hoyLocal(), cantidad_realizada: _prodPiezasBulto(bultoId), tipo: 'normal',
      };
      fila.segundos = segundos > 0 ? Math.round(segundos) : null; fila.operaria = null; fila.observaciones = null;
      // v3.132 (Javier, 23-dic): en las prendas sin llaves (falda, short…), si se marca una operación de más
      // adelante, las de antes quedan hechas solas, a nombre de «Conteo (estimado)» y sin pago.
      const _et = _prodUltEtapas[bultoId] || [], _ops = _prodOpsBulto(bultoId, _et);
      const _libre = !_ops.some(o => (o.requiere || []).length), _i = _ops.findIndex(o => o.id === opId);
      const _ordenPaso = (_et.find(e => e.operacion_id === pasoId) || {}).orden;
      const _antesOps = _libre && _i > 0 ? _ops.slice(0, _i).filter(o => !o.esPaso && o.pasoId === pasoId && !o.hecha) : [];
      const _antesPasos = _libre && _ordenPaso != null ? _et.filter(e => !e.registro_id && e.orden < _ordenPaso) : [];
      const _auto = id => ({ produccion_bulto_id: bultoId, operacion_id: id, operaria_id: null, operaria: 'Conteo (estimado)',
        fecha: hoyLocal(), cantidad_realizada: _prodPiezasBulto(bultoId), tipo: 'normal', segundos: null,
        observaciones: 'Se marcó una operación de más adelante; esta quedó hecha sola, sin nombre ni pago' });
      await supaFetch('produccion_registro_operacion','POST',[fila, ..._antesOps.map(o => _auto(o.id)), ..._antesPasos.map(e => _auto(e.operacion_id))]);
      const todas = (prodDetalleDe[pasoId] || []).every(x => x.id === opId || (h[x.id] || []).length || _antesOps.some(o => o.id === x.id));
      if (todas) {
        const r = await prodGuardarTerminado(bultoId, pasoId, [{ operaria_id: null, cantidad: _prodPiezasBulto(bultoId) }], true, true);
        if (r === 'ok') _prodAvisoDeshacer(bultoId, pasoId, [opId, ..._antesOps.map(o => o.id), ..._antesPasos.map(e => e.operacion_id)]);
        return;
      }
    }
    await prodRefrescarEtapas(bultoId);
  } catch (e) {
    alert('Error: ' + e.message);
  } finally {
    _etapaGuardando.delete(llave);
  }
}
// Línea de pasos: los hechos en verde, el actual en azul, lo que falta en gris.
// `actual` = posición del paso en curso; si ya no falta ninguno, la última.
function _prodLineaPasos(nombres, actual, enCurso) {
  const verde = '#16A34A', azul = '#2563EB', gris = '#D1D5DB';
  return `<div style="display:flex;align-items:flex-start">` + nombres.map((n, i) => {
    const hecho = i < actual, aqui = i === actual;
    const color = hecho ? verde : aqui ? (enCurso ? azul : verde) : gris;
    const tam = aqui ? 26 : 20;
    return `
      <div style="flex:1;min-width:0;text-align:center;position:relative">
        ${i ? `<div style="position:absolute;top:11px;right:50%;width:100%;height:4px;background:${i <= actual ? verde : gris}"></div>` : ''}
        <div style="position:relative;margin:${(26 - tam) / 2}px auto 0;width:${tam}px;height:${tam}px;border-radius:50%;background:${color};color:#fff;font-size:13px;line-height:${tam}px;font-weight:700">${hecho || (aqui && !enCurso) ? '✓' : ''}</div>
        <div style="margin-top:${4 + (26 - tam) / 2}px;font-size:11px;font-weight:${aqui ? 700 : 400};color:${hecho ? verde : aqui ? (enCurso ? azul : verde) : '#9CA3AF'};overflow-wrap:anywhere">${_prodEsc(n)}</div>
      </div>`;
  }).join('') + `</div>`;
}
function _prodPanelPasos(bultoId, etapas, sigue, lista) {
  const nombres = etapas.map(e => e.operacion_nombre).concat(['Bodega']);
  const actual = sigue ? etapas.findIndex(e => e.operacion_id === sigue.operacion_id) : nombres.length - 1;
  const verde = '#16A34A', azul = '#2563EB';
  const pct = _prodAvanceBulto(bultoId, etapas);
  const pasos = _prodLineaPasos(nombres, actual, !!sigue)
    + (pct === null ? '' : `<div style="text-align:center;font-size:13px;color:#6B7280;margin-top:8px">Avance del bulto: <strong style="color:#111">${pct} %</strong></div>`);
  const quienes = sigue ? ((_etapasHaciendo[bultoId] || {})[sigue.operacion_id] || []) : [];
  // Prendas con operaciones de detalle: arriba va la operación que sigue.
  const porOps = sigue ? _prodDetallePaso(bultoId, sigue, etapas) : null;
  const pasoEntero = sigue && porOps !== null ? `<button type="button" onclick="prodPasoSiguiente('${bultoId}','${sigue.operacion_id}')" style="display:block;width:100%;margin-bottom:10px;padding:12px;border:1px solid #16A34A;border-radius:10px;background:#fff;color:#166534;font-size:15px;font-weight:700;cursor:pointer">Dar por terminado todo «${_prodEsc(sigue.operacion_nombre)}» · pasar a ${_prodEsc(nombres[actual + 1])}</button>` : '';
  const medio = prodGuardados.has(bultoId) ? `
      <div style="text-align:center;font-size:19px;font-weight:700;margin:14px 0 2px;color:#6B7280">Este bulto está guardado</div>
      <button type="button" onclick="prodGuardarBulto('${bultoId}', false)" style="display:block;width:100%;margin-top:12px;padding:16px 10px;border:1px solid #9CA3AF;border-radius:16px;background:#fff;font-size:18px;font-weight:700;cursor:pointer">Sacar de guardado</button>` : sigue ? (porOps !== null ? porOps : `
      <div style="text-align:center;font-size:19px;font-weight:700;margin:14px 0 2px">Está en: ${_prodEsc(sigue.operacion_nombre)}</div>
      ${quienes.length ? `<div style="text-align:center;font-size:13px;color:#555">${_prodNombres(quienes.map(q => q.operaria_nombre))}</div>` : ''}
      <button type="button" id="paso-btn-${bultoId}" onclick="prodPasoSiguiente('${bultoId}','${sigue.operacion_id}')" style="display:block;width:100%;margin-top:12px;padding:18px 10px;border:0;border-radius:16px;background:${verde};color:#fff;cursor:pointer">
        <div style="font-size:22px;font-weight:700">Terminó ${_prodEsc(sigue.operacion_nombre)}</div>
        <div style="font-size:18px;margin-top:4px">pasar a ${_prodEsc(nombres[actual + 1])} →</div>
      </button>`) : `
      <div style="text-align:center;font-size:19px;font-weight:700;margin:14px 0 2px;color:${verde}">Ya pasó por todos los pasos</div>`;
  return `
    <div style="padding:10px 4px 4px">
      ${pasos}${medio}
      <details style="margin-top:12px;border:1px solid #9CA3AF;border-radius:12px;padding:10px;background:#fff">
        <summary style="cursor:pointer;font-size:14px;text-align:center;color:#374151">Opciones (paso entero · quién lo hizo · menos piezas · deshacer)</summary>
        <div style="margin-top:8px">${pasoEntero}${lista}</div>
      </details>
      <button type="button" onclick="abrirEscanerQR()" style="display:block;width:100%;margin-top:10px;padding:14px;border:1px solid #9CA3AF;border-radius:12px;background:#fff;color:${azul};font-size:17px;font-weight:700;cursor:pointer">Escanear otro bulto</button>
    </div>`;
}
// El botón grande: da por terminado el paso con todas las piezas del bulto. Si
// hay personas anotadas «en proceso» se guarda a su nombre; si no, sin nombre
// (el nombre se puede poner después en «Opciones»).
async function prodPasoSiguiente(bultoId, operacionId) {
  const btn = document.getElementById(`paso-btn-${bultoId}`);
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  const ya = (_etapasHaciendo[bultoId] || {})[operacionId] || [];
  const r = ya.length
    ? await prodTerminarEtapa(bultoId, operacionId)
    : await prodGuardarTerminado(bultoId, operacionId, [{ operaria_id: null, cantidad: _prodPiezasBulto(bultoId) }]);
  if (r === 'ok') _prodAvisoDeshacer(bultoId, operacionId);
  else if (r !== 'ultimo' && btn && btn.isConnected) { btn.disabled = false; btn.style.opacity = '1'; }
}
// Aviso de unos segundos con «Deshacer» después de avanzar un paso de un toque
// (un dedo rápido se equivoca). Deshacer borra lo anotado de ese paso.
let _prodAvisoT = null;
function _prodAvisoDeshacer(bultoId, operacionId, tambien = []) {
  const viejo = document.getElementById('prod-aviso-deshacer');
  if (viejo) viejo.remove();
  clearTimeout(_prodAvisoT);
  let paso = '';
  Object.values(prodPasosDe).forEach(l => l.forEach(x => { if (x.id === operacionId) paso = x.nombre; }));
  const b = produccionData.find(x => x.produccion_bulto_id === bultoId);
  const codigo = b ? String(b.codigo_bulto || '').split('-')[0] : '';
  const d = document.createElement('div');
  d.id = 'prod-aviso-deshacer';
  d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:84px;z-index:99998;background:#1F2937;color:#fff;border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:10px;box-shadow:0 6px 20px rgba(0,0,0,.3)';
  d.innerHTML = `<div style="flex:1;font-size:15px">Anotado${codigo ? ' · ' + _prodEsc(codigo) : ''}: terminó <strong>${_prodEsc(paso || 'el paso')}</strong></div>
    <button type="button" style="padding:10px 14px;border:0;border-radius:10px;background:#FBBF24;color:#111;font-size:15px;font-weight:700;cursor:pointer" onclick="prodDeshacerPaso('${bultoId}','${operacionId}','${(tambien || []).join(',')}')">Deshacer</button>`;
  document.body.appendChild(d);
  _prodAvisoT = setTimeout(() => { d.remove(); }, 8000);
}
async function prodDeshacerPaso(bultoId, operacionId, tambien = '') {
  const d = document.getElementById('prod-aviso-deshacer');
  if (d) d.remove();
  clearTimeout(_prodAvisoT);
  try {
    const ids = [...new Set([operacionId, ...String(tambien || '').split(',').filter(x => /^[0-9a-f-]{36}$/i.test(x))])];
    await supaFetch('produccion_registro_operacion','DELETE',null,`?produccion_bulto_id=eq.${bultoId}&operacion_id=in.(${ids.join(',')})&tipo=eq.normal`);
    await prodRecargarEnSuLugar(bultoId, prodSoloBulto === bultoId);
    showToast('Deshecho: se quitó lo que se acababa de anotar.', 'success', 3000);
  } catch (e) { alert('Error: ' + e.message); }
}

// El mismo botón en la lista de bultos: busca cuál paso sigue de verdad en ese
// bulto y lo da por terminado, sin desplegar la lista de operaciones.
async function prodPasoListo(bultoId) {
  const btn = document.getElementById(`paso-lista-${bultoId}`);
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
  try {
    const [etapas, asig] = await Promise.all([
      supaFetch('vw_bulto_etapas','GET',null, `?produccion_bulto_id=eq.${bultoId}&order=orden&limit=60`),
      supaFetch('vw_bulto_asignaciones','GET',null, `?produccion_bulto_id=eq.${bultoId}&limit=200`).catch(() => []),
    ]);
    const m = {};
    (asig || []).forEach(a => { (m[a.operacion_id] = m[a.operacion_id] || []).push(a); });
    _etapasHaciendo[bultoId] = m;
    _prodUltEtapas[bultoId] = etapas || [];   // lo recién leído: si no, se repetían pasos ya hechos
    const sigue = (etapas || []).find(e => !e.registro_id);
    if (!sigue) { await prodRecargarEnSuLugar(bultoId, false); return; }
    const ids = [...new Set((m[sigue.operacion_id] || []).map(a => a.operaria_id))];
    const total = _prodPiezasBulto(bultoId);
    const rep = _prodRepartir(total, ids);
    const partes = ids.length ? ids.map(id => ({ operaria_id: id, cantidad: rep[id] })) : [{ operaria_id: null, cantidad: total }];
    const r = await prodGuardarTerminado(bultoId, sigue.operacion_id, partes, false);
    if (r === 'ok') _prodAvisoDeshacer(bultoId, sigue.operacion_id);
    else if (r !== 'ultimo' && btn && btn.isConnected) { btn.disabled = false; btn.style.opacity = '1'; }
  } catch (e) {
    alert('Error: ' + e.message);
    if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
  }
}

// ── Anotar una operación ──────────────────────────────────────────────
// A la vista solo hay «En proceso» y «Terminado». Al tocar se despliega la
// lista de nombres con buscador; se puede marcar más de una persona. El
// reparto de piezas entre ellas queda escondido en «Opciones».
let _pick = null;   // { bultoId, operacionId, modo: 'haciendo'|'hecha', sel: [operaria_id], cant: {operaria_id: n} }
function _prodSinTilde(t) { return String(t || '').normalize('NFD').replace(/[^a-zA-Z0-9ñÑ ]/g, '').toLowerCase(); }
function _prodPiezasBulto(bultoId) {
  const b = produccionData.find(x => x.produccion_bulto_id === bultoId);
  return Number(b && (b.cantidad_final || b.cantidad_original)) || 0;
}
// Reparte las piezas del bulto en partes iguales (lo que sobra, a las primeras).
function _prodRepartir(total, ids) {
  const r = {};
  if (!ids.length) return r;
  const base = Math.floor(total / ids.length);
  let sobra = total - base * ids.length;
  ids.forEach(id => { r[id] = base + (sobra > 0 ? 1 : 0); if (sobra > 0) sobra--; });
  return r;
}
function prodCerrarPick() {
  if (_pick) {
    const c = document.getElementById(`pick-${_pick.bultoId}-${_pick.operacionId}`);
    if (c) c.innerHTML = '';
  }
  _pick = null;
}
function prodAbrirPick(bultoId, operacionId, modo) {
  const mismo = _pick && _pick.bultoId === bultoId && _pick.operacionId === operacionId && _pick.modo === modo;
  prodCerrarPick();
  if (mismo) return;                                   // segundo toque: se pliega
  const ya = ((_etapasHaciendo[bultoId] || {})[operacionId] || []).map(a => a.operaria_id);
  _pick = { bultoId, operacionId, modo, sel: [...new Set(ya)], cant: {} };
  _pick.cant = _prodRepartir(_prodPiezasBulto(bultoId), _pick.sel);
  _prodPintarPick('');
}
function _prodPintarPick(busca) {
  if (!_pick) return;
  const { bultoId, operacionId, modo, sel } = _pick;
  const caja = document.getElementById(`pick-${bultoId}-${operacionId}`);
  if (!caja) return;
  const activas = operariasCache.filter(operariaTrabajando);
  if (activas.length === 0) { caja.innerHTML = '<div class="text-muted" style="font-size:12px;margin-top:6px">No hay personas activas. Agréguelas en Operarias.</div>'; return; }
  const total = _prodPiezasBulto(bultoId);
  const nombreDe = id => (operariasCache.find(o => o.id === id) || {}).nombre || '?';
  const q = _prodSinTilde(busca).trim();
  const titulo = modo === 'hecha' ? '¿Quién la terminó?' : '¿Quién la está haciendo?';
  const suma = sel.reduce((a, id) => a + (Number(_pick.cant[id]) || 0), 0);
  const opciones = modo !== 'hecha' ? '' : `
      <details id="pick-op" style="margin-top:8px"${_pick.opAbierta ? ' open' : ''} ontoggle="if(_pick)_pick.opAbierta=this.open">
        <summary style="cursor:pointer;font-size:13px;color:#555">Opciones: piezas de cada persona</summary>
        <div style="margin-top:6px">
          ${sel.length ? sel.map(id => `
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:14px">
              <span style="flex:1">${escapeHtmlProd(nombreDe(id))}</span>
              <input type="number" min="0" value="${_pick.cant[id] ?? 0}" oninput="prodPickCant('${id}', this.value)" style="width:76px;padding:6px;font-size:15px"> pz
            </div>`).join('') : '<div class="text-muted" style="font-size:12px">Marque primero a la persona.</div>'}
          <div id="pick-suma" style="font-size:12px;color:${suma === total ? '#555' : '#B00'}">Suman ${suma} de ${total} piezas del bulto.</div>
        </div>
      </details>`;
  caja.innerHTML = `
    <div style="margin-top:6px;padding:8px;background:#fff;border:1px solid #cfe3cf;border-radius:8px">
      <div style="font-size:13px;font-weight:700;margin-bottom:6px">${titulo} <span class="text-muted" style="font-weight:400">(puede marcar más de una)</span></div>
      <input type="search" id="pick-busca" placeholder="Buscar nombre…" autocomplete="off" value="${escapeHtmlProd(busca || '')}" oninput="prodPickFiltrar(this.value)" style="width:100%;padding:8px;font-size:15px;margin-bottom:6px;box-sizing:border-box">
      <div id="pick-lista" style="max-height:230px;overflow-y:auto;border:1px solid #e3e3e3;border-radius:6px">
        ${activas.map(o => {
          const on = sel.includes(o.id);
          const ve = !q || _prodSinTilde(o.nombre).includes(q);
          return `<button type="button" class="pick-nombre" data-n="${escapeHtmlProd(_prodSinTilde(o.nombre))}" onclick="prodPickTocar('${o.id}')" style="display:${ve ? 'block' : 'none'};width:100%;text-align:left;padding:11px 10px;font-size:15px;background:${on ? '#E3F2FD' : '#fff'};font-weight:${on ? 700 : 400};border:0;border-bottom:1px solid #eee;cursor:pointer">${on ? '✓ ' : ''}${escapeHtmlProd(o.nombre)}</button>`;
        }).join('')}
        <div id="pick-nadie" class="text-muted" style="display:none;padding:10px;font-size:13px">Nadie con ese nombre.</div>
      </div>${opciones}
      <div style="display:flex;gap:6px;margin-top:8px">
        <button type="button" class="btn btn-ghost btn-sm" style="flex:1;padding:10px" onclick="prodCerrarPick()">Cerrar</button>
        <button type="button" id="pick-guardar" class="btn btn-primary btn-sm" style="flex:2;padding:10px" onclick="prodPickGuardar()">${modo === 'hecha' ? 'Guardar terminado' : 'Guardar en proceso'}</button>
      </div>
    </div>`;
  prodPickFiltrar(busca || '');
}
function prodPickFiltrar(texto) {
  const q = _prodSinTilde(texto).trim();
  let n = 0;
  document.querySelectorAll('#pick-lista .pick-nombre').forEach(b => {
    const ve = !q || b.dataset.n.includes(q);
    b.style.display = ve ? 'block' : 'none';
    if (ve) n++;
  });
  const v = document.getElementById('pick-nadie');
  if (v) v.style.display = n ? 'none' : 'block';
}
function prodPickTocar(operariaId) {
  if (!_pick) return;
  const i = _pick.sel.indexOf(operariaId);
  if (i >= 0) _pick.sel.splice(i, 1); else _pick.sel.push(operariaId);
  _pick.cant = _prodRepartir(_prodPiezasBulto(_pick.bultoId), _pick.sel);   // al cambiar la gente, se reparte parejo otra vez
  const busca = (document.getElementById('pick-busca') || {}).value || '';
  _prodPintarPick(busca);
}
function prodPickCant(operariaId, valor) {
  if (!_pick) return;
  _pick.cant[operariaId] = Math.max(0, parseInt(valor) || 0);
  const total = _prodPiezasBulto(_pick.bultoId);
  const suma = _pick.sel.reduce((a, id) => a + (Number(_pick.cant[id]) || 0), 0);
  const el = document.getElementById('pick-suma');
  if (el) { el.textContent = `Suman ${suma} de ${total} piezas del bulto.`; el.style.color = suma === total ? '#555' : '#B00'; }
}
async function prodPickGuardar() {
  if (!_pick) return;
  const { bultoId, operacionId, modo, sel } = _pick;
  if (modo === 'hecha') {
    if (!sel.length) { showToast('Marque quién la terminó.', 'error', 3000); return; }
    const partes = sel.map(id => ({ operaria_id: id, cantidad: Number(_pick.cant[id]) || 0 })).filter(x => x.cantidad > 0);
    if (!partes.length) { showToast('Ponga las piezas de cada persona.', 'error', 3000); return; }
    const total = _prodPiezasBulto(bultoId);
    const suma = partes.reduce((a, x) => a + x.cantidad, 0);
    if (suma !== total && !await confirmar(`Las piezas suman ${suma} y el bulto tiene ${total}. ¿Guardar así?`)) return;
    return prodGuardarTerminado(bultoId, operacionId, partes);
  }
  // En proceso: deja anotadas exactamente a las personas marcadas.
  const llave = bultoId + '|' + operacionId;
  if (_etapaGuardando.has(llave)) return;
  _etapaGuardando.add(llave);
  const btn = document.getElementById('pick-guardar');
  if (btn) btn.disabled = true;
  try {
    const ya = (_etapasHaciendo[bultoId] || {})[operacionId] || [];
    for (const a of ya) if (!sel.includes(a.operaria_id)) await _prodSoltarAsignacion(bultoId, a, 'cancelada');
    for (const id of sel) {
      if (ya.some(a => a.operaria_id === id)) continue;
      const [nueva] = await supaFetch('asignacion','POST',{
        operaria_id: id, operacion_id: operacionId,
        fecha_asignacion: hoyLocal(), estado: 'activa', observaciones: 'Desde la etiqueta del bulto',
      });
      await supaFetch('asignacion_bulto','POST',[{ asignacion_id: nueva.id, produccion_bulto_id: bultoId }]);
    }
    _pick = null;
    await prodRefrescarEtapas(bultoId);
    showToast(sel.length ? 'Anotado: en proceso.' : 'Quedó sin nadie anotado.', 'success', 2500);
  } catch(e) {
    alert('Error: ' + e.message);
    if (btn) btn.disabled = false;
  } finally {
    _etapaGuardando.delete(llave);
  }
}
// Quita de un bulto la marca de «en proceso» de una persona. Si esa asignación
// era solo de este bulto queda cerrada (no se borra).
async function _prodSoltarAsignacion(bultoId, a, estadoFinal) {
  await supaFetch('asignacion_bulto','DELETE',null,`?asignacion_id=eq.${a.asignacion_id}&produccion_bulto_id=eq.${bultoId}`);
  const resto = await supaFetch('asignacion_bulto','GET',null,`?asignacion_id=eq.${a.asignacion_id}&select=produccion_bulto_id&limit=1`);
  if (!resto || resto.length === 0) await supaUpdate('asignacion', a.asignacion_id, { estado: estadoFinal });
}
// «Terminado» de un toque: si ya hay gente anotada en proceso se guarda con
// ellas (piezas repartidas parejo); si no hay nadie, pregunta quién la terminó.
// Marca como hechas todas las operaciones anteriores a la elegida (o todas, si no se elige ninguna).
// Van a nombre de «Conteo (estimado)», sin operaria: no generan pago. Se deshacen una por una con ↶.
async function prodVaEn(bultoId, operacionId) {
  const etapas = _prodUltEtapas[bultoId] || [];
  const hasta = operacionId ? etapas.find(e => e.operacion_id === operacionId) : null;
  const marcar = etapas.filter(e => !e.registro_id && (!hasta || e.orden < hasta.orden));
  if (!marcar.length) return;
  const txt = hasta ? `¿Va en «${hasta.operacion_nombre}»?` : '¿Ya está todo terminado?';
  if (!(await confirmar(`${txt} Lo de antes queda hecho.`))) return;
  const n = _prodPiezasBulto(bultoId);
  try {
    await supaFetch('produccion_registro_operacion', 'POST', marcar.map(e => ({
      produccion_bulto_id: bultoId, operacion_id: e.operacion_id, operaria: 'Conteo (estimado)',
      fecha: hoyLocal(), cantidad_realizada: n, tipo: 'normal',
      observaciones: 'Marcado con «¿En qué paso va?» al escanear; sin nombre ni pago',
    })));
    showToast(hasta ? `Va en ${hasta.operacion_nombre}` : 'Todo marcado como terminado', 'success', 5000);
    await prodRecargarEnSuLugar(bultoId, true);
  } catch (e) { showToast('No se guardó: ' + (e.message || e), 'error', 8000); }
}
async function prodTerminarEtapa(bultoId, operacionId) {
  const ya = ((_etapasHaciendo[bultoId] || {})[operacionId] || []).map(a => a.operaria_id);
  const ids = [...new Set(ya)];
  if (!ids.length) return prodAbrirPick(bultoId, operacionId, 'hecha');
  prodCerrarPick();
  const rep = _prodRepartir(_prodPiezasBulto(bultoId), ids);
  return prodGuardarTerminado(bultoId, operacionId, ids.map(id => ({ operaria_id: id, cantidad: rep[id] })));
}
async function prodGuardarTerminado(bultoId, operacionId, partes, abrir = true, sinAntes = false) {
  const llave = bultoId + '|' + operacionId;
  if (_etapaGuardando.has(llave)) return;
  _etapaGuardando.add(llave);
  try {
    // v3.132 (Javier, 23-dic): si se termina un paso de más adelante, los de antes quedan hechos solos
    // (a nombre de «Conteo (estimado)», sin operaria: no generan pago).
    const _et = _prodUltEtapas[bultoId] || [], _esta = _et.find(e => e.operacion_id === operacionId);
    const _antes = _esta && !sinAntes ? _et.filter(e => !e.registro_id && e.orden < _esta.orden) : [];
    const _n = _antes.length ? _prodPiezasBulto(bultoId) : 0;
    await supaFetch('produccion_registro_operacion','POST', [
      ..._antes.map(e => ({
        produccion_bulto_id: bultoId, operacion_id: e.operacion_id, operaria_id: null, operaria: 'Conteo (estimado)',
        fecha: hoyLocal(), cantidad_realizada: _n, tipo: 'normal',
        observaciones: 'Se terminó un paso de más adelante; este quedó hecho solo, sin nombre ni pago',
      })),
      ...partes.map(x => ({
        produccion_bulto_id: bultoId, operacion_id: operacionId, operaria_id: x.operaria_id, operaria: null,
        fecha: hoyLocal(), cantidad_realizada: x.cantidad, tipo: 'normal', observaciones: null,
      }))]);
    for (const a of ((_etapasHaciendo[bultoId] || {})[operacionId] || [])) {
      try { await _prodSoltarAsignacion(bultoId, a, 'completada'); } catch (_) {}
    }
    _pick = null;
    await prodRecargarEnSuLugar(bultoId, abrir);
    // Era la última operación: el bulto pasa a bodega igual que con «Terminar».
    const b2 = produccionData.find(b => b.produccion_bulto_id === bultoId);
    if (b2 && b2.estado_manual !== 'terminado' && b2.total_etapas > 0 && b2.etapas_hechas >= b2.total_etapas) {
      showToast('Operaciones completas. Falta decir cuántas piezas salieron para pasarlo a bodega.', 'success', 5000);
      await terminarBulto(bultoId, b2.cantidad_original);
      return 'ultimo';
    }
    return 'ok';
  } catch(e) {
    alert('Error: ' + e.message);
  } finally {
    _etapaGuardando.delete(llave);
  }
}
// Deshacer una operación terminada: borra lo anotado de todas las personas.
async function prodDeshacerEtapa(bultoId, operacionId) {
  if (!await confirmar('¿Deshacer esta operación? Se borra lo anotado como terminado.')) return;
  try {
    await supaFetch('produccion_registro_operacion','DELETE',null,`?produccion_bulto_id=eq.${bultoId}&operacion_id=eq.${operacionId}&tipo=eq.normal`);
    await prodRecargarEnSuLugar(bultoId);
  } catch(e) {
    alert('Error: ' + e.message);
  }
}
// Compatibilidad: el botón viejo «Hecha» abre la lista para decir quién la terminó.
function marcarEtapaRapida(bultoId, operacionId) { return prodAbrirPick(bultoId, operacionId, 'hecha'); }
function escapeHtmlProd(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Recarga la lista de Producción y deja abierto el mismo bulto, en el mismo
// punto de la pantalla (antes cada toque mandaba la pantalla hasta arriba).
async function prodRecargarEnSuLugar(bultoId, abrir = true) {
  const fila = () => document.getElementById(`bulto-row-${bultoId}`);
  const antes = fila();
  const topAntes = antes ? antes.getBoundingClientRect().top : null;
  await cargarProduccion();
  // la lista se rehízo: reabrir las operaciones del bulto (si no se abrieron ya solas)
  const et = document.getElementById(`etapas-${bultoId}`);
  if (abrir && (!et || et.style.display !== 'block')) await toggleEtapasBulto(bultoId);
  const ahora = fila();
  if (ahora && topAntes !== null) window.scrollBy(0, ahora.getBoundingClientRect().top - topAntes);
  if (typeof kaFichaAbierta === 'function' && kaFichaAbierta(bultoId)) await kaAbrirBulto(bultoId);
}
const _etapaGuardando = new Set();   // operaciones que se están guardando (evita el doble toque)
async function guardarEtapaRapida(bultoId, operacionId, operariaId) {
  const llave = bultoId + '|' + operacionId;
  if (_etapaGuardando.has(llave)) return;
  _etapaGuardando.add(llave);
  const caja = document.getElementById(`pick-${bultoId}-${operacionId}`);
  if (caja) caja.querySelectorAll('button').forEach(x => { x.disabled = true; });
  const bulto = produccionData.find(b => b.produccion_bulto_id === bultoId);
  const inp = document.getElementById(`pickc-${bultoId}-${operacionId}`);
  const cantidad = parseInt(inp && inp.value) || bulto?.cantidad_original || 0;
  const operaria = { id: operariaId };
  try {
    await supaFetch('produccion_registro_operacion','POST',{
      produccion_bulto_id: bultoId,
      operacion_id: operacionId,
      operaria_id: operaria.id,
      fecha: hoyLocal(),
      cantidad_realizada: cantidad,
      tipo: 'normal',
    });
    // Refrescar etapas y dashboard, sin perder el lugar en la pantalla
    await prodRecargarEnSuLugar(bultoId);
    // Era la última operación: el bulto pasa a bodega igual que con «Terminar».
    const b2 = produccionData.find(b => b.produccion_bulto_id === bultoId);
    if (b2 && b2.estado_manual !== 'terminado' && b2.total_etapas > 0 && b2.etapas_hechas >= b2.total_etapas) {
      showToast('Operaciones completas. Falta decir cuántas piezas salieron para pasarlo a bodega.', 'success', 5000);
      await terminarBulto(bultoId, b2.cantidad_original);
    }
  } catch(e) {
    alert('Error: ' + e.message);
    if (caja) caja.querySelectorAll('button').forEach(x => { x.disabled = false; });
  } finally {
    _etapaGuardando.delete(llave);
  }
}

async function desmarcarEtapa(registroId, bultoId) {
  if (!await confirmar('¿Deshacer esta etapa? Se elimina el registro de captura.')) return;
  try {
    await supaFetch('produccion_registro_operacion','DELETE',null,`?id=eq.${registroId}`);
    await prodRecargarEnSuLugar(bultoId);
  } catch(e) {
    alert('Error: ' + e.message);
  }
}

// ══ DIVIDIR ══════════════════════════════════════════════════════════
async function abrirDividir(produccionBultoId, cantidadActual, codigoBulto) {
  const cantStr = await pedirTexto(
    `Dividir el bulto ${String(codigoBulto || '').split('-')[0]} (trae ${cantidadActual})\n\n¿Cuántas prendas se apartan en otro bulto?\nLas demás se quedan en este, con su misma etiqueta.`,
    Math.floor(cantidadActual / 2)
  );
  if (cantStr === null) return;
  const piezasAPartir = parseInt(cantStr);
  if (!piezasAPartir || piezasAPartir <= 0 || piezasAPartir >= cantidadActual) {
    alert(`Se pueden apartar de 1 a ${cantidadActual - 1}.`);
    return;
  }

  const porQue = await pedirTexto('¿Por qué se divide? Puede dejarlo vacío.');
  if (porQue === null) return;                     // «Cancelar» cancela: el bulto no se divide
  const motivo = String(porQue).trim() || null;

  try {
    // Todo o nada en la base (función dividir_bulto): cambia la cantidad del
    // original, crea el derivado y reparte entre los dos las operaciones ya
    // marcadas, en proporción a las piezas.
    const original = produccionData.find(x => x.produccion_bulto_id === produccionBultoId);
    if (!original) throw new Error('No se encontró el bulto original');
    const cantidadOriginalNueva = original.cantidad_original - piezasAPartir;
    const sufijoNuevo = await supaFetch('rpc/dividir_bulto', 'POST', { p_id: produccionBultoId, p_piezas: piezasAPartir, p_motivo: motivo });

    alert(`✅ Dividido: ${cantidadOriginalNueva} + ${piezasAPartir} piezas (derivado${sufijoNuevo})${(original.etapas_hechas || 0) > 0 ? '\n\nLas operaciones ya marcadas se repartieron entre los dos bultos.' : ''}`);
    await cargarProduccion(); // recargar desde BD porque cambió estructura
  } catch(e) {
    alert('Error al dividir: ' + e.message);
  }
}

// ══ UNIR ═════════════════════════════════════════════════════════════
async function abrirUnir(produccionBultoId, tallaKeySalida, codigoBulto) {
  // Buscar otros bultos con misma KEY, no terminados, no fusionados, no este mismo
  // Solo se unen bultos sin terminar y SIN operaciones marcadas: al unir no
  // se puede saber qué piezas llevan qué trabajo, y un bulto terminado ya
  // está en bodega (unirlo lo contaría dos veces).
  const principal = produccionData.find(b => b.produccion_bulto_id === produccionBultoId);
  if (principal && (Number(principal.etapas_hechas) || 0) > 0) {
    alert('Este bulto ya tiene operaciones marcadas: no se le pueden unir otros.\n\nSi hace falta juntarlos, primero deshaga esas operaciones (↶).');
    return;
  }
  const mismos = produccionData.filter(b =>
    b.talla_key_salida === tallaKeySalida &&
    b.produccion_bulto_id &&
    b.produccion_bulto_id !== produccionBultoId &&
    b.estado_manual !== 'terminado'
  );
  const candidatos = mismos.filter(b => !((Number(b.etapas_hechas) || 0) > 0));

  if (candidatos.length === 0) {
    alert(mismos.length
      ? `Los otros bultos de ${tallaKeySalida} ya tienen operaciones marcadas: no se pueden unir.`
      : `No hay otros bultos pendientes de la talla ${tallaKeySalida} para unir.`);
    return;
  }

  // Abrir mini-modal con lista
  miniModalContext = { tipo: 'unirBultos', principalId: produccionBultoId, principalCodigo: codigoBulto, candidatos };
  document.getElementById('mm-title').textContent = `Unir bultos a ${codigoBulto}`;
  const body = document.getElementById('mm-body');
  body.innerHTML = `
    <div class="text-muted" style="margin-bottom:10px;font-size:12px">
      Elija uno o más bultos de la talla <strong>${tallaKeySalida}</strong> para unirlos a <strong>${codigoBulto}</strong>.
      Los fusionados pasan a formar parte del principal.
    </div>
    <div style="max-height:300px;overflow-y:auto">
      ${candidatos.map(c => `
        <label style="display:flex;align-items:center;gap:8px;padding:8px;border:1px solid var(--borde);border-radius:6px;margin-bottom:4px;cursor:pointer">
          <input type="checkbox" data-unir-id="${c.produccion_bulto_id}" data-unir-cant="${c.cantidad_original}">
          <div style="flex:1">
            <div style="font-family:monospace;font-weight:700;color:var(--azul)">${c.codigo_bulto}</div>
            <div style="font-size:11px;color:#666">${c.cantidad_original} pz · Corte ${c.letra_corte||'?'} · ${c.codigo_corte}</div>
          </div>
        </label>
      `).join('')}
    </div>
  `;
  document.getElementById('mm-ok').textContent = 'Unir seleccionados';
  document.getElementById('mini-modal').classList.add('active');
}

async function ejecutarUnion() {
  const ctx = miniModalContext;
  if (!ctx || ctx.tipo !== 'unirBultos') return;

  const seleccionados = Array.from(document.querySelectorAll('[data-unir-id]:checked'))
    .map(el => ({ id: el.dataset.unirId, cant: parseInt(el.dataset.unirCant) || 0 }));

  if (seleccionados.length === 0) {
    alert('Elija al menos un bulto para unir.');
    return;
  }

  // Confirmar
  const totalSumar = seleccionados.reduce((s, x) => s + x.cant, 0);
  const principal = produccionData.find(x => x.produccion_bulto_id === ctx.principalId);
  const nuevaCantidad = (principal?.cantidad_original || 0) + totalSumar;
  
  if (!await confirmar(`Unir ${seleccionados.length} bulto(s) a ${ctx.principalCodigo}.\n\nEl principal pasa de ${principal?.cantidad_original} → ${nuevaCantidad} piezas.\n\n¿Continuar?`)) return;

  try {
    // 1. Actualizar cantidad del principal
    await supaUpdate('produccion_bulto', ctx.principalId, {
      cantidad_ajustada: nuevaCantidad,
      actualizado_en: new Date().toISOString(),
    });

    // 2. Marcar los otros como unidos al principal
    for (const sel of seleccionados) {
      await supaUpdate('produccion_bulto', sel.id, {
        unido_a_id: ctx.principalId,
        actualizado_en: new Date().toISOString(),
      });
    }

    cerrarMiniModal();
    alert(`✅ ${seleccionados.length} bulto(s) unido(s). Total: ${nuevaCantidad} piezas en ${ctx.principalCodigo}.`);
    await cargarProduccion();
  } catch(e) {
    alert('Error al unir: ' + e.message);
  }
}

// ══════════════════════════════════════════════════════════════════════
// PRODUCCIÓN FASE 2: sub-pestañas, captura, operarias
// ══════════════════════════════════════════════════════════════════════
let operariasCache = [];
let operacionesCache = {}; // cod_prenda -> [operaciones]
let registrosHoyCache = [];
let progresoCache = {}; // produccion_bulto_id -> { total, registradas }
let asignacionesPorBulto = {}; // produccion_bulto_id -> [{ operaria_nombre, operacion_nombre }, ...]

// Features opt-in: se activan desde Config
// 18-nov-2026 (Javier): Fase 2 (avance por operación) ENCENDIDA para todos por defecto.
// Solo se apaga si alguien la apaga a propósito en Ajustes (clave nueva «fase2_apagada»).
let FASE2_ACTIVA = (() => { try { return localStorage.getItem('fase2_apagada') !== '1'; } catch (_) { return true; } })();
let FASE3_ACTIVA = localStorage.getItem('fase3_activa') === 'true';

function switchSubProd(sub) {
  ['dashboard','asignaciones','captura','plan','operarias','grupos'].forEach(s => {
    const el = document.getElementById(`prod-sub-${s}-view`);
    if (el) el.style.display = (s===sub) ? 'block' : 'none';
    const btn = document.getElementById(`prod-sub-${s}`);
    if (btn) {
      // toggle (no className =): el botón puede llevar .oculto-2026
      btn.classList.toggle('btn-primary', s === sub);
      btn.classList.toggle('btn-ghost', s !== sub);
      btn.style.flex = '1';
    }
  });
  if (sub === 'dashboard') cargarProduccion();
  if (sub === 'asignaciones' && typeof initAsignaciones === 'function') initAsignaciones();
  if (sub === 'captura') initCaptura();
  if (sub === 'plan') initPlanProduccion();
  if (sub === 'operarias') cargarOperarias();
  if (sub === 'grupos' && typeof initGrupos === 'function') initGrupos();
}

// ─── Operarias: ver operarias.js ───

// Solo las que están trabajando (no candidatas, descartadas, retiradas ni las
// que no vinieron). Si la fila no trae `estado`, se usa `activo`.
function operariaTrabajando(o) {
  if (!o) return false;
  return o.estado ? o.estado === 'trabajando' : !!o.activo;
}

// ─── Captura ──────────────────────────────────────────────────────
async function initCaptura() {
  // Fecha de hoy
  const hoy = hoyLocal();
  document.getElementById('cap-fecha').value = hoy;
  document.getElementById('lote-fecha').value = hoy;
  document.getElementById('cap-piezas').value = '';
  document.getElementById('cap-observaciones').value = '';
  document.getElementById('cap-tipo').value = 'normal';

  // Cargar operarias activas
  if (operariasCache.length === 0) {
    operariasCache = await supaFetch('operaria','GET',null,'?order=nombre&limit=100');
  }
  const optsOp = '<option value="">— Elegir operaria —</option>' +
    operariasCache.filter(operariaTrabajando).map(o => `<option value="${o.id}">${o.nombre}</option>`).join('');
  document.getElementById('cap-operaria').innerHTML = optsOp;
  document.getElementById('lote-operaria').innerHTML = optsOp;

  // Cargar bultos
  if (!produccionData || produccionData.length === 0) {
    produccionData = await supaFetch('vw_produccion_estado','GET',null,
      '?select=salida_id,produccion_bulto_id,tendido_id,codigo_corte,letra_corte,fecha_corte,numero_rollo,letra_talla,talla_key_salida,talla_key_corte,anulado,observaciones,cod_prenda,cantidad_original,cantidad_final,sufijo_division,estado_manual,total_etapas,etapas_hechas,fecha_terminado,codigo_bulto&limit=2000');
    produccionData = filtrarCortesVigentes(produccionData, 'fecha_corte');
  }
  const selBulto = document.getElementById('cap-bulto');
  const bultosDisponibles = produccionData.filter(b => b.estado_manual !== 'terminado' && b.produccion_bulto_id);
  selBulto.innerHTML = '<option value="">— Elegir bulto —</option>' +
    bultosDisponibles.map(b => `<option value="${b.produccion_bulto_id}" data-prenda="${b.cod_prenda||''}" data-cant="${b.cantidad_original}">${b.codigo_bulto} (${b.cantidad_original}pz · ${b.letra_corte||'?'})</option>`).join('');

  // Cargar operaciones
  if (Object.keys(operacionesCache).length === 0) {
    const ops = await supaFetch('produccion_operacion','GET',null,'?activo=eq.true&order=cod_prenda,orden&limit=200');
    ops.forEach(o => {
      if (!operacionesCache[o.cod_prenda]) operacionesCache[o.cod_prenda] = [];
      operacionesCache[o.cod_prenda].push(o);
    });
  }

  // Filtros del modo lote
  actualizarFiltrosLote();

  // Registros del día y resumen
  await cargarRegistrosHoy();
}

function cambiarModoCap(modo) {
  document.getElementById('cap-modo-rapido').style.display = (modo === 'rapido') ? 'block' : 'none';
  document.getElementById('cap-modo-lote').style.display = (modo === 'lote') ? 'block' : 'none';
}

function actualizarFiltrosLote() {
  // Cortes
  const cortes = new Map();
  produccionData.forEach(b => {
    if (b.estado_manual === 'terminado' || !b.produccion_bulto_id) return;
    const k = b.codigo_corte + '||' + (b.letra_corte||'');
    cortes.set(k, `${b.letra_corte||'?'} · ${b.codigo_corte}`);
  });
  const selC = document.getElementById('lote-corte');
  selC.innerHTML = '<option value="">— Todos —</option>' + 
    [...cortes.entries()].sort((a,b)=>a[1].localeCompare(b[1])).map(([k,l]) => `<option value="${k}">Corte ${l}</option>`).join('');

  // Prendas
  const prendas = new Set();
  produccionData.forEach(b => { if (b.cod_prenda && b.estado_manual !== 'terminado') prendas.add(b.cod_prenda); });
  const selP = document.getElementById('lote-prenda');
  selP.innerHTML = '<option value="">— Todas —</option>' +
    [...prendas].sort().map(p => `<option value="${p}">${CATALOGO[p]?.nombre || p}</option>`).join('');

  // Operaciones (al inicio todas)
  llenarOperacionesLote();
}

function llenarOperacionesLote() {
  // Operaciones disponibles según la prenda elegida
  const prenda = document.getElementById('lote-prenda').value;
  const sel = document.getElementById('lote-operacion');
  let html = '<option value="">— Elegir operación —</option>';
  if (prenda && operacionesCache[prenda]) {
    html += operacionesCache[prenda].map(o => `<option value="${o.id}">${o.orden}. ${o.nombre}</option>`).join('');
  } else {
    // Mostrar todas agrupadas por prenda
    for (const cod in operacionesCache) {
      const nombrePrenda = CATALOGO[cod]?.nombre || cod;
      html += `<optgroup label="${nombrePrenda}">`;
      html += operacionesCache[cod].map(o => `<option value="${o.id}" data-prenda="${cod}">${o.orden}. ${o.nombre}</option>`).join('');
      html += `</optgroup>`;
    }
  }
  sel.innerHTML = html;
}

function refrescarBultosLote() {
  // llenarOperacionesLote rehace la lista: se conserva la operación elegida
  // (antes se borraba y nunca aparecían los bultos).
  const opAntes = document.getElementById('lote-operacion').value;
  llenarOperacionesLote();
  if (opAntes) {
    const selOpPrev = document.getElementById('lote-operacion');
    if ([...selOpPrev.options].some(o => o.value === opAntes)) selOpPrev.value = opAntes;
  }
  const selCorte = document.getElementById('lote-corte').value;
  const selPrenda = document.getElementById('lote-prenda').value;
  const selOpEl = document.getElementById('lote-operacion');
  const selOp = selOpEl.value;
  const selOpData = selOpEl.selectedOptions[0]?.dataset?.prenda;
  const prendaEfectiva = selPrenda || selOpData;

  const cont = document.getElementById('lote-bultos-lista');
  if (!selOp) {
    cont.innerHTML = '<div class="text-muted" style="font-size:12px">Elija operación primero...</div>';
    document.getElementById('lote-cuenta').textContent = '';
    return;
  }

  // Filtrar bultos candidatos
  let candidatos = produccionData.filter(b => 
    b.estado_manual !== 'terminado' && 
    b.produccion_bulto_id
  );
  if (selCorte) {
    candidatos = candidatos.filter(b => (b.codigo_corte + '||' + (b.letra_corte||'')) === selCorte);
  }
  if (prendaEfectiva) {
    candidatos = candidatos.filter(b => b.cod_prenda === prendaEfectiva);
  }

  if (candidatos.length === 0) {
    cont.innerHTML = '<div class="text-muted" style="font-size:12px">No hay bultos con esos filtros.</div>';
    document.getElementById('lote-cuenta').textContent = '';
    return;
  }

  cont.innerHTML = candidatos.map(b => `
    <label style="display:flex;align-items:center;gap:8px;padding:6px;border-bottom:1px solid #F0F0F0;cursor:pointer">
      <input type="checkbox" class="lote-check" data-bulto-id="${b.produccion_bulto_id}" data-cantidad="${b.cantidad_original}" onchange="actualizarCuentaLote()" checked>
      <div style="flex:1;font-size:12px">
        <div style="font-family:monospace;font-weight:700;color:var(--azul)">${b.codigo_bulto}</div>
        <div style="color:#666">${b.cantidad_original}pz · ${CATALOGO[b.cod_prenda]?.nombre || '?'}</div>
      </div>
    </label>
  `).join('');
  actualizarCuentaLote();
}

function actualizarCuentaLote() {
  const marcados = document.querySelectorAll('.lote-check:checked');
  const totalPiezas = Array.from(marcados).reduce((s, el) => s + (parseInt(el.dataset.cantidad) || 0), 0);
  const cuentaEl = document.getElementById('lote-cuenta');
  if (cuentaEl) cuentaEl.textContent = marcados.length > 0 ? `· ${marcados.length} bulto(s), ${totalPiezas}pz` : '';
}

async function guardarLote() {
  const operariaId = document.getElementById('lote-operaria').value;
  const fecha = document.getElementById('lote-fecha').value;
  const operacionId = document.getElementById('lote-operacion').value;
  const marcados = Array.from(document.querySelectorAll('.lote-check:checked'));

  if (!operariaId) { alert('Elija operaria'); return; }
  if (!fecha) { alert('Elija fecha'); return; }
  if (!operacionId) { alert('Elija operación'); return; }
  if (marcados.length === 0) { alert('Marque al menos un bulto'); return; }

  if (!await confirmar(`Guardar ${marcados.length} registro(s) como hechos hoy?\n\nSe registrará la misma operación para todos los bultos seleccionados.`)) return;

  let ok = 0, err = 0;
  for (const el of marcados) {
    try {
      await supaFetch('produccion_registro_operacion','POST',{
        produccion_bulto_id: el.dataset.bultoId,
        operacion_id: operacionId,
        operaria_id: operariaId,
        fecha,
        cantidad_realizada: parseInt(el.dataset.cantidad) || 0,
        tipo: 'normal',
      });
      ok++;
    } catch(e) { err++; console.warn(e); }
  }
  alert(`✅ Lote guardado: ${ok} registro(s)${err>0?` (${err} con error)`:''}`);
  await cargarRegistrosHoy();
  await cargarProduccion(); // refrescar dashboard
}

function onBultoCapChange() {
  const sel = document.getElementById('cap-bulto');
  const prenda = sel.selectedOptions[0]?.dataset?.prenda;
  const selOp = document.getElementById('cap-operacion');
  if (!prenda || !operacionesCache[prenda]) {
    selOp.innerHTML = '<option value="">— Elija un bulto primero —</option>';
    return;
  }
  // Pre-llenar piezas con la cantidad del bulto
  const bultoId = sel.value;
  const bulto = produccionData.find(b => b.produccion_bulto_id === bultoId);
  if (bulto) {
    document.getElementById('cap-piezas').value = bulto.cantidad_original;
  }
  // Listar operaciones de la prenda
  selOp.innerHTML = '<option value="">— Elegir operación —</option>' +
    operacionesCache[prenda].map(o => `<option value="${o.id}">${o.orden}. ${o.nombre}</option>`).join('');
}

let _capGuardando = false;
async function guardarCaptura() {
  if (_capGuardando) return;                     // dos toques seguidos guardaban el registro dos veces
  const operariaId = document.getElementById('cap-operaria').value;
  const fecha = document.getElementById('cap-fecha').value;
  const bultoId = document.getElementById('cap-bulto').value;
  const operacionId = document.getElementById('cap-operacion').value;
  const piezas = parseInt(document.getElementById('cap-piezas').value) || 0;
  const tipo = document.getElementById('cap-tipo').value || 'normal';
  const observaciones = document.getElementById('cap-observaciones').value.trim() || null;

  if (!operariaId) { alert('Elija una operaria'); return; }
  if (!fecha) { alert('Elija una fecha'); return; }
  if (!bultoId) { alert('Elija un bulto'); return; }
  if (!operacionId) { alert('Elija una operación'); return; }
  if (piezas <= 0) { alert('Falta la cantidad'); return; }

  _capGuardando = true;
  try {
    await supaFetch('produccion_registro_operacion','POST',{
      produccion_bulto_id: bultoId,
      operacion_id: operacionId,
      operaria_id: operariaId,
      fecha,
      cantidad_realizada: piezas,
      tipo,
      observaciones,
    });
    document.getElementById('cap-bulto').value = '';
    document.getElementById('cap-operacion').innerHTML = '<option value="">— Elija un bulto primero —</option>';
    document.getElementById('cap-piezas').value = '';
    document.getElementById('cap-observaciones').value = '';
    document.getElementById('cap-tipo').value = 'normal';
    await cargarRegistrosHoy();
    await cargarProduccion(); // refrescar progreso de bultos
    mostrarAlerta('produccion','success','✅ Registro guardado.');
  } catch(e) {
    alert('Error: ' + e.message);
  } finally {
    _capGuardando = false;
  }
}

async function cargarRegistrosHoy() {
  const fecha = document.getElementById('cap-fecha').value || hoyLocal();
  try {
    registrosHoyCache = await supaFetch('produccion_registro_operacion','GET',null,
      `?fecha=eq.${fecha}&order=creado_en.desc&limit=200`);
    renderResumenHoy();
    renderRegistrosHoy();
  } catch(e) {
    console.error('Error cargando registros:', e);
  }
}

function renderResumenHoy() {
  const cont = document.getElementById('cap-resumen-hoy');
  if (!cont) return;
  const fecha = document.getElementById('cap-fecha').value || hoyLocal();
  const registros = registrosHoyCache || [];
  // Agrupar por operaria
  const porOperaria = {};
  let piezasTotal = 0;
  registros.forEach(r => {
    const op = operariasCache.find(o => o.id === r.operaria_id);
    const nom = op ? op.nombre : '?';
    if (!porOperaria[nom]) porOperaria[nom] = { registros: 0, piezas: 0 };
    porOperaria[nom].registros++;
    porOperaria[nom].piezas += r.cantidad_realizada || 0;
    piezasTotal += r.cantidad_realizada || 0;
  });
  if (registros.length === 0) {
    cont.innerHTML = `Sin registros del ${fecha}. Empiece capturando abajo.`;
    return;
  }
  const resumen = Object.entries(porOperaria)
    .sort((a,b) => b[1].piezas - a[1].piezas)
    .map(([nom, r]) => `<strong>${nom}</strong>: ${r.piezas}pz`)
    .join(' · ');
  cont.innerHTML = `
    <div><strong>${registros.length}</strong> registro(s) · <strong>${piezasTotal}</strong> pz total</div>
    <div style="margin-top:4px;font-size:12px">${resumen}</div>
  `;
}

function renderRegistrosHoy() {
  const cont = document.getElementById('cap-registros');
  if (!cont) return;
  if (registrosHoyCache.length === 0) {
    cont.innerHTML = '<div class="text-muted" style="font-size:12px">Sin registros todavía hoy.</div>';
    return;
  }
  // Enriquecer con nombres
  cont.innerHTML = registrosHoyCache.map(r => {
    const op = operariasCache.find(o => o.id === r.operaria_id);
    const opName = op ? op.nombre : '?';
    // Buscar operación
    let operacionName = '?';
    for (const cod in operacionesCache) {
      const found = operacionesCache[cod].find(x => x.id === r.operacion_id);
      if (found) { operacionName = found.nombre; break; }
    }
    // Buscar bulto
    const bulto = produccionData.find(b => b.produccion_bulto_id === r.produccion_bulto_id);
    const bultoCode = bulto ? bulto.codigo_bulto : '?';

    return `
      <div style="padding:8px;border:1px solid var(--borde);border-radius:6px;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center">
        <div style="flex:1;min-width:0">
          <div style="font-size:13px"><strong>${opName}</strong> · ${operacionName}</div>
          <div style="font-size:11px;color:#666;font-family:monospace">${bultoCode} · ${r.cantidad_realizada}pz</div>
          ${r.observaciones?`<div style="font-size:11px;color:#856404"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-alerta"/></svg> ${r.observaciones}</div>`:''}
        </div>
        <button class="btn-mini btn-mini-danger" onclick="eliminarRegistro2('${r.id}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-basura"/></svg></button>
      </div>
    `;
  }).join('');
}

async function eliminarRegistro2(id) {
  if (!await confirmar('¿Eliminar este registro?')) return;
  try {
    await supaFetch('produccion_registro_operacion','DELETE',null,`?id=eq.${id}`);
    await cargarRegistrosHoy();
  } catch(e) {
    alert('Error: ' + e.message);
  }
}

// ─── Progreso (barras en dashboard) ───────────────────────────────
async function cargarProgreso() {
  try {
    const progr = await supaFetch('vw_produccion_progreso','GET',null,'?limit=3000');
    progresoCache = {};
    progr.forEach(p => {
      progresoCache[p.produccion_bulto_id] = {
        total: p.total_operaciones || 0,
        hechas: p.operaciones_registradas || 0,
      };
    });
  } catch(e) {
    console.warn('Sin progreso (vista vw_produccion_progreso):', e.message);
  }
}

async function cargarAsignacionesPorBulto() {
  try {
    const data = await supaFetch('vw_bulto_asignaciones','GET',null,'?limit=3000');
    asignacionesPorBulto = {};
    data.forEach(a => {
      const k = a.produccion_bulto_id;
      if (!asignacionesPorBulto[k]) asignacionesPorBulto[k] = [];
      asignacionesPorBulto[k].push({
        operaria_nombre: a.operaria_nombre,
        operacion_nombre: a.operacion_nombre,
      });
    });
  } catch(e) {
    console.warn('Sin asignaciones (vista vw_bulto_asignaciones):', e.message);
    asignacionesPorBulto = {};
  }
}

// ══════════════════════════════════════════════════════════════════════
// CONFIG

// Versiones debounced para handlers oninput/onchange que disparan
// fetch en cascada (refrescarBultosLote, cargarRegistrosHoy).
const refrescarBultosLoteDeb = debounce(refrescarBultosLote, 300);
const cargarRegistrosHoyDeb = debounce(cargarRegistrosHoy, 300);

// Actualiza el label del summary <details> de filtros extras según
// los valores actuales de corte/prenda. Muestra badge con count si hay
// filtros aplicados. Y mantiene el panel abierto si el usuario tiene
// algo filtrado, así no se olvida que está restringido.
function _prodActualizarLabelExtras() {
  const lbl = document.getElementById('prod-filtros-extras-label');
  const det = document.getElementById('prod-filtros-extras');
  if (!lbl || !det) return;
  const corteEl = document.getElementById('prod-filtro-corte');
  const prendaEl = document.getElementById('prod-filtro-prenda');
  const corte = corteEl && corteEl.value;
  const prenda = prendaEl && prendaEl.value;
  const partes = [];
  if (corte) {
    const opt = corteEl.querySelector(`option[value="${CSS.escape(corte)}"]`);
    partes.push(`corte ${opt ? opt.textContent.trim() : corte}`);
  }
  if (prenda) partes.push(`prenda ${prenda}`);
  if (partes.length > 0) {
    lbl.innerHTML = `🎛 Filtros: <strong>${partes.join(' · ')}</strong>`;
    if (!det.open) det.open = true;
  } else {
    lbl.textContent = '🎛 Filtrar por corte o prenda';
  }
}
