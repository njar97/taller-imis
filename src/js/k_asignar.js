// ══════════════════════════════════════════════════════════════════════
// ETIQUETA K NUEVA: ASIGNAR AL ESCANEAR (v3.121, Javier 22-dic)
// «Que la cámara de QR, cuando escanee un sticker nuevo, ahí pueda asignarle
// una cantidad de una determinada prenda y el estado que está, escribiendo en
// una caja o que me sugiera según los últimos que haya elegido.»
// Sale cuando se escanea (o se escribe) una K que no es de ningún bulto.
// Cada campo es una caja de texto con chips de sugerencias: lo último que se
// eligió en este teléfono, lo más usado en la base y lo de siempre.
// No crea bultos ni anota operaciones ni pago. Solo «Entró a bodega» (v3.141) mueve bodega.
// ══════════════════════════════════════════════════════════════════════

const KA_CAMPOS = [
  { k: 'prenda', et: 'Prenda', base: ['Camisa', 'Pantalón', 'Falda', 'Short', 'Falda c/ elástico'] },
  { k: 'color', et: 'Color de tela', base: ['Blanca', 'Celeste', 'Azul', 'Beige'] },
  { k: 'talla', et: 'Talla', base: ['T6', 'T8', 'T10', 'T12', 'T14', 'T16', 'T20'] },
  { k: 'cantidad', et: 'Cantidad', base: [] },
  { k: 'estado', et: 'Paso en que va', base: ['Corte', 'Preparación', 'Armado', 'Limpia'] },
];
// v3.129 (Javier, 23-dic): al elegir la prenda solo salen SUS colores y SUS tallas (las del pedido 2026),
// para no equivocarse. Se puede escribir otra cosa a mano (por ejemplo, prendas del año pasado).
const KA_PLAN = {
  'camisa': { Blanca: ['T8', 'T10', 'T12', 'T14', 'T16', 'T20'], Celeste: ['T6', 'T8', 'T10'] },
  'pantalón': { Azul: ['T8', 'T10', 'T12', 'T14', 'T16'], Beige: ['T14', 'T16', 'T20'] },
  'falda': { Azul: ['T8', 'T10', 'T12', 'T14', 'T16'], Beige: ['T14', 'T16', 'T20'] },
  'short': { Azul: ['T6', 'T8', 'T10'] },
  'falda c/ elástico': { Azul: ['T6', 'T8', 'T10'] },
};
function _kaPlan() { const p = String(ka.val.prenda || '').trim().toLowerCase(); return KA_PLAN[p] || KA_PLAN[p.replace('pantalon', 'pantalón').replace('elastico', 'elástico')] || null; }
function _kaTallasPlan() {
  const plan = _kaPlan(); if (!plan) return null;
  const col = Object.keys(plan).find(c => c.toLowerCase() === String(ka.val.color || '').trim().toLowerCase());
  const t = col ? plan[col] : [...new Set(Object.values(plan).flat())];
  return [...t].sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
}
// Tras elegir prenda o color: pone el color si solo hay uno y borra lo que ya no cuadra.
function _kaCuadrar() {
  const plan = _kaPlan(); if (!plan) return;
  const cols = Object.keys(plan), c = String(ka.val.color || '').trim().toLowerCase();
  if (cols.length === 1) ka.val.color = cols[0];
  else if (c && !cols.some(x => x.toLowerCase() === c)) ka.val.color = '';
  const t = String(ka.val.talla || '').trim().toUpperCase().replace(/^(\d)/, 'T$1');
  if (t && !_kaTallasPlan().includes(t)) ka.val.talla = '';
}
let ka = { k: null, val: {}, usados: null, ocupado: false, corrigiendo: false };

function _kaEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function _kaUltimos() { try { return JSON.parse(localStorage.getItem('k-asig-ult') || '[]') || []; } catch (_) { return []; } }
function _kaRecordar(v) {
  const l = [v, ..._kaUltimos().filter(x => x.codigo !== v.codigo)].slice(0, 12);
  try { localStorage.setItem('k-asig-ult', JSON.stringify(l)); } catch (_) { /* sin almacenamiento */ }
}
// Lo más usado en la base (últimas 300 asignaciones). Si la base todavía no lo tiene, nada.
async function _kaUsados() {
  if (ka.usados) return ka.usados;
  try {
    const r = await supaFetch('etiqueta_k', 'GET', null, '?asignado_en=not.is.null&prenda=not.is.null&select=prenda,color,talla,cantidad,estado&order=asignado_en.desc&limit=300');
    const cuenta = {};
    for (const f of r || []) for (const c of KA_CAMPOS) {
      const v = f[c.k]; if (v == null || v === '') continue;
      (cuenta[c.k] = cuenta[c.k] || new Map()).set(String(v), ((cuenta[c.k] || new Map()).get(String(v)) || 0) + 1);
    }
    ka.usados = Object.fromEntries(Object.entries(cuenta).map(([k, m]) => [k, [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])]));
  } catch (_) { ka.usados = {}; }
  return ka.usados;
}
// Sugerencias de un campo: últimos de este teléfono → más usados → los de siempre. Sin repetir.
function _kaSugerencias(campo) {
  const ult = _kaUltimos().map(x => x[campo.k]).filter(v => v != null && v !== '').map(String);
  const usados = (ka.usados && ka.usados[campo.k]) || [];
  const vistos = new Set(), out = [];
  for (const v of [...ult, ...usados, ...campo.base]) {
    const n = v.toLowerCase();
    if (vistos.has(n)) continue;
    vistos.add(n); out.push(v);
    if (out.length >= (campo.k === 'talla' ? 7 : 6)) break;
  }
  return out;
}
function _kaResumen(v) {
  const p = [v.prenda, v.color ? String(v.color).toLowerCase() : ''].filter(Boolean).join(' ');
  return `${p} ${v.talla || ''}${v.cantidad ? ' · ' + v.cantidad : ''}${v.estado ? ' · ' + v.estado : ''}`.trim();
}

