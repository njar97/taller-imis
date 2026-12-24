// ══════════════════════════════════════════════════════════════════════
// ETIQUETA K NUEVA: ASIGNAR AL ESCANEAR (v3.121, Javier 22-dic)
// «Que la cámara de QR, cuando escanee un sticker nuevo, ahí pueda asignarle
// una cantidad de una determinada prenda y el estado que está, escribiendo en
// una caja o que me sugiera según los últimos que haya elegido.»
// Sale cuando se escanea (o se escribe) una K que no es de ningún bulto.
// Cada campo es una caja de texto con chips de sugerencias: lo último que se
// eligió en este teléfono, lo más usado en la base y lo de siempre.
// No mueve bodega, no crea bultos, no anota operaciones ni pago.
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
  let k = null;
  try {
    const r = await supaFetch('etiqueta_k', 'GET', null, `?codigo=eq.${encodeURIComponent(String(codigo).toUpperCase())}&select=*&limit=1`);
    k = (r && r[0]) || null;
  } catch (e) { showToast('No se pudo leer la etiqueta: ' + (e.message || e), 'error', 8000); return; }
  if (!k) { showToast(`No hay ninguna etiqueta ${codigo}.`, 'error', 7000); return; }
  if (k.anulada) { showToast(`La etiqueta ${k.codigo} está anulada. No la use.`, 'warn', 10000); return; }
  ka.k = k; ka.corrigiendo = !k.prenda; ka.ocupado = false; ka.mas = false;
  ka.val = k.prenda ? { prenda: k.prenda, color: k.color || '', talla: k.talla || '', cantidad: k.cantidad || '', estado: k.estado || '' } : { prenda: '', color: '', talla: '', cantidad: '', estado: '' };
  _kaPintar();
  _kaUsados().then(() => { if (ka.k && ka.k.codigo === k.codigo && ka.corrigiendo) _kaPintar(); });
}
// ── v3.133 (Javier, 23-dic): la MISMA ficha para un bulto del corte ─────────────────
// Arriba qué es; en medio «¿En qué paso va?» (un toque y lo anterior queda hecho, sin nombre ni pago);
// abajo, la lista de siempre para anotar quién lo hizo o pasarlo a bodega.
let kaB = null;
async function kaAbrirBulto(bultoId) {
  const b = (typeof produccionData !== 'undefined' ? produccionData : []).find(x => x.produccion_bulto_id === bultoId);
  if (!b) { showToast('No se encontró ese bulto.', 'error', 6000); return; }
  ka.k = null; kaB = { id: bultoId, b, etapas: null, ocupado: false };
  _kaPintarBulto();
  try {
    const [et, reg] = await Promise.all([
      supaFetch('vw_bulto_etapas', 'GET', null, `?produccion_bulto_id=eq.${bultoId}&order=orden&limit=60`),
      supaFetch('produccion_registro_operacion', 'GET', null, `?produccion_bulto_id=eq.${bultoId}&tipo=eq.normal&select=operacion_id&limit=500`).catch(() => []),
    ]);
    kaB.etapas = et || []; kaB.hechas = new Set((reg || []).map(r => r.operacion_id));
  }
  catch (e) { kaB.etapas = []; showToast('No se cargaron los pasos: ' + (e.message || e), 'error', 7000); }
  if (kaB && kaB.id === bultoId) _kaPintarBulto();
}
function _kaPintarBulto() {
  if (!kaB) return;
  const m = _kaModal(), b = kaB.b, et = kaB.etapas;
  const codigo = String(b.codigo_bulto || '').split('-')[0];
  const nombre = (b.cod_prenda && typeof CATALOGO !== 'undefined' && CATALOGO[b.cod_prenda] && CATALOGO[b.cod_prenda].nombre) || b.cod_prenda || '';
  const talla = typeof prodTalla2026 === 'function' ? (prodTalla2026(b.cod_prenda, b.talla_key_salida) || '') : '';
  const cant = Number(b.cantidad_final || b.cantidad_original) || 0;
  const sigue = et && et.find(e => !e.registro_id);
  const fin = b.estado_manual === 'terminado';
  const pasos = !et ? '<div class="ka-nota">Cargando pasos…</div>' : !et.length ? '<div class="ka-nota">Este bulto no tiene pasos.</div>'
    : `<div class="ka-campo"><label>Va en</label>
      <div class="ka-sug" style="flex-wrap:wrap;overflow:visible">${et.map((e, i) => {
        const hecho = !!e.registro_id, aqui = sigue && e.operacion_id === sigue.operacion_id;
        return _kaChip(e.operacion_nombre, hecho, aqui, hecho || aqui ? '' : `kaBultoVaEn(${i})`);
      }).join('')}</div>
      ${(() => { const ops = sigue && typeof prodDetalleDe !== 'undefined' ? (prodDetalleDe[sigue.operacion_id] || []) : []; const hs = kaB.hechas || new Set();
        const prim = ops.findIndex(o => !hs.has(o.id));
        return ops.length ? `<div class="ka-sug" style="flex-wrap:wrap;overflow:visible;margin-top:8px">${ops.map((o, j) => _kaChip(o.nombre, hs.has(o.id), j === prim, hs.has(o.id) || j === prim ? '' : `kaBultoOper(${j})`)).join('')}</div>` : ''; })()}
      ${fin ? '<div class="ka-nota">Ya está en bodega.</div>' : !sigue ? '<div class="ka-nota">Falta pasarlo a bodega.</div>' : ''}</div>`;
  m.innerHTML = `<div class="modal-content ka-hoja">
    <div class="ka-cab"><span class="ka-cod">${_kaEsc(codigo)}</span><span class="ka-sub">Corte ${_kaEsc(b.codigo_corte || '')}</span>
      <button type="button" class="ka-x" onclick="kaCerrar()" aria-label="Cerrar">✕</button></div>
    <div class="ka-ya"><strong>${_kaEsc(nombre)} ${_kaEsc(talla)} · ${cant}</strong></div>
    ${pasos}
    <div class="ka-bot"><button type="button" class="btn btn-ghost" onclick="kaBultoDetalle()">Más opciones</button>
      <button type="button" class="btn btn-primary" onclick="kaCerrar()">Listo</button></div></div>`;
}
async function kaBultoVaEn(i) {
  if (!kaB || kaB.ocupado || !kaB.etapas) return;
  const hasta = kaB.etapas[i], id = kaB.id;
  const marcar = kaB.etapas.filter(e => !e.registro_id && e.orden < hasta.orden);
  if (!hasta || !marcar.length) return;
  if (!(await confirmar(`¿Va en «${hasta.operacion_nombre}»? Lo de antes queda hecho.`))) return;
  kaB.ocupado = true;
  try {
    const n = Number(kaB.b.cantidad_final || kaB.b.cantidad_original) || 0;
    await supaFetch('produccion_registro_operacion', 'POST', marcar.map(e => ({
      produccion_bulto_id: id, operacion_id: e.operacion_id, operaria: 'Conteo (estimado)',
      fecha: hoyLocal(), cantidad_realizada: n, tipo: 'normal',
      observaciones: 'Marcado con «¿En qué paso va?»; sin nombre ni pago',
    })));
    showToast(`Va en ${hasta.operacion_nombre}`, 'success', 5000);
    if (typeof prodRecargarEnSuLugar === 'function') { try { await prodRecargarEnSuLugar(id, false); } catch (_) { /* la ficha igual se actualiza */ } }
    if (kaB && kaB.id === id) await kaAbrirBulto(id);
  } catch (e) { if (kaB) kaB.ocupado = false; showToast('No se guardó: ' + (e.message || e), 'error', 8000); }
}
// Va en una operación de más adelante dentro del paso: las de antes (y los pasos de antes) quedan hechas, sin nombre ni pago.
async function kaBultoOper(j) {
  if (!kaB || kaB.ocupado || !kaB.etapas) return;
  const id = kaB.id, sigue = kaB.etapas.find(e => !e.registro_id); if (!sigue) return;
  const ops = (typeof prodDetalleDe !== 'undefined' && prodDetalleDe[sigue.operacion_id]) || [], hs = kaB.hechas || new Set();
  const hasta = ops[j]; if (!hasta) return;
  const marcar = [...kaB.etapas.filter(e => !e.registro_id && e.orden < sigue.orden).map(e => e.operacion_id), ...ops.slice(0, j).filter(o => !hs.has(o.id)).map(o => o.id)];
  if (!marcar.length) return;
  if (!(await confirmar(`¿Va en «${hasta.nombre}»? Lo de antes queda hecho.`))) return;
  kaB.ocupado = true;
  try {
    const n = Number(kaB.b.cantidad_final || kaB.b.cantidad_original) || 0;
    await supaFetch('produccion_registro_operacion', 'POST', marcar.map(op => ({
      produccion_bulto_id: id, operacion_id: op, operaria: 'Conteo (estimado)', fecha: hoyLocal(), cantidad_realizada: n, tipo: 'normal',
      observaciones: 'Marcado con «Va en»; sin nombre ni pago' })));
    showToast(`Va en ${hasta.nombre}`, 'success', 5000);
    if (typeof prodRecargarEnSuLugar === 'function') { try { await prodRecargarEnSuLugar(id, false); } catch (_) { /* la ficha igual se actualiza */ } }
    if (kaB && kaB.id === id) await kaAbrirBulto(id);
  } catch (e) { if (kaB) kaB.ocupado = false; showToast('No se guardó: ' + (e.message || e), 'error', 8000); }
}
function kaBultoDetalle() {
  const id = kaB && kaB.id; if (!id) return;
  kaCerrar();
  prodAbrirBultoElegido(id);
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
    const paso = _kaPasoDe(k.estado), ip = KA_PASOS.indexOf(paso);
    const ops = paso ? _kaOpsDePaso(k.prenda, k.color, paso) : [], act = String(k.estado || '').split(' · ')[1] || '';
    const io = ops.findIndex(o => o.toLowerCase() === act.toLowerCase());
    m.innerHTML = `<div class="modal-content ka-hoja">${cab}
      <div class="ka-ya"><strong>${_kaEsc(_kaResumen({ ...k, estado: '' }))}</strong></div>
      <div class="ka-campo"><label>Va en</label>
        <div class="ka-sug" style="flex-wrap:wrap;overflow:visible">${KA_PASOS.map((p, i) => _kaChip(p, i < ip, i === ip, `kaPaso(${i})`)).join('')}</div>
        ${ops.length ? `<div class="ka-sug" style="flex-wrap:wrap;overflow:visible;margin-top:8px">${ops.map((o, j) => _kaChip(o, io >= 0 && j < io, j === io, `kaOper(${j})`)).join('')}</div>` : ''}</div>
      ${ka.mas ? `${k.cantidad > 1 ? `<div class="ka-campo"><label for="ka-ap-n">Apartar una parte</label>
        <div style="display:flex;gap:8px;align-items:center"><input id="ka-ap-n" type="number" inputmode="numeric" min="1" max="${k.cantidad - 1}" placeholder="Cuántas" style="flex:1;min-width:0">
        <input id="ka-ap-c" type="text" autocomplete="off" autocapitalize="characters" maxlength="3" placeholder="A la etiqueta" style="flex:1;min-width:0">
        <button type="button" class="btn btn-ghost" onclick="kaDividir()">Apartar</button></div></div>` : ''}
      <div class="ka-bot"><button type="button" class="btn btn-ghost" onclick="kaQuitar()">Quitar</button>
        <button type="button" class="btn btn-ghost" onclick="kaCorregir()">Corregir</button></div>` : ''}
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
    : c.k === 'estado' ? KA_PASOS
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
function kaSalio(campo) { if ((campo === 'prenda' || campo === 'color') && _kaPlan()) { _kaCuadrar(); _kaPintar(); } }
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
  const pp = pasos.find(x => String(x.nombre).toLowerCase() === String(paso || '').toLowerCase());
  return pp && typeof prodDetalleDe !== 'undefined' ? (prodDetalleDe[pp.id] || []).map(x => x.nombre) : [];
}
function _kaPasoDe(estado) { const p = String(estado || '').split(' · ')[0].toLowerCase(); return KA_PASOS.find(x => x.toLowerCase() === p) || null; }
async function kaOper(j) {
  const k = ka.k, paso = k && _kaPasoDe(k.estado); if (!k || !paso || ka.ocupado) return;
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
async function kaPaso(i) { const p = KA_PASOS[i]; if (p) return _kaPonerEstado(p); }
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
    const _cod = ka.k.codigo, _paso = _kaPasoDe(v.estado);
    if (_paso && _kaOpsDePaso(v.prenda, v.color, _paso).length) { ka.ocupado = false; ka.corrigiendo = false; await kaAbrir(_cod); }
    else kaCerrar();
  } catch (e) {
    ka.ocupado = false; _kaPintar();
    const msg = String(e.message || e);
    showToast(/etiqueta_k_asignar|PGRST202|404/.test(msg) ? 'Falta poner al día la base (v3.121). Avise a Javier.' : msg, 'error', 9000);
  }
}
async function kaQuitar() {
  if (!ka.k) return;
  const motivo = prompt(`¿Por qué se quita lo de ${ka.k.codigo}? (queda anotado)`);
  if (motivo === null) return;
  try {
    await supaFetch('rpc/etiqueta_k_quitar_asignacion', 'POST', { p_codigo: ka.k.codigo, p_motivo: motivo || null });
    showToast(`${ka.k.codigo} quedó sin asignar`, 'success');
    kaAbrir(ka.k.codigo);
  } catch (e) { showToast(String(e.message || e), 'error', 9000); }
}