// Abre la hoja para la K (desde el QR o el código escrito).
async function kaAbrir(codigo) {
  let k = null, entro = null;
  const cod = encodeURIComponent(String(codigo).toUpperCase());
  try {
    // v3.146: las operaciones de la prenda tienen que estar a mano aunque no se haya abierto Producción.
    if (typeof prodCargarPasos === 'function' && typeof prodPasosDe !== 'undefined' && !Object.keys(prodPasosDe || {}).length) await prodCargarPasos();
    const [r, eb] = await Promise.all([
      supaFetch('etiqueta_k', 'GET', null, `?codigo=eq.${cod}&select=*&limit=1`),
      supaFetch('etiqueta_k_bodega', 'GET', null, `?codigo=eq.${cod}&deshecho=is.false&select=cantidad,creado_en&order=creado_en.desc&limit=1`).catch(() => []),
    ]);
    k = (r && r[0]) || null; entro = (eb && eb[0]) || null;
  } catch (e) { showToast('No se pudo leer la etiqueta: ' + (e.message || e), 'error', 8000); return; }
  if (!k) { showToast(`No hay ninguna etiqueta ${codigo}.`, 'error', 7000); return; }
  if (k.anulada) { showToast(`La etiqueta ${k.codigo} está anulada. No la use.`, 'warn', 10000); return; }
  // v3.147 (Javier, 28-dic): UNA sola ficha para cualquier código. La K con prenda, talla y cantidad se
  // amarra a un bulto de corte de su talla (lo rebaja, no suma) y se abre la ficha del bulto.
  if (await _kaAmarrar(k)) return;
  ka.k = k; ka.corrigiendo = !k.prenda; ka.ocupado = false; ka.mas = false; ka.entro = entro; kaB = null;
  ka.val = k.prenda ? { prenda: k.prenda, color: k.color || '', talla: k.talla || '', cantidad: k.cantidad || '', estado: k.estado || '' } : { prenda: '', color: '', talla: '', cantidad: '', estado: '' };
  _kaPintar();
  _kaUsados().then(() => { if (ka.k && ka.k.codigo === k.codigo && ka.corrigiendo) _kaPintar(); });
}
// Devuelve true si la K quedó (o ya estaba) en un bulto y se abrió su ficha.
async function _kaAmarrar(k) {
  if (!k || !k.prenda || !k.talla || !k.cantidad || /^bodega/i.test(String(k.estado || ''))) return false;
  let id = k.produccion_bulto_id || null;
  try {
    if (!id) {
      const r = await supaFetch('rpc/etiqueta_k_amarrar', 'POST', { p_codigo: k.codigo });
      if (!r || !r.amarrada) { ka.sinCorte = (r && r.motivo) || ''; return false; }
      id = r.bulto;
    }
    const enLista = () => (typeof produccionData !== 'undefined' ? produccionData : []).some(x => x.produccion_bulto_id === id);
    if (!enLista() && typeof cargarProduccion === 'function') await cargarProduccion();
    if (!enLista()) return false;
    ka.sinCorte = '';
    await kaAbrirBulto(id);
    return true;
  } catch (e) { ka.sinCorte = ''; return false; }   // base sin poner al día o sin señal: queda la hoja de la etiqueta
}
// ── LA FICHA DEL BULTO (v3.133; completa en v3.141, Javier 23-dic) ──────────────────
// «Siempre, de todo lo que se relacione con los bultos, mantener esa misma pantalla.»
// De arriba para abajo: qué es · «Va en» (un toque y lo de antes queda hecho) · la operación
// que SIGUE con quién la hizo y el cronómetro · «Entró a bodega» · «Más opciones» con su nombre.
let kaB = null;
function kaFichaAbierta(bultoId) {
  const m = document.getElementById('ka-modal');
  return !!(kaB && kaB.id === bultoId && m && m.style.display !== 'none');
}
// Producción avisa cuando vuelve a traer los pasos de este bulto: la ficha se pinta con ellos.
function kaBultoPintarCon(etapas) {
  if (!kaB) return;
  kaB.etapas = etapas || []; kaB.error = null;
  _kaPintarBulto();
}
async function kaAbrirBulto(bultoId) {
  const b = (typeof produccionData !== 'undefined' ? produccionData : []).find(x => x.produccion_bulto_id === bultoId);
  if (!b) { showToast('No se encontró ese bulto.', 'error', 6000); return; }
  // Si es el mismo bulto que ya está abierto (se acaba de guardar algo), se ve lo de antes
  // mientras llega lo nuevo y los botones esperan: no parpadea ni se anota dos veces.
  const antes = kaB && kaB.id === bultoId && kaFichaAbierta(bultoId) ? kaB : null;
  ka.k = null;
  const esta = kaB = { id: bultoId, b, etapas: antes ? antes.etapas : null, error: null, ocupado: !!antes, mas: false, quien: false };
  _kaPintarBulto();
  if (b.anulado) return;
  try {
    const et = await prodCargarEtapas(bultoId);
    if (kaB !== esta) return;                    // ya se abrió otro bulto (o se cerró)
    kaB.etapas = et || []; kaB.error = null;
  } catch (e) {
    if (kaB !== esta) return;
    kaB.etapas = null; kaB.error = String((e && e.message) || e);
  }
  kaB.ocupado = false;
  _kaPintarBulto();
}
// Después de guardar algo: si la lista trajo el bulto de nuevo, la ficha se abre con lo nuevo.
async function _kaBultoAlDia(id) {
  if (!kaB || kaB.id !== id) return;
  const nb = (typeof produccionData !== 'undefined' ? produccionData : []).find(x => x.produccion_bulto_id === id);
  if (!nb) { kaCerrar(); return; }
  if (nb !== kaB.b) return kaAbrirBulto(id);
  kaB.ocupado = false;
  if (kaFichaAbierta(id)) _kaPintarBulto();
}
// La operación que sigue en este bulto (la primera sin hacer que no tenga llave).
function _kaBultoOps() { return kaB && kaB.etapas ? _prodOpsBulto(kaB.id, kaB.etapas) : []; }
function _kaBultoSigueOp(ops) {
  const faltan = (ops || _kaBultoOps()).filter(o => !o.hecha);
  return faltan.find(o => !o.falta.length) || faltan[0] || null;
}
function _kaPintarBulto() {
  if (!kaB) return;
  const m = _kaModal(), b = kaB.b, et = kaB.etapas, id = kaB.id;
  const hoja = m.querySelector('.ka-hoja'), arriba = hoja ? hoja.scrollTop : 0;
  const codigo = String(b.codigo_bulto || '').split('-')[0];
  const nombre = (b.cod_prenda && typeof CATALOGO !== 'undefined' && CATALOGO[b.cod_prenda] && CATALOGO[b.cod_prenda].nombre) || b.cod_prenda || '';
  const talla = typeof prodTalla2026 === 'function' ? (prodTalla2026(b.cod_prenda, b.talla_key_salida) || '') : '';
  const cant = Number(b.cantidad_final || b.cantidad_original) || 0;
  const fin = b.estado_manual === 'terminado';
  let cuerpo;
  if (b.anulado) cuerpo = '<div class="ka-aviso ka-aviso-mal">Esta etiqueta está anulada. No la use.</div>';
  else if (kaB.error) cuerpo = `<div class="ka-aviso ka-aviso-mal">No se pudieron traer los pasos. Revise la señal.</div>
      <button type="button" class="btn btn-primary ka-ancho" onclick="kaAbrirBulto('${id}')">Volver a intentar</button>`;
  else if (!et) cuerpo = '<div class="ka-nota">Cargando pasos…</div>';
  else {
    const ops = _kaBultoOps(), sigue = et.find(e => !e.registro_id);
    cuerpo = _kaBultoVaEnHtml(et, sigue, fin) + (fin ? '' : _kaBultoSigueHtml(ops)) + _kaBultoHechasHtml(ops)
      + (fin ? '<div class="ka-aviso ka-aviso-ok">✓ Ya está en bodega</div>'
        : `${sigue || !et.length ? '' : '<div class="ka-nota">Ya pasó por todos los pasos. Falta pasarlo a bodega.</div>'}
           <button type="button" class="ka-btn-bodega${sigue ? '' : ' ka-principal'}" onclick="kaBultoBodega()"${kaB.ocupado ? ' disabled' : ''}>Entró a bodega</button>`);
  }
  const op = (accion, titulo, nota) => `<button type="button" class="ka-op" onclick="${accion}">${titulo}<small>${nota}</small></button>`;
  const mas = !kaB.mas || b.anulado ? '' : `<div class="ka-mas">
      ${fin ? op("kaBultoOpcion('sacar')", 'Sacar de bodega', 'Si se anotó por error: el bulto vuelve a producción')
        : op("kaBultoOpcion('cantidad')", 'Corregir la cantidad', 'Si el bulto trae más o menos prendas')
          + (cant > 1 ? op("kaBultoOpcion('dividir')", 'Dividir el bulto', 'Pasar unas prendas a otro bulto') : '')
          + op("kaBultoOpcion('codigo')", 'Cambiar el código', 'Si al bulto le pusieron otra etiqueta')}
      ${op('kaBultoDetalle()', 'Ver en la lista de Producción', 'Anotar varias personas en una operación, juntar bultos')}
    </div>`;
  m.innerHTML = `<div class="modal-content ka-hoja">
    <div class="ka-cab"><span class="ka-cod">${_kaEsc(codigo)}</span><span class="ka-sub">Corte ${_kaEsc(b.codigo_corte || '')}</span>
      <button type="button" class="ka-x" onclick="kaCerrar()" aria-label="Cerrar">✕</button></div>
    <div class="ka-ya"><strong>${_kaEsc(nombre)} ${_kaEsc(talla)} · ${cant}</strong></div>
    ${cuerpo}${mas}
    <div class="ka-bot">${b.anulado ? '' : `<button type="button" class="btn btn-ghost" onclick="kaBultoMas()">${kaB.mas ? 'Menos opciones' : 'Más opciones'}</button>`}
      <button type="button" class="btn btn-primary" onclick="kaCerrar()">Listo</button></div></div>`;
  const nueva = m.querySelector('.ka-hoja');
  if (nueva && arriba) nueva.scrollTop = arriba;
}
// «Va en»: los pasos del bulto y, debajo, las operaciones del paso en que va.
function _kaBultoVaEnHtml(et, sigue, fin) {
  if (!et.length) return '<div class="ka-nota">Este bulto no tiene pasos.</div>';
  const opsPaso = sigue && typeof prodDetalleDe !== 'undefined' ? (prodDetalleDe[sigue.operacion_id] || []) : [];
  const hs = (typeof _etapasHechas !== 'undefined' && _etapasHechas[kaB.id]) || {};
  const hecha = o => (hs[o.id] || []).length > 0;
  const prim = opsPaso.findIndex(o => !hecha(o));
  return `<div class="ka-campo"><label>Va en</label>
      <div class="ka-sug" style="flex-wrap:wrap;overflow:visible">${et.map((e, i) => {
        const ya = !!e.registro_id, aqui = !fin && sigue && e.operacion_id === sigue.operacion_id;
        if (ya && !fin) return '';   // v3.148 (Javier, 28-dic): lo ya hecho solo sale en «Hechas»
        return _kaChip(e.operacion_nombre, ya, aqui, ya || aqui || fin ? '' : `kaBultoVaEn(${i})`);
      }).join('')}</div>
      ${opsPaso.length && !fin ? `<div class="ka-sug" style="flex-wrap:wrap;overflow:visible;margin-top:8px">${opsPaso.map((o, j) => hecha(o) ? '' : _kaChip(o.nombre, false, j === prim, j === prim ? '' : `kaBultoOper(${j})`)).join('')}</div>` : ''}</div>`;
}
// La operación que sigue: quién la hizo, «Ya está hecha» y el cronómetro (opcional).
function _kaBultoSigueHtml(ops) {
  const id = kaB.id;
  const crono = _prodCronoLeer();
  const midiendo = crono && crono.bultoId === id ? ops.find(o => o.id === crono.opId && !o.hecha) : null;
  const o = midiendo || _kaBultoSigueOp(ops);
  if (!o) return '';
  const porPasos = ops.some(x => !x.esPaso);              // la prenda tiene operaciones dentro de cada paso
  const conNombre = !o.esPaso || !porPasos;               // un paso entero (Corte) se anota sin nombre
  const enProc = ((typeof _etapasHaciendo !== 'undefined' && _etapasHaciendo[id]) || {})[o.id] || [];
  const quien = _prodAnotaActual();
  const per = quien ? (operariasCache || []).find(x => x.id === quien) : null;
  const piezas = _prodPiezasBulto(id) || 0;
  const tiempo = o.min ? `${_prodMinTexto(o.min)} por prenda${piezas ? ' · ' + _prodMinTexto(o.min * piezas) + ' el bulto' : ''}` : '';
  let quienHtml = '';
  if (enProc.length) quienHtml = `<div class="ka-quien"><span>La están haciendo: <strong>${_prodNombres(enProc.map(q => q.operaria_nombre))}</strong></span></div>`;
  else if (conNombre) {
    quienHtml = `<div class="ka-quien"><span>Lo hizo: <strong>${per ? _kaEsc(per.nombre) : 'sin nombre'}</strong></span>
        <button type="button" onclick="kaBultoQuien()">${kaB.quien ? 'Cerrar' : per ? 'Cambiar' : 'Elegir'}</button></div>`;
    if (kaB.quien) quienHtml += `<div class="ka-lista">${_prodAnotaGrupos().map(g => `<div class="ka-lista-g">${g.titulo}</div>`
        + g.gente.map(x => `<button type="button"${x.id === quien ? ' class="sel"' : ''} onclick="kaBultoQuienEs('${x.id}')">${_kaEsc(x.nombre)}</button>`).join('')).join('')}
        <button type="button" onclick="kaBultoQuienEs('')" style="color:#6B7280">Sin nombre</button></div>`;
  }
  let botones;
  if (midiendo) {
    _prodCronoLatido();
    const vs = crono.vueltas || [], prom = vs.length ? vs.reduce((a, x) => a + x, 0) / vs.length : 0;
    const va = vs.length + 1, todas = piezas && vs.length >= piezas;
    botones = `<div class="ka-nota" style="margin:8px 0 0;font-weight:700;color:#1D4ED8">${todas ? 'Ya midió las ' + piezas + ' piezas' : 'Pieza ' + va + (piezas ? ' de ' + piezas : '')}</div>
      <div class="ka-crono"><div class="ka-crono-t" id="prod-crono-t">${_prodCronoTexto((Date.now() - (crono.ult || crono.inicio)) / 1000)}</div>
        ${todas ? '' : '<button type="button" class="ka-btn-hecha" style="margin-top:0;flex:1" onclick="kaBultoCronoPieza()">✓ Pieza lista</button>'}</div>
      ${vs.length ? `<div class="ka-nota" style="margin:6px 0 0">Medidas: ${vs.length} · promedio ${_prodCronoTexto(prom)} · la última ${_prodCronoTexto(vs[vs.length - 1])}</div>` : '<div class="ka-nota" style="margin:6px 0 0">Toque «Pieza lista» cada vez que termine una. Si no quiere ir pieza por pieza, toque solo «Terminé» al final.</div>'}
      <button type="button" class="ka-btn-medir" onclick="kaBultoCronoFin()">Terminé el bulto · anotar</button>
      <button type="button" class="ka-enlace" onclick="prodCronoCancelar('${id}')">Dejar de medir (no anota nada)</button>`;
  } else if (o.falta.length) {
    botones = `<div class="ka-nota" style="color:#B45309;font-size:14px">Falta antes: ${_kaEsc(o.falta.join(', '))}</div>`;
  } else {
    botones = `<button type="button" class="ka-btn-hecha" onclick="kaBultoHecha()"${kaB.ocupado ? ' disabled' : ''}>${kaB.ocupado ? 'Guardando…' : '✓ Ya está hecha'}</button>`
      + (!conNombre ? '' : crono ? '<div class="ka-nota" style="text-align:center">Hay un cronómetro andando en otro bulto.</div>'
        : `<button type="button" class="ka-btn-medir" onclick="prodCronoEmpezar('${id}','${o.id}','${o.pasoId || ''}')">Medir el tiempo (opcional)</button>`);
  }
  return `<div class="ka-sigue${midiendo ? ' ka-midiendo' : ''}">
      <div class="ka-sigue-et">${midiendo ? 'Midiendo' : 'Sigue'}${o.esPaso ? '' : ' · ' + _kaEsc(String(o.paso).split(' (')[0])}</div>
      <div class="ka-sigue-nom">${_kaEsc(String(o.nombre).split(' (')[0])}</div>
      ${tiempo ? `<div class="ka-nota" style="margin:2px 0 0">${tiempo}</div>` : ''}
      ${quienHtml}${botones}</div>`;
}
// Lo que ya está hecho, con quién lo hizo. Se puede quitar lo que se anotó por error.
function _kaBultoHechasHtml(ops) {
  const hechas = ops.filter(o => o.hecha);
  if (!hechas.length) return '';
  const id = kaB.id, et = kaB.etapas || [];
  const hs = (typeof _etapasHechas !== 'undefined' && _etapasHechas[id]) || {};
  const fila = o => {
    const rs = o.esPaso ? (hs[o.id] || []) : o.rs;
    const e = o.esPaso ? et.find(x => x.operacion_id === o.id) : null;
    const quien = rs.length ? [...new Set(rs.map(r => r.nombre === '?' ? 'sin nombre' : r.nombre))].join(', ') : (e && e.operaria_nombre) || (o.porPaso ? 'con el paso completo' : 'sin nombre');
    // Se puede deshacer un paso entero, o una operación mientras su paso no esté cerrado.
    const pasoCerrado = !o.esPaso && !!(et.find(x => x.operacion_id === o.pasoId) || {}).registro_id;
    const quitar = o.esPaso ? `prodDeshacerEtapa('${id}','${o.id}')` : rs.length && !pasoCerrado ? `kaBultoQuitar('${o.id}','${o.pasoId}')` : '';
    return `<div class="ka-hecha"><span>✓ ${_kaEsc(String(o.nombre).split(' (')[0])}<small>${_kaEsc(quien)}</small></span>
        ${quitar && kaB.b.estado_manual !== 'terminado' ? `<button type="button" onclick="${quitar}">Deshacer</button>` : ''}</div>`;
  };
  return `<details class="ka-hechas"><summary>Hechas: ${hechas.length} de ${ops.length} · ver quién</summary>${hechas.map(fila).join('')}</details>`;
}
// «Deshacer» una operación que se anotó por error (pregunta antes).
async function kaBultoQuitar(opId, pasoId) {
  if (!kaB || kaB.ocupado) return;
  const id = kaB.id, o = _kaBultoOps().find(x => x.id === opId);
  if (!o || !o.rs.length) return;
  if (!(await confirmar(`¿Deshacer «${String(o.nombre).split(' (')[0]}»?\n\nQueda como no hecha.`))) return;
  if (!kaB || kaB.id !== id || kaB.ocupado) return;
  await prodOperacionDetalle(id, opId, pasoId);
}
function kaBultoMas() { if (kaB) { kaB.mas = !kaB.mas; _kaPintarBulto(); } }
function kaBultoQuien() { if (kaB) { kaB.quien = !kaB.quien; _kaPintarBulto(); } }
function kaBultoQuienEs(operariaId) {
  if (!kaB) return;
  kaB.quien = false;
  prodAnotaElegir(kaB.id, operariaId);     // se recuerda en este teléfono
  if (kaB) _kaPintarBulto();
}
// «✓ Ya está hecha»: anota la operación que sigue (a nombre de quien dice arriba).
async function kaBultoHecha() {
  if (!kaB || kaB.ocupado || !kaB.etapas) return;
  const id = kaB.id, ops = _kaBultoOps(), o = _kaBultoSigueOp(ops);
  if (!o || o.falta.length) return;
  kaB.ocupado = true; _kaPintarBulto();
  try {
    if (!o.esPaso) await prodOperacionDetalle(id, o.id, o.pasoId, _prodAnotaActual() || null);
    else {
      const enProc = ((_etapasHaciendo[id] || {})[o.id] || []);
      const porPasos = ops.some(x => !x.esPaso);
      const r = enProc.length ? await prodTerminarEtapa(id, o.id)
        : await prodGuardarTerminado(id, o.id, [{ operaria_id: porPasos ? null : (_prodAnotaActual() || null), cantidad: _prodPiezasBulto(id) }], false);
      if (r === 'ok') _prodAvisoDeshacer(id, o.id);
    }
  } finally { await _kaBultoAlDia(id); }
}
// v3.150 (Javier, 28-dic): con la última pieza se anota sola; no hay que tocar «Terminé».
function kaBultoCronoPieza() {
  if (!kaB || kaB.ocupado) return;
  prodCronoPieza();
  const c = _prodCronoLeer(), piezas = _prodPiezasBulto(kaB.id) || 0;
  if (c && piezas && (c.vueltas || []).length >= piezas) { kaBultoCronoFin(); return; }
  _kaPintarBulto();
}
async function kaBultoCronoFin() {
  if (!kaB || kaB.ocupado) return;
  const id = kaB.id;
  kaB.ocupado = true;
  try {
    const c = _prodCronoLeer(), o = c && c.bultoId === id ? _kaBultoOps().find(x => x.id === c.opId) : null;
    if (o && o.esPaso) {
      // v3.148 (Javier, 28-dic): el cronómetro también en las prendas que solo tienen operaciones enteras (camisa).
      const seg = _prodCronoSeg(c, _prodPiezasBulto(id));
      _prodCronoPoner(null);
      const r = await prodGuardarTerminado(id, o.id, [{ operaria_id: _prodAnotaActual() || null, cantidad: _prodPiezasBulto(id) }], false);
      if (r === 'ok') {
        await supaFetch('produccion_registro_operacion', 'PATCH', { segundos: seg }, `?produccion_bulto_id=eq.${id}&operacion_id=eq.${o.id}&tipo=eq.normal&segundos=is.null`);
        _prodAvisoDeshacer(id, o.id);
      }
    } else await prodCronoTerminar(id);
  }
  finally { await _kaBultoAlDia(id); }
}
// «Entró a bodega»: todo el bulto o una parte. Si es una parte, se pregunta por las demás.
async function kaBultoBodega() {
  if (!kaB || kaB.ocupado) return;
  const id = kaB.id, b = kaB.b, cant = Number(b.cantidad_final || b.cantidad_original) || 0;
  const txt = await pedirTexto(`¿Cuántas prendas entraron a bodega?\n\nEl bulto trae ${cant}.`, cant);
  if (txt === null) return;
  const n = parseInt(String(txt).trim(), 10);
  if (!(n > 0)) { showToast('Escriba cuántas prendas entraron.', 'warn', 6000); return; }
  let resto = 'sigue';
  if (n > cant) {
    if (!(await confirmar(`El bulto trae ${cant} y usted puso ${n}.\n\n¿Entraron ${n}?`))) return;
  } else if (n < cant) {
    const siguen = await dialogoApp({ tipo: 'confirmar', titulo: `Entran ${n} de ${cant}`, mensaje: `¿Las otras ${cant - n} siguen en producción?`, si: 'Sí, siguen', no: 'No' });
    if (!siguen) {
      const fuera = await dialogoApp({ tipo: 'confirmar', titulo: `Entran ${n} de ${cant}`, mensaje: `Entonces las otras ${cant - n} ya no salen (defecto o faltaron).\n\n¿Lo anoto así?`, si: 'Sí, no salen', no: 'Cancelar', foco: 'no' });
      if (!fuera) return;
      resto = 'no';
    }
  }
  if (!kaB || kaB.id !== id) return;
  kaB.ocupado = true; _kaPintarBulto();
  try {
    const r = await supaFetch('rpc/bulto_a_bodega', 'POST', {
      p_id: id, p_cantidad: n, p_resto: resto,
      p_nombre_prenda: b.nombre_prenda || (typeof prendaCanon === 'function' ? prendaCanon(b.cod_prenda) : null) || null,
    });
    showToast(r && r.resto > 0 ? `Entraron ${n} a bodega. Las otras ${r.resto} siguen en producción con la misma etiqueta.` : `Entraron ${n} a bodega.`, 'success', 8000);
    await cargarProduccion();
    if (kaB && kaB.id === id) await kaAbrirBulto(id);
  } catch (e) {
    if (kaB && kaB.id === id) { kaB.ocupado = false; _kaPintarBulto(); }
    const msg = String((e && e.message) || e);
    showToast(/ya est[áa] (en bodega|terminado)/i.test(msg) ? 'Ese bulto ya está en bodega. No se anotó otra vez.'
      : /bulto_a_bodega|PGRST202/.test(msg) ? 'Falta poner al día la base (v3.141). Avise a Javier.'
      : 'No se guardó nada: ' + msg, 'error', 9000);
  }
}
// «Más opciones»: cada una con su nombre. Al terminar, la ficha vuelve a abrirse con lo nuevo.
async function kaBultoOpcion(cual) {
  if (!kaB || kaB.ocupado) return;
  const id = kaB.id, b = kaB.b, cant = Number(b.cantidad_final || b.cantidad_original) || 0;
  const esta = kaB;
  if (cual === 'cantidad') await prodCorregirCantidad(id, cant);
  else if (cual === 'dividir') await abrirDividir(id, cant, b.codigo_bulto);
  else if (cual === 'codigo') await prodCambiarCodigo(id);
  else if (cual === 'sacar') await revertirBulto(id);
  if (!kaB || kaB !== esta) return;                 // Producción ya la volvió a abrir
  const nb = produccionData.find(x => x.produccion_bulto_id === id);
  if (!nb) kaCerrar(); else if (nb !== b) await kaAbrirBulto(id);   // si se canceló, queda como estaba
}
async function kaBultoVaEn(i) {
  if (!kaB || kaB.ocupado || !kaB.etapas) return;
  const hasta = kaB.etapas[i], id = kaB.id;
  if (!hasta) return;
  const marcar = kaB.etapas.filter(e => !e.registro_id && e.orden < hasta.orden);
  if (!marcar.length) return;
  if (!(await confirmar(`¿Va en «${hasta.operacion_nombre}»? Lo de antes queda hecho.`))) return;
  if (!kaB || kaB.id !== id) return;
  kaB.ocupado = true;
  try {
    const n = Number(kaB.b.cantidad_final || kaB.b.cantidad_original) || 0;
    await supaFetch('produccion_registro_operacion', 'POST', marcar.map(e => ({
      produccion_bulto_id: id, operacion_id: e.operacion_id, operaria: 'Conteo (estimado)',
      fecha: hoyLocal(), cantidad_realizada: n, tipo: 'normal',
      observaciones: 'Marcado con «¿En qué paso va?»; sin nombre ni pago',
    })));
    showToast(`Va en ${hasta.operacion_nombre}`, 'success', 5000);
    await _kaBultoTrasGuardar(id);
  } catch (e) { if (kaB && kaB.id === id) kaB.ocupado = false; showToast('No se guardó: ' + (e.message || e), 'error', 8000); }
}
// Va en una operación de más adelante dentro del paso: las de antes (y los pasos de antes) quedan hechas, sin nombre ni pago.
async function kaBultoOper(j) {
  if (!kaB || kaB.ocupado || !kaB.etapas) return;
  const id = kaB.id, sigue = kaB.etapas.find(e => !e.registro_id); if (!sigue) return;
  const ops = (typeof prodDetalleDe !== 'undefined' && prodDetalleDe[sigue.operacion_id]) || [];
  const hs = (typeof _etapasHechas !== 'undefined' && _etapasHechas[id]) || {};
  const hasta = ops[j]; if (!hasta) return;
  const marcar = [...kaB.etapas.filter(e => !e.registro_id && e.orden < sigue.orden).map(e => e.operacion_id), ...ops.slice(0, j).filter(o => !(hs[o.id] || []).length).map(o => o.id)];
  if (!marcar.length) return;
  if (!(await confirmar(`¿Va en «${hasta.nombre}»? Lo de antes queda hecho.`))) return;
  if (!kaB || kaB.id !== id) return;
  kaB.ocupado = true;
  try {
    const n = Number(kaB.b.cantidad_final || kaB.b.cantidad_original) || 0;
    await supaFetch('produccion_registro_operacion', 'POST', marcar.map(op => ({
      produccion_bulto_id: id, operacion_id: op, operaria: 'Conteo (estimado)', fecha: hoyLocal(), cantidad_realizada: n, tipo: 'normal',
      observaciones: 'Marcado con «Va en»; sin nombre ni pago' })));
    showToast(`Va en ${hasta.nombre}`, 'success', 5000);
    await _kaBultoTrasGuardar(id);
  } catch (e) { if (kaB && kaB.id === id) kaB.ocupado = false; showToast('No se guardó: ' + (e.message || e), 'error', 8000); }
}
// Después de guardar: la lista de Producción se pone al día y la ficha se vuelve a abrir con lo nuevo.
async function _kaBultoTrasGuardar(id) {
  const esta = kaB;
  if (typeof prodRecargarEnSuLugar === 'function') { try { await prodRecargarEnSuLugar(id, false); } catch (_) { /* la ficha igual se actualiza */ } }
  if (kaB && kaB === esta) await kaAbrirBulto(id);   // si Producción no la reabrió, se reabre aquí
}
function kaBultoDetalle() {
  const id = kaB && kaB.id; if (!id) return;
  kaCerrar();
  prodAbrirBultoElegido(id);
}
// v3.148 (Javier, 28-dic): el botón atrás del teléfono regresa UN paso dentro de la ficha
// (de «Más opciones», de «quién lo hizo» o de corregir los datos a la ficha) y solo cierra si ya está en la ficha.
function kaAtras() {
  if (kaB) {
    if (kaB.quien) { kaB.quien = false; _kaPintarBulto(); return; }
    if (kaB.mas) { kaB.mas = false; _kaPintarBulto(); return; }
  } else if (ka.k) {
    if (ka.corrigiendo && ka.k.prenda) { ka.corrigiendo = false; _kaPintar(); return; }
    if (ka.mas) { ka.mas = false; _kaPintar(); return; }
  }
  kaCerrar();
}
function kaCerrar() {
  kaB = null;
  const m = document.getElementById('ka-modal');
  if (m) m.style.display = 'none';
  ka.k = null;
}
function _kaModal() {
  let m = document.getElementById('ka-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'ka-modal'; m.className = 'modal ka-modal';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.addEventListener('click', e => { if (e.target === m) kaCerrar(); });
    document.body.appendChild(m);
  }
  m.style.display = 'flex';
  return m;
}
// v3.140 (Javier, 23-dic): la MISMA ficha para la etiqueta K y para el código original: mismos botones y colores.
function _kaChip(txt, hecho, aqui, fn) {
  return `<button type="button" class="tp-chip${aqui ? ' sel' : ''}" style="min-height:42px${hecho ? ';background:#DCFCE7;color:#166534' : ''}" onclick="${fn}">${hecho ? '✓ ' : ''}${_kaEsc(String(txt).split(' (')[0])}</button>`;
}
function _kaPintar() {
  const k = ka.k; if (!k) return;
  const m = _kaModal();
  const cuando = k.asignado_en ? new Date(k.asignado_en).toLocaleString('es-SV', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const cab = `<div class="ka-cab"><span class="ka-cod">${_kaEsc(k.codigo)}</span><span class="ka-sub">${k.prenda ? '' : 'Nueva'}</span>
    <button type="button" class="ka-x" onclick="kaCerrar()" aria-label="Cerrar">✕</button></div>`;
  if (!ka.corrigiendo) {
    const enBodega = /^bodega/i.test(String(k.estado || ''));
    const pasos = _kaPasos(k.prenda, k.color);
    const paso = _kaPasoDe(k.estado, pasos), ip = pasos.indexOf(paso);
    const ops = paso ? _kaOpsDePaso(k.prenda, k.color, paso) : [], act = String(k.estado || '').split(' · ')[1] || '';
    const io = ops.findIndex(o => o.toLowerCase() === act.toLowerCase());
    // Un estado que no es de los cuatro pasos (plancha, ojal y botón…) también se ve marcado.
    const otro = !paso && !enBodega && k.estado ? String(k.estado).charAt(0).toUpperCase() + String(k.estado).slice(1) : '';
    const entro = ka.entro ? `<div class="ka-nota">Con esta etiqueta ${ka.entro.cantidad === 1 ? 'entró 1' : 'entraron ' + ka.entro.cantidad} a bodega${ka.entro.creado_en ? ' el ' + new Date(ka.entro.creado_en).toLocaleDateString('es-SV', { day: 'numeric', month: 'short' }) : ''}.</div>` : ''
      + (ka.sinCorte ? `<div class="ka-nota" style="color:#B45309">${_kaEsc(ka.sinCorte)}. Por eso no lleva cronómetro ni nombres.</div>` : '');
    const op = (accion, titulo, nota) => `<button type="button" class="ka-op" onclick="${accion}">${titulo}<small>${nota}</small></button>`;
    // v3.146 (Javier, 28-dic): la MISMA pantalla que el código de corte: «Va en» · «Sigue» con «Ya está hecha» · «Hechas» con «Deshacer».
    const seq = _kaSeq(k.prenda, k.color), is = _kaSeqIdx(seq, k.estado), sg = is >= 0 ? seq[is] : null, ult = is === seq.length - 1;
    const sigueHtml = !sg ? '<div class="ka-nota">Toque arriba la operación en que va.</div>'
      : `<div class="ka-sigue"><div class="ka-sigue-et">Sigue${sg.paso ? ' · ' + _kaEsc(sg.paso) : ''}</div>
          <div class="ka-sigue-nom">${_kaEsc(sg.nombre)}</div>
          ${ult ? '<div class="ka-nota">Es la última. Al terminar, toque «Entró a bodega».</div>'
            : `<button type="button" class="ka-btn-hecha" onclick="kaHecha()"${ka.ocupado ? ' disabled' : ''}>✓ Ya está hecha</button>`}</div>`;
    const hechasHtml = is > 0 ? `<details class="ka-hechas"><summary>Hechas: ${is} de ${seq.length} · ver</summary>${seq.slice(0, is).map((o, j) =>
      `<div class="ka-hecha"><span>✓ ${_kaEsc(o.nombre)}<small>sin nombre</small></span>${j === is - 1 ? '<button type="button" onclick="kaDeshacer()">Deshacer</button>' : ''}</div>`).join('')}</details>` : '';
    m.innerHTML = `<div class="modal-content ka-hoja">${cab}
      <div class="ka-ya"><strong>${_kaEsc(_kaResumen({ ...k, estado: '' }))}</strong></div>
      ${enBodega ? '<div class="ka-aviso ka-aviso-ok">✓ Ya está en bodega</div>' : `<div class="ka-campo"><label>Va en</label>
        <div class="ka-sug" style="flex-wrap:wrap;overflow:visible">${pasos.map((p, i) => _kaChip(p, i < ip, i === ip, `kaPaso(${i})`)).join('')}${otro ? _kaChip(otro, false, true, '') : ''}</div>
        ${ops.length ? `<div class="ka-sug" style="flex-wrap:wrap;overflow:visible;margin-top:8px">${ops.map((o, j) => _kaChip(o, io >= 0 && j < io, j === io, `kaOper(${j})`)).join('')}</div>` : ''}</div>
      ${sigueHtml}${hechasHtml}
      <button type="button" class="ka-btn-bodega${ult ? ' ka-principal' : ''}" onclick="kaABodega()">Entró a bodega</button>`}
      ${entro}
      ${ka.mas ? `<div class="ka-mas">
        ${k.cantidad > 1 && !enBodega ? `<div class="ka-campo"><label for="ka-ap-n">Pasar una parte a otra etiqueta</label>
          <div style="display:flex;gap:8px;align-items:center"><input id="ka-ap-n" type="number" inputmode="numeric" min="1" max="${k.cantidad - 1}" placeholder="Cuántas" style="flex:1;min-width:0">
          <input id="ka-ap-c" type="text" autocomplete="off" autocapitalize="characters" maxlength="3" placeholder="Etiqueta nueva" style="flex:1;min-width:0">
          <button type="button" class="btn btn-ghost" style="min-height:44px" onclick="kaDividir()">Pasar</button></div></div>` : ''}
        ${op('kaCorregir()', 'Corregir los datos', 'Prenda, color, talla o cantidad')}
        ${op('kaQuitar()', 'Dejar la etiqueta en blanco', 'Para usarla en otra cosa')}
        ${ka.entro ? op('kaBodegaDeshacer()', `Sacar de bodega (${ka.entro.cantidad})`, 'Si se anotó por error: vuelven a producción') : ''}
      </div>` : ''}
      <div class="ka-bot"><button type="button" class="btn btn-ghost" onclick="ka.mas=!ka.mas;_kaPintar()">${ka.mas ? 'Menos opciones' : 'Más opciones'}</button>
        <button type="button" class="btn btn-primary" onclick="kaCerrar()">Listo</button></div></div>`;
    return;
  }
  const ult = _kaUltimos()[0];
  const repetir = ult && !k.prenda ? `<button type="button" class="ka-rep" onclick="kaRepetir()">↻ Igual que ${_kaEsc(ult.codigo)}: <b>${_kaEsc(_kaResumen({ ...ult, cantidad: null }))}</b></button>` : '';
  ka.sugs = Object.fromEntries(KA_CAMPOS.map(c => [c.k, c.k === 'cantidad'
    ? [...new Set([..._kaUltimos().map(x => String(x.cantidad || '')), ...((ka.usados && ka.usados.cantidad) || [])].filter(Boolean))].slice(0, 6)
    : c.k === 'color' && _kaPlan() ? Object.keys(_kaPlan())
    : c.k === 'talla' && _kaPlan() ? _kaTallasPlan()
    : c.k === 'estado' ? _kaPasos(ka.val.prenda, ka.val.color)
    : _kaSugerencias(c)]));
  const campos = KA_CAMPOS.map(c => {
    const sug = ka.sugs[c.k];
    const v = String(ka.val[c.k] ?? '');
    const vt = c.k === 'talla' ? v.toUpperCase().replace(/^(\d)/, 'T$1') : v;
    return `<div class="ka-campo"><label for="ka-${c.k}">${c.et}${c.k === 'color' || c.k === 'estado' ? '' : ' *'}</label>
      <input id="ka-${c.k}" ${c.k === 'cantidad' ? 'type="number" inputmode="numeric" min="1" max="500"' : 'type="text" autocomplete="off"'} value="${_kaEsc(v)}" oninput="kaEscribe('${c.k}', this.value)" onchange="kaSalio('${c.k}')">
      ${sug.length ? `<div class="ka-sug">${sug.map((s, i) => `<button type="button" class="tp-chip${vt.toLowerCase() === s.toLowerCase() ? ' sel' : ''}" onclick="kaElegir('${c.k}', ${i})">${_kaEsc(s)}</button>`).join('')}</div>` : ''}</div>`;
  }).join('');
  m.innerHTML = `<div class="modal-content ka-hoja">${cab}${repetir}
    <form onsubmit="kaGuardar(); return false;">${campos}
      <div class="ka-bot">${k.prenda ? '<button type="button" class="btn btn-ghost" onclick="kaNoCorregir()">Cancelar</button>' : ''}
        <button type="submit" class="btn btn-primary"${ka.ocupado ? ' disabled' : ''}>${ka.ocupado ? 'Guardando…' : 'Guardar'}</button></div>
    </form></div>`;
}
function kaEscribe(campo, v) { ka.val[campo] = v; }
// Al salir de la caja de prenda o color escritos a mano, también se ajustan las opciones.
function kaSalio(campo) {
  if (!((campo === 'prenda' || campo === 'color') && _kaPlan())) return;
  _kaCuadrar();
  setTimeout(() => {
    if (!ka.k || !ka.corrigiendo || ka.ocupado) return;
    const a = document.activeElement, idf = a && a.id && a.id.startsWith('ka-') ? a.id : '';
    _kaPintar();
    const el = idf && document.getElementById(idf);
    if (el) el.focus();
  }, 250);
}
function kaElegir(campo, i) {
  const v = (ka.sugs && ka.sugs[campo] || [])[i];
  if (v == null) return;
  ka.val[campo] = v;
  if (campo === 'prenda' || campo === 'color') _kaCuadrar();
  _kaPintar();
  // Lo que falta, al frente: el primer campo vacío obligatorio.
  const falta = ['prenda', 'talla', 'cantidad'].find(c => !String(ka.val[c] || '').trim());
  if (falta) { const el = document.getElementById('ka-' + falta); if (el && falta === 'cantidad') el.focus(); }
}
function kaRepetir() {
  const u = _kaUltimos()[0]; if (!u) return;
  Object.assign(ka.val, { prenda: u.prenda || '', color: u.color || '', talla: u.talla || '', estado: u.estado || '' });
  _kaPintar();
  const el = document.getElementById('ka-cantidad'); if (el) el.focus();
}
// v3.130 (Javier, 23-dic): con la etiqueta ya anotada, cambiar de paso con un toque y apartar una parte.
// v3.134 (Javier, 23-dic): los pasos son los que ya se acordaron para todas las prendas
// (Corte · Preparación · Armado · Limpia) y, dentro de cada uno, las operaciones de esa prenda con su
// nombre del taller. Nada de palabras nuevas.
const KA_PASOS = ['Corte', 'Preparación', 'Armado', 'Limpia'];
function _kaCodPrenda(prenda, color) {
  const p = String(prenda || '').trim().toLowerCase(), c = String(color || '').trim().toLowerCase();
  if (p.startsWith('falda c')) return 'FCE';
  if (p.startsWith('falda')) return c === 'beige' ? 'FB' : 'F';
  if (p.startsWith('pantal')) return c === 'beige' ? 'PB' : 'P';
  if (p.startsWith('short')) return 'S';
  if (p.startsWith('camisa')) return c === 'celeste' ? 'CC' : 'C';
  return null;
}
// Operaciones de la prenda dentro de un paso (las que ya están cargadas en la app). Camisa todavía no las tiene repartidas.
function _kaOpsDePaso(prenda, color, paso) {
  const cod = _kaCodPrenda(prenda, color);
  const pasos = (typeof prodPasosDe !== 'undefined' && cod && prodPasosDe[cod]) || [];
  const pp = pasos.find(x => _kaCorto(x.nombre).toLowerCase() === String(paso || '').toLowerCase());
  return pp && typeof prodDetalleDe !== 'undefined' ? (prodDetalleDe[pp.id] || []).map(x => x.nombre) : [];
}
// v3.146 (Javier, 28-dic): la etiqueta K muestra las MISMAS operaciones que el código de corte.
// Los pasos salen de la prenda (camisa: sus 11 operaciones; falda, pantalón y short: los cuatro pasos).
function _kaCorto(s) { return String(s || '').split(' (')[0].trim(); }
function _kaPasos(prenda, color) {
  const cod = _kaCodPrenda(prenda, color);
  const pp = (typeof prodPasosDe !== 'undefined' && cod && prodPasosDe[cod]) || [];
  return pp.length ? pp.map(x => _kaCorto(x.nombre)) : KA_PASOS;
}
function _kaPasoDe(estado, pasos) { const p = String(estado || '').split(' · ')[0].trim().toLowerCase(); return (pasos || KA_PASOS).find(x => x.toLowerCase() === p) || null; }
// La fila de operaciones de la etiqueta, en orden: las de cada paso (o el paso solo, si no tiene operaciones adentro).
function _kaSeq(prenda, color) {
  const out = [];
  _kaPasos(prenda, color).forEach(p => {
    const ops = _kaOpsDePaso(prenda, color, p);
    if (ops.length) ops.forEach(o => out.push({ estado: `${p} · ${o}`, nombre: o, paso: p }));
    else out.push({ estado: p, nombre: p, paso: '' });
  });
  return out;
}
function _kaSeqIdx(seq, estado) {
  const e = String(estado || '').trim().toLowerCase();
  if (!e) return -1;
  const i = seq.findIndex(x => x.estado.toLowerCase() === e);
  return i >= 0 ? i : seq.findIndex(x => x.paso && x.paso.toLowerCase() === e);
}
async function kaHecha() {
  const k = ka.k; if (!k || ka.ocupado) return;
  const seq = _kaSeq(k.prenda, k.color), i = _kaSeqIdx(seq, k.estado);
  if (i < 0 || i >= seq.length - 1) return;
  return _kaPonerEstado(seq[i + 1].estado);
}
async function kaDeshacer() {
  const k = ka.k; if (!k || ka.ocupado) return;
  const seq = _kaSeq(k.prenda, k.color), i = _kaSeqIdx(seq, k.estado);
  if (i < 1) return;
  if (!(await confirmar(`¿Deshacer «${seq[i - 1].nombre}»? La etiqueta vuelve a esa operación.`))) return;
  return _kaPonerEstado(seq[i - 1].estado);
}
async function kaOper(j) {
  const k = ka.k, paso = k && _kaPasoDe(k.estado, _kaPasos(k.prenda, k.color)); if (!k || !paso || ka.ocupado) return;
  const op = _kaOpsDePaso(k.prenda, k.color, paso)[j]; if (!op) return;
  return _kaPonerEstado(`${paso} · ${op}`);
}
async function _kaPonerEstado(estado) {
  const k = ka.k; if (!k || ka.ocupado || k.estado === estado) return;
  ka.ocupado = true;
  try {
    await supaFetch('rpc/etiqueta_k_asignar', 'POST', { p_codigo: k.codigo, p_prenda: k.prenda, p_color: k.color || null, p_talla: k.talla, p_cantidad: k.cantidad, p_estado: estado });
    showToast(`${k.codigo}: va en ${estado}`, 'success', 5000);
    await kaAbrir(k.codigo);
  } catch (e) { ka.ocupado = false; showToast(String(e.message || e), 'error', 9000); }
}
async function kaPaso(i) { const p = ka.k && _kaPasos(ka.k.prenda, ka.k.color)[i]; if (p) return _kaPonerEstado(p); }
async function kaDividir() {
  const k = ka.k; if (!k || ka.ocupado) return;
  const n = parseInt((document.getElementById('ka-ap-n') || {}).value, 10);
  const cod = String((document.getElementById('ka-ap-c') || {}).value || '').trim().toUpperCase();
  if (!(n >= 1 && n < k.cantidad)) { showToast(`Se pueden apartar de 1 a ${k.cantidad - 1}`, 'warn'); return; }
  if (!/^K[A-Z]{2}$/.test(cod)) { showToast('Escriba el código de la etiqueta en blanco (3 letras, empieza con K)', 'warn', 7000); return; }
  if (!(await confirmar(`¿Apartar ${n} a ${cod}? En ${k.codigo} quedan ${k.cantidad - n}.`))) return;
  ka.ocupado = true;
  try {
    await supaFetch('rpc/etiqueta_k_dividir', 'POST', { p_codigo: k.codigo, p_nueva: cod, p_cantidad: n });
    showToast(`${cod}: ${n} · ${k.codigo}: quedan ${k.cantidad - n}`, 'success', 8000);
    await kaAbrir(k.codigo);
  } catch (e) { ka.ocupado = false; showToast(String(e.message || e), 'error', 9000); }
}
function kaCorregir() { ka.corrigiendo = true; _kaPintar(); _kaUsados().then(() => ka.corrigiendo && _kaPintar()); }
function kaNoCorregir() { ka.corrigiendo = false; _kaPintar(); }
async function kaGuardar() {
  if (ka.ocupado || !ka.k) return;
  const v = ka.val, n = parseInt(v.cantidad, 10);
  if (!String(v.prenda || '').trim()) { showToast('Falta la prenda', 'warn'); return; }
  if (!String(v.talla || '').trim()) { showToast('Falta la talla', 'warn'); return; }
  if (!(n >= 1 && n <= 500)) { showToast('La cantidad va de 1 a 500', 'warn'); return; }
  ka.ocupado = true; _kaPintar();
  try {
    await supaFetch('rpc/etiqueta_k_asignar', 'POST', {
      p_codigo: ka.k.codigo, p_prenda: v.prenda, p_color: v.color || null, p_talla: v.talla,
      p_cantidad: n, p_estado: v.estado || null,
    });
    _kaRecordar({ codigo: ka.k.codigo, prenda: v.prenda.trim(), color: String(v.color || '').trim(), talla: String(v.talla).trim().toUpperCase(), cantidad: n, estado: String(v.estado || '').trim().toLowerCase() });
    ka.usados = null;
    showToast(`${ka.k.codigo}: ${_kaResumen({ ...v, cantidad: n })}`, 'success', 6000);
    // v3.139 (Javier, 23-dic): si ese paso tiene operaciones, queda la ficha abierta para decir en cuál va.
    const _cod = ka.k.codigo, _paso = _kaPasoDe(v.estado, _kaPasos(v.prenda, v.color));
    ka.ocupado = false; ka.corrigiendo = false; await kaAbrir(_cod);   // v3.147: queda en la ficha del bulto
  } catch (e) {
    ka.ocupado = false; _kaPintar();
    const msg = String(e.message || e);
    showToast(/etiqueta_k_asignar|PGRST202|404/.test(msg) ? 'Falta poner al día la base (v3.121). Avise a Javier.' : msg, 'error', 9000);
  }
}
async function kaQuitar() {
  if (!ka.k) return;
  const cod = ka.k.codigo;
  const motivo = await pedirTexto(`¿Por qué se deja en blanco la etiqueta ${cod}?\n\nQueda anotado. Puede dejarlo vacío.`);
  if (motivo === null) return;
  try {
    await supaFetch('rpc/etiqueta_k_quitar_asignacion', 'POST', { p_codigo: cod, p_motivo: String(motivo).trim() || null });
    showToast(`${cod} quedó en blanco`, 'success');
    kaAbrir(cod);
  } catch (e) { showToast(String(e.message || e), 'error', 9000); }
}
// «Entró a bodega» desde una etiqueta K suelta (v3.141): toda o una parte.
async function kaABodega() {
  const k = ka.k; if (!k || ka.ocupado) return;
  if (!_kaCodPrenda(k.prenda, k.color) || !/^T\d{1,2}$/.test(String(k.talla || ''))) {
    showToast('Para pasarla a bodega, primero corrija la prenda y la talla: Más opciones → Corregir los datos.', 'warn', 9000); return;
  }
  const txt = await pedirTexto(`¿Cuántas prendas entraron a bodega?\n\nLa etiqueta ${k.codigo} tiene ${k.cantidad}.`, k.cantidad);
  if (txt === null) return;
  const n = parseInt(String(txt).trim(), 10);
  if (!(n >= 1 && n <= k.cantidad)) { showToast(`Pueden entrar de 1 a ${k.cantidad}.`, 'warn', 6000); return; }
  if (!ka.k || ka.k.codigo !== k.codigo || ka.ocupado) return;
  ka.ocupado = true;
  try {
    const r = await supaFetch('rpc/etiqueta_k_a_bodega', 'POST', { p_codigo: k.codigo, p_cantidad: n });
    showToast(r && r.resto > 0 ? `${k.codigo}: entraron ${n} a bodega. Quedan ${r.resto} en la etiqueta.` : `${k.codigo}: entraron ${n} a bodega.`, 'success', 8000);
    await kaAbrir(k.codigo);
  } catch (e) {
    ka.ocupado = false;
    const msg = String((e && e.message) || e);
    showToast(/etiqueta_k_a_bodega|PGRST202/.test(msg) ? 'Falta poner al día la base (v3.141). Avise a Javier.' : msg, 'error', 9000);
  }
}
async function kaBodegaDeshacer() {
  const k = ka.k; if (!k || ka.ocupado || !ka.entro) return;
  if (!(await confirmar(`¿Sacar de bodega ${ka.entro.cantidad === 1 ? 'la prenda' : 'las ' + ka.entro.cantidad} de ${k.codigo}?\n\nVuelven a producción y la etiqueta queda como estaba.`))) return;
  if (!ka.k || ka.k.codigo !== k.codigo || ka.ocupado) return;
  ka.ocupado = true;
  try {
    await supaFetch('rpc/etiqueta_k_bodega_deshacer', 'POST', { p_codigo: k.codigo });
    showToast(`${k.codigo}: se sacó de bodega`, 'success', 6000);
    await kaAbrir(k.codigo);
  } catch (e) { ka.ocupado = false; showToast(String((e && e.message) || e), 'error', 9000); }
}
