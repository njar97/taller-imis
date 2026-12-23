// ══════════════════════════════════════════════════════════════════════
// ETIQUETAS K DE BULTO (v3.118) — Brother TD-4210D, rollo chico 51 × 26 mm
// Código de 3 letras (K + 2) + QR del bulto + renglones para escribir talla y
// cantidad a mano. El dibujo copia el de lote_conteo_21nov.py (382 × 156 px,
// 203 dpi, zona segura 26–378 × 0–142).
// Antes de imprimir se pregunta DE DÓNDE SALE (Javier, 21-dic):
//   · de un corte     → se elige el bulto; el QR abre ese bulto
//   · sin corte       → se imprime, pero queda en «Revisar»
//   · bodega / 2025   → se lleva la cuenta para que no salga dos veces
// La base reparte los códigos (rpc/etiqueta_k_imprimir): nunca se repiten.
// ══════════════════════════════════════════════════════════════════════

const EK = { X0: 26, X1: 378, Y0: 0, Y1: 142, PAD: 3, MOD: 3, QUIET: 2 };
const EK_ORIGEN = {
  produccion: 'De un corte',
  sin_corte: 'De producción',
  bodega: 'De bodega o del año pasado',
};
let ek = {
  cargado: false, prendas: [], bultos: [], tandas: [], viejas: new Map(),
  cod: null, talla: null, origen: null, corte: null, sel: new Set(), n: 1, cant: '', nota: '', ocupado: false, verHist: false,
};

// ── Dibujo ────────────────────────────────────────────────────────────────
function _ekCargarQR() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
    s.onload = () => ok(); s.onerror = () => mal(new Error('No se pudo preparar el QR. Revise el internet.'));
    document.head.appendChild(s);
  });
}
// Igual que disenio.url_qr(id8, 'b'): todo en mayúscula para que el QR salga chico (v3, corrección Q).
function ekUrlQR(id8) { return 'HTTPS://UNIFORMES.IMELTEX.COM.SV/B/' + String(id8).toUpperCase(); }

// v3.126 (Javier, 23-dic): talla y cantidad salen ya impresas; si no se saben, queda el renglón para escribir.
function ekDibujar(codigo, id8, talla, cant) {
  const cv = document.createElement('canvas');
  cv.width = 382; cv.height = 156;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#000';
  const F = t => `bold ${t}px Arial, "Liberation Sans", Helvetica, sans-serif`;
  const caja = (t, s) => { ctx.font = F(t); const m = ctx.measureText(s); return { x0: -m.actualBoundingBoxLeft, x1: m.actualBoundingBoxRight, arriba: m.actualBoundingBoxAscent, abajo: m.actualBoundingBoxDescent }; };
  const IX1 = EK.X1 - EK.PAD, IY0 = EK.Y0 + EK.PAD, IY1 = EK.Y1 - EK.PAD, IX0 = EK.X0 + EK.PAD;

  // QR arriba a la derecha
  const qr = window.qrcode(3, 'Q');
  qr.addData(ekUrlQR(id8), 'Alphanumeric');
  qr.make();
  const n = qr.getModuleCount(), lado = n * EK.MOD, quiet = EK.QUIET * EK.MOD;
  const qx = EK.X1 - quiet - lado, qy = EK.Y0 + quiet + 1;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(qx + c * EK.MOD, qy + r * EK.MOD, EK.MOD, EK.MOD);

  // «Escanee para / anotar su trabajo» bajo el QR
  const I1 = 'Escanee para', I2 = 'anotar su trabajo', t = 16;
  const c1 = caja(t, I1), c2 = caja(t, I2);
  const yb2 = IY1 - c2.abajo, yb1 = yb2 - (c1.abajo + 4 + c2.arriba);
  ctx.font = F(t); ctx.textBaseline = 'alphabetic';
  ctx.fillText(I1, IX1 - c1.x1, yb1); ctx.fillText(I2, IX1 - c2.x1, yb2);
  const colX0 = Math.min(IX1 - Math.max(c1.x1 - c1.x0, c2.x1 - c2.x0), qx - quiet);
  const xd = colX0 - 7, xl = IX0, xr = xd - 5;

  // Código grande
  let G = 60;
  while (G > 20 && (caja(G, codigo).x1 - caja(G, codigo).x0) > xr - xl) G--;
  const ck = caja(G, codigo), base = IY0 + 2 + ck.arriba;
  ctx.font = F(G); ctx.fillText(codigo, xl - ck.x0, base);
  const y = Math.round(base + ck.abajo + 7);
  ctx.fillRect(xl, y, xd + 2 - xl, 2);           // raya bajo el código
  ctx.fillRect(xd, y, 2, IY1 - y);               // raya vertical

  // Renglones para escribir a mano
  const tr = 19, yb = IY1 - 6, medio = xl + Math.floor((xr - xl) / 2) + 6, cap = caja(tr, 'H').arriba;
  const yRot = y + 2 + 6 + cap;
  for (const [x0, x1, rot, val] of [[xl, medio - 8, 'Talla', String(talla || '').replace(/^T/i, '')], [medio, xr, 'Cant.', cant > 0 ? String(cant) : '']]) {
    ctx.font = F(tr); ctx.fillText(rot, x0, yRot);
    ctx.fillRect(x0, yb, x1 - x0 + 1, 2);
    if (!val) continue;
    let tv = Math.min(40, yb - 4 - yRot - 5);
    while (tv > 14 && (caja(tv, val).x1 - caja(tv, val).x0) > x1 - x0 - 4) tv--;
    const cvl = caja(tv, val);
    ctx.font = F(tv); ctx.fillText(val, x0 + Math.round((x1 - x0 - (cvl.x1 - cvl.x0)) / 2) - cvl.x0, yb - 5);
  }
  // Blanco y negro puro (la Brother no imprime grises)
  const img = ctx.getImageData(0, 0, cv.width, cv.height), px = img.data;
  for (let i = 0; i < px.length; i += 4) { const v = px[i] < 128 ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ── Carga ─────────────────────────────────────────────────────────────────
async function ekCargar() {
  // v3.127: si la lista de tandas falla (internet o base ocupada) se intenta otra vez; un tropiezo no deja la hoja trabada.
  const leerTandas = () => supaFetch('vw_etiqueta_k', 'GET', null, '?order=creado_en.desc&limit=60');
  let [plan, bultos, tandas, origen] = await Promise.all([
    supaFetch('vw_plan_produccion', 'GET', null, '?select=cod_prenda,nombre_prenda,talla_2026&limit=500').catch(() => []),
    supaFetch('vw_produccion_estado', 'GET', null, '?produccion_bulto_id=not.is.null&codigo_corte=neq.SIM-DEMO&anulado=eq.false&select=produccion_bulto_id,codigo_bulto,codigo_corte,fecha_corte,numero_rollo,cod_prenda,talla_key_salida,cantidad_original,estado_manual&limit=3000').catch(() => []),
    leerTandas().catch(() => null),
    supaFetch('vw_etiqueta_bolsa_origen', 'GET', null, '?select=cod_prenda,talla,viejas_total&limit=1000').catch(() => []),
  ]);
  for (let i = 0; i < 2 && tandas === null; i++) { await new Promise(r => setTimeout(r, 1200)); tandas = await leerTandas().catch(() => null); }
  if (!prodEquivIdx) {
    try {
      const eq = await supaFetch('talla_equivalencia', 'GET', null, '?select=cod_prenda,talla_vieja,talla_2026,largo_2026_cm');
      prodEquivIdx = new Map((eq || []).map(e => [e.cod_prenda + '|' + e.talla_vieja, e]));
    } catch (_) { prodEquivIdx = new Map(); }
  }
  const c = x => (x === 'B' ? 'C' : x);
  const vistos = new Map();
  (plan || []).forEach(p => { const k = c(p.cod_prenda); if (!vistos.has(k)) vistos.set(k, { cod: k, nombre: p.nombre_prenda, tallas: new Set() }); vistos.get(k).tallas.add(p.talla_2026); });
  ek.prendas = [...vistos.values()].map(p => ({ ...p, tallas: [...p.tallas].sort((a, b) => (parseInt(a.slice(1), 10) || 99) - (parseInt(b.slice(1), 10) || 99)) }));
  ek.bultos = (bultos || []).map(b => ({ ...b, cod: c(b.cod_prenda), talla: prodTalla2026(b.cod_prenda, b.talla_key_salida) }));
  ek.tandas = tandas;   // null = no se pudo leer
  ek.viejas = new Map();
  (origen || []).forEach(o => { const k = c(o.cod_prenda) + '|' + o.talla; ek.viejas.set(k, (ek.viejas.get(k) || 0) + (Number(o.viejas_total) || 0)); });
  ek.cargado = tandas !== null || !!ek.prendas.length;
}
// Bulto → su K viva (si ya tiene)
function ekKDe(bultoId) {
  for (const t of ek.tandas || []) if (!t.anulada) for (const e of t.etiquetas || []) if (e.bulto === bultoId) return e.codigo;
  return null;
}
function ekBodegaLibre(cod, talla) {
  const usadas = (ek.tandas || []).filter(t => t.origen === 'bodega' && !t.anulada && t.cod_prenda === cod && t.talla_2026 === talla)
    .reduce((s, t) => s + (Number(t.piezas) || 0), 0);
  return Math.max((ek.viejas.get(cod + '|' + talla) || 0) - usadas, 0);
}

// ── Pantalla ──────────────────────────────────────────────────────────────
// v3.126 (Javier, 23-dic): las etiquetas K ya NO van en la pantalla de etiquetas de bolsa.
// Tienen su propia hoja, que se abre desde la cámara («Imprimir etiquetas K nuevas»).
function ekAbierta() { const m = document.getElementById('ek-modal'); return !!m && m.style.display !== 'none'; }
function ekRender() {
  let m = document.getElementById('ek-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'ek-modal'; m.className = 'modal ek-modal'; m.style.display = 'none';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    document.body.appendChild(m);
  }
  if (m.style.display === 'none') return;
  const arriba = m.scrollTop;
  m.innerHTML = `<div class="ek-hoja etq"><div class="ek-cab"><strong>Etiquetas K de bulto</strong><button type="button" class="ek-x" onclick="ekCerrar()" aria-label="Cerrar">✕</button></div>${ekHtml()}</div>`;
  m.scrollTop = arriba;
}
async function ekAbrir() {
  ekRender();
  const m = document.getElementById('ek-modal');
  m.style.display = 'flex'; m.scrollTop = 0;
  ekRender();
  // La impresora y la temporada las lleva la pantalla de etiquetas: se preparan sin mostrarla.
  if (typeof etq !== 'undefined' && !etq.temporadaId && typeof initEtiquetasBolsa === 'function') { try { await initEtiquetasBolsa(); } catch (_) { /* se avisa al imprimir */ } }
  if (!ek.cargado) { try { await ekCargar(); } catch (e) { showToast('No se cargó: ' + e.message, 'error'); } }
  ekRender();
}
async function ekReintentar() { ek.cargado = false; ekRender(); try { await ekCargar(); } catch (e) { showToast('No se cargó: ' + e.message, 'error'); } ek.cargado = true; ekRender(); }
function ekCerrar() { const m = document.getElementById('ek-modal'); if (m) m.style.display = 'none'; }
function ekPrenda(cod) { ek.cod = ek.cod === cod ? null : cod; ek.talla = null; ek.corte = null; ekRender(); }
function ekTalla(t) { ek.talla = ek.talla === t ? null : t; ek.corte = null; ekRender(); }
// v3.128 (Javier, 23-dic): de dónde viene es OPCIONAL y por corte en general, no por bulto. Lo que vale es la etiqueta.
function ekCorte(c) { ek.corte = ek.corte === c ? null : c; ekRender(); }
function ekCortesDe() {
  const m = new Map();
  ek.bultos.filter(b => b.cod === ek.cod && b.talla === ek.talla && b.codigo_corte).forEach(b => { if (!m.has(b.codigo_corte)) m.set(b.codigo_corte, b.fecha_corte); });
  return [...m.entries()].sort((a, b) => String(b[1]).localeCompare(String(a[1]))).map(([c, f]) => ({ clave: 'corte ' + c + (f ? ' · ' + new Date(String(f).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-SV', { day: 'numeric', month: 'short' }) : ''), }));
}
function ekOrigen(o) { ek.origen = o; ek.sel = new Set(); ek.n = 1; ek.cant = ''; ek.nota = ''; ekRender(); }
function ekTocarBulto(id) { if (ek.sel.has(id)) ek.sel.delete(id); else ek.sel.add(id); ekRender(); }
function ekCambiarN(d) { ek.n = Math.min(Math.max((ek.n || 1) + d, 1), 100); ekRender(); }

function ekBultosDe() {
  return ek.bultos.filter(b => b.cod === ek.cod && b.talla === ek.talla)
    .sort((a, b) => (a.estado_manual === 'terminado') - (b.estado_manual === 'terminado') || String(b.fecha_corte).localeCompare(String(a.fecha_corte)) || (a.numero_rollo - b.numero_rollo));
}

function ekHtml() {
  if (!ek.cargado) return `<div class="text-muted" style="padding:20px;text-align:center">Cargando bultos…</div>`;
  if (ek.tandas === null) return `<div class="etq-nota">No se pudo cargar la lista de etiquetas K. Revise el internet.</div><button type="button" class="btn btn-primary" style="width:100%;min-height:48px" onclick="ekReintentar()">Volver a intentar</button>`;
  const p = ek.prendas.find(x => x.cod === ek.cod);
  const chip = (sel, txt, fn) => `<button type="button" class="etq-chip${sel ? ' sel' : ''}" onclick="${fn}">${etqEsc(txt)}</button>`;
  const prendas = ek.prendas.map(x => chip(x.cod === ek.cod, String(x.nombre || x.cod).charAt(0) + String(x.nombre || x.cod).slice(1).toLowerCase(), `ekPrenda('${x.cod}')`)).join('');
  const tallas = p ? p.tallas.map(t => chip(t === ek.talla, t, `ekTalla('${t}')`)).join('') : '';
  const listo = p && ek.talla;
  return `
    <div class="etq-nota" style="margin-top:0">Se pegan en el bulto. Salen con la talla y la cantidad ya impresas.</div>
    ${ekRevisarHtml()}
    <div class="ek-paso"><span class="ek-num">1</span> ¿Qué prenda y talla?</div>
    <div class="etq-tipos ek-chips">${prendas}${chip(ek.cod === 'BLANCO', 'En blanco', "ekPrenda('BLANCO')")}</div>
    ${p ? `<div class="etq-tipos ek-chips">${tallas}</div>` : ''}
    ${listo ? ekDetalleHtml() : ''}
    ${ek.cod === 'BLANCO' ? `<div class="ek-fila">
      <span class="ek-n"><button type="button" onclick="ekCambiarN(-1)" aria-label="Menos">−</button><b>${ek.n}</b><button type="button" onclick="ekCambiarN(1)" aria-label="Más">+</button></span>
      <span>etiquetas en blanco</span></div>
      <button type="button" class="btn btn-primary ek-imp" ${ek.ocupado ? 'disabled' : ''} onclick="ekImprimirBlanco()"><strong>${ek.ocupado ? 'Mandando…' : 'Imprimir'}</strong><small>${ek.n} en blanco</small></button>` : ''}
    ${ekAdminHtml()}`;
}

function ekDetalleHtml() {
  const bod = ek.corte === 'bodega';
  const libre = bod ? ekBodegaLibre(ek.cod, ek.talla) : null;
  const cant = parseInt(ek.cant, 10) || 0, total = cant * ek.n;
  const pasa = libre != null && total > libre;
  const chip = (c, txt) => `<button type="button" class="etq-chip${ek.corte === c ? ' sel' : ''}" onclick="ekCorte('${c.replace(/'/g, '')}')">${etqEsc(txt)}</button>`;
  const cortes = ekCortesDe().map(c => chip(c.clave, c.clave)).join('') + chip('bodega', 'Bodega o año pasado');
  return `<div class="ek-paso"><span class="ek-num">2</span> ¿Cuántas etiquetas y cuántas prendas lleva cada bulto?</div>
    <div class="ek-fila">
      <span class="ek-n"><button type="button" onclick="ekCambiarN(-1)" aria-label="Menos">−</button><b>${ek.n}</b><button type="button" onclick="ekCambiarN(1)" aria-label="Más">+</button></span>
      <span>etiquetas de</span>
      <input type="number" inputmode="numeric" min="1" max="500" class="ek-cant" value="${etqEsc(ek.cant)}" placeholder="0" oninput="ek.cant=this.value;ekPintarAviso()" aria-label="Prendas por bulto">
      <span>prendas</span>
    </div>
    <div class="ek-paso" style="font-weight:400;color:#5b6b7b">¿De dónde viene? Si se sabe (no es obligatorio)</div>
    <div class="etq-tipos ek-chips">${cortes}</div>
    <input type="text" class="ek-nota" value="${etqEsc(ek.nota)}" placeholder="Nota (opcional)" oninput="ek.nota=this.value">
    <div id="ek-aviso">${ekAvisoHtml(libre, total, pasa)}</div>
    ${ekBotonHtml(cant > 0 ? ek.n : 0, cant > 0 ? `${ek.n} etiqueta${ek.n === 1 ? '' : 's'} · ${etqNum(total)} prendas` : 'Ponga cuántas prendas lleva cada bulto')}`;
}
function ekAvisoHtml(libre, total, pasa) {
  if (ek.corte === 'bodega') return pasa
    ? `<div class="ek-aviso">⚠ En bodega quedan <b>${etqNum(libre)}</b> del año pasado sin etiqueta K y está pidiendo <b>${etqNum(total)}</b>. Se imprime, pero queda en «Revisar».</div>`
    : `<div class="ek-info">Del año pasado en bodega quedan <b>${etqNum(libre)}</b> sin etiqueta K. No suma a producción.</div>`;
  return '';
}
function ekPintarAviso() {
  const el = document.getElementById('ek-aviso');
  if (!el) return;
  const libre = ek.corte === 'bodega' ? ekBodegaLibre(ek.cod, ek.talla) : null;
  const total = (parseInt(ek.cant, 10) || 0) * ek.n;
  el.innerHTML = ekAvisoHtml(libre, total, libre != null && total > libre);
  const b = document.getElementById('ek-imprimir');
  if (b) { b.disabled = !(total > 0) || ek.ocupado; b.querySelector('small').textContent = total > 0 ? `${ek.n} etiqueta${ek.n === 1 ? '' : 's'} · ${etqNum(total)} prendas` : 'Ponga cuántas prendas lleva cada bulto'; }
}
function ekBotonHtml(n, sub) {
  return `<button type="button" id="ek-imprimir" class="btn btn-primary ek-imp" ${!n || ek.ocupado ? 'disabled' : ''} onclick="ekImprimir()">
    <strong>${ek.ocupado ? 'Mandando…' : 'Imprimir'}</strong><small>${etqEsc(sub)}</small></button>`;
}

function ekQuien(u) { return etqEsc(String(u || '').split('@')[0]); }
function ekCuando(f) { return etqEsc(new Date(f).toLocaleString('es-SV', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })); }
function ekPrendaNombre(cod) { if (cod === 'BLANCO') return 'En blanco'; const p = ek.prendas.find(x => x.cod === cod); return p ? String(p.nombre).charAt(0) + String(p.nombre).slice(1).toLowerCase() : cod; }
function ekCodigos(t) {
  const c = (t.etiquetas || []).map(e => e.codigo);
  return c.length > 3 ? `${c[0]} a ${c[c.length - 1]}` : c.join(', ');
}
function ekRevisarHtml() {
  const lista = (ek.tandas || []).filter(t => t.revisar && !t.anulada);
  if (!lista.length) return '';
  const admin = (typeof auditCache !== 'undefined' && auditCache.rolDelUser) === 'admin';
  return `<div class="etq-ct-rev"><strong>⚠ Revisar · ${lista.length} ${lista.length === 1 ? 'tanda' : 'tandas'} de etiquetas K</strong>${lista.map(t => `
    <div class="etq-ct-fila"><span><b>${etqEsc(ekCodigos(t))}</b> · ${etqEsc(ekPrendaNombre(t.cod_prenda))} ${etqEsc(t.talla_2026)} · ${ekQuien(t.usuario)} · ${ekCuando(t.creado_en)} · ${etqEsc(t.motivo || '')}${t.de_donde ? ` · dijo: «${etqEsc(t.de_donde)}»` : ''}</span>
      <span class="etq-ct-acc">${admin ? `<button type="button" class="btn btn-ghost btn-sm" onclick="ekRevisado('${t.tanda_id}')">Ya lo revisé</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="ekAnular('${t.tanda_id}')">Anular</button></span></div>`).join('')}</div>`;
}
// v3.138 (Javier, 23-dic): administrar etiquetas ya impresas, una por una (volver a sacar con el mismo código o anular).
function ekAdminHtml() {
  const lista = ek.impresas || [];
  return `<details class="ek-hist" ${ek.verAdmin ? 'open' : ''} ontoggle="ek.verAdmin=this.open;if(this.open&&!ek.impresas)ekAdminCargar()"><summary>Etiquetas impresas</summary>
    <input type="text" class="ek-nota" style="text-transform:uppercase" maxlength="3" value="${etqEsc(ek.buscaK || '')}" placeholder="Buscar código (KHB)" oninput="ekAdminBuscar(this.value)">
    <div id="ek-admin">${ekAdminFilas(lista)}</div></details>`;
}
function ekAdminFilas(lista) {
  if (!ek.impresas) return '<div class="text-muted" style="padding:8px 0">Cargando…</div>';
  if (!lista.length) return '<div class="text-muted" style="padding:8px 0">No hay.</div>';
  return lista.map(k => {
    const que = k.anulada ? 'anulada' : k.prenda ? [k.prenda, k.talla, k.cantidad].filter(Boolean).join(' · ') : 'en blanco';
    const libre = !k.prenda && !k.produccion_bulto_id;
    return `<div class="ek-h${k.anulada ? ' anulada' : ''}"><span><b>${etqEsc(k.codigo)}</b> · ${etqEsc(que)}</span>
      ${k.anulada ? '' : `<span><button type="button" class="btn btn-ghost btn-sm" onclick="ekUna('${k.codigo}','reimprimir')">Volver a sacar</button>${libre ? ` <button type="button" class="btn btn-ghost btn-sm" onclick="ekUna('${k.codigo}','anular')">Anular</button>` : ''}</span>`}</div>`;
  }).join('');
}
async function ekAdminCargar(codigo) {
  const filtro = codigo ? `&codigo=like.${encodeURIComponent(codigo)}*` : '';
  try { ek.impresas = await supaFetch('etiqueta_k', 'GET', null, `?select=codigo,prenda,talla,cantidad,anulada,produccion_bulto_id&order=codigo.desc&limit=30${filtro}`) || []; }
  catch (e) { ek.impresas = []; showToast('No se cargó: ' + e.message, 'error', 7000); }
  const el = document.getElementById('ek-admin');
  if (el) el.innerHTML = ekAdminFilas(ek.impresas);
}
let _ekBuscaT = null;
function ekAdminBuscar(v) {
  ek.buscaK = String(v || '').toUpperCase().replace(/[^A-Z]/g, '');
  clearTimeout(_ekBuscaT); _ekBuscaT = setTimeout(() => ekAdminCargar(ek.buscaK), 350);
}
async function ekUna(codigo, accion) {
  if (ek.ocupado) return;
  const sacar = accion === 'reimprimir';
  if (!(await confirmar(sacar ? `¿Volver a sacar ${codigo}? Sale con el mismo código.` : `¿Anular ${codigo}? Ese código ya no se usa.`))) return;
  if (sacar && (!etqPuedeMandar() || !(await etqRolloOk('chico')))) { if (!etqPuedeMandar()) showToast(etqMotivoNoLista() + '. No se mandó nada.', 'warn', 8000); return; }
  ek.ocupado = true;
  try {
    if (sacar) await _ekCargarQR();
    const r = await supaFetch('rpc/etiqueta_k_una', 'POST', { p_codigo: codigo, p_accion: accion });
    if (sacar) await ekMandar(r.tanda, [{ codigo: r.codigo, qr: r.qr, cantidad: r.cantidad }], true, r.talla || '');
    else showToast(`${codigo} anulada`, 'success', 5000);
  } catch (e) { showToast((sacar ? 'No se imprimió: ' : 'No se anuló: ') + e.message, 'error', 9000); }
  finally { ek.ocupado = false; await ekAdminCargar(ek.buscaK); }
}
function ekHistHtml() {
  const lista = (ek.tandas || []).slice(0, 15);
  if (!lista.length) return '';
  return `<details class="ek-hist" ${ek.verHist ? 'open' : ''} ontoggle="ek.verHist=this.open"><summary>Últimas tandas</summary>${lista.map(t => `
    <div class="ek-h${t.anulada ? ' anulada' : ''}"><span><b>${etqEsc(ekCodigos(t))}</b> · ${etqEsc(ekPrendaNombre(t.cod_prenda))} ${etqEsc(t.talla_2026)} · ${etqEsc(EK_ORIGEN[t.origen] || t.origen)} · ${ekQuien(t.usuario)} · ${ekCuando(t.creado_en)}${t.anulada ? ' · anulada' : t.impresa_en ? ' · salió' : ' · en espera'}</span>
      ${t.anulada ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="ekReponer('${t.tanda_id}')">Volver a imprimir</button>`}</div>`).join('')}</details>`;
}

// ── Imprimir ──────────────────────────────────────────────────────────────
// v3.136 (Javier, 23-dic): etiquetas K en blanco, para llenarlas después al escanearlas.
async function ekImprimirBlanco() {
  if (ek.ocupado || ek.cod !== 'BLANCO') return;
  if (!etqPuedeMandar()) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'warn', 8000); return; }
  const n = ek.n;
  const ok = await dialogoApp({ tipo: 'confirmar', titulo: 'Etiquetas en blanco', mensaje: `Van ${n} etiqueta${n === 1 ? '' : 's'} K en blanco.`, si: 'Sí, imprimir', no: 'Cancelar' });
  if (!ok || !(await etqRolloOk('chico'))) return;
  ek.ocupado = true; ekRender();
  try {
    await _ekCargarQR();
    if (!(await etqRevisarAhora())) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'error', 8000); return; }
    const r = await supaFetch('rpc/etiqueta_k_imprimir_blanco', 'POST', { p_n: n });
    await ekMandar(r.tanda, r.etiquetas || [], false, '');
    ek.n = 1;
  } catch (e) {
    showToast('No se imprimió: ' + e.message, 'error', 9000);
  } finally {
    ek.ocupado = false;
    try { await ekCargar(); } catch (_) { /* se ve lo de antes */ }
    ekRender();
  }
}
async function ekImprimir() {
  if (ek.ocupado || !ek.cod || !ek.talla) return;
  if (!etqPuedeMandar()) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'warn', 8000); return; }
  const prod = false, bod = ek.corte === 'bodega';
  const cant = parseInt(ek.cant, 10) || 0;
  if (!(cant > 0)) return;
  const n = ek.n;
  const deDonde = [bod ? null : ek.corte, ek.nota].filter(Boolean).join(' · ') || null;
  const ok = await dialogoApp({ tipo: 'confirmar', titulo: `${ekPrendaNombre(ek.cod)} ${ek.talla}`,
    mensaje: `Van ${n} etiqueta${n === 1 ? '' : 's'} K de ${cant} prendas cada una.${ek.corte ? ' Viene de: ' + (bod ? 'bodega o año pasado' : ek.corte) + '.' : ''}`,
    si: 'Sí, imprimir', no: 'Cancelar' });
  if (!ok || !(await etqRolloOk('chico'))) return;
  ek.ocupado = true; ekRender();
  try {
    await _ekCargarQR();
    if (!(await etqRevisarAhora())) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'error', 8000); return; }
    const r = await supaFetch('rpc/etiqueta_k_imprimir', 'POST', {
      p_origen: bod ? 'bodega' : 'sin_corte', p_cod_prenda: ek.cod, p_talla: ek.talla,
      p_cantidades: Array(n).fill(cant), p_de_donde: deDonde,
    });
    await ekMandar(r.tanda, (r.etiquetas || []).map((e, i) => ({ ...e, cantidad: e.cantidad || (prod ? 0 : cant), bulto: e.bulto || (prod ? [...ek.sel][i] : null) })), false, ek.talla);
    if (r.revisar) showToast(`Impresas ${ekCodigosLista(r.etiquetas)}. Quedan en «Revisar»: ${r.motivo}.`, 'warn', 10000);
    ek.cant = ''; ek.nota = ''; ek.n = 1; ek.corte = null;
  } catch (e) {
    showToast('No se imprimió: ' + e.message, 'error', 9000);
  } finally {
    ek.ocupado = false;
    try { await ekCargar(); } catch (_) { /* se ve lo de antes */ }
    ekRender();
  }
}
function ekCodigosLista(et) { return (et || []).map(e => e.codigo).join(', '); }

// Directo a la Brother (compu del taller) o por la cola (celular / otra compu).
async function ekMandar(tanda, etiquetas, reintento, talla) {
  const cantDe = e => Number(e.cantidad) || Number(((ek.bultos || []).find(b => b.produccion_bulto_id === e.bulto) || {}).cantidad_original) || 0;
  const png = etiquetas.map(e => ekDibujar(e.codigo, e.qr, talla, cantDe(e)).toDataURL('image/png').split(',')[1]);
  const nombre = `Etiquetas K ${ekCodigosLista(etiquetas)}`.slice(0, 120);
  if (etqTieneImpresora()) {
    let bien = false, msg = null;
    try {
      const res = await fetch(ETQ_AYUDANTE_IMPRIMIR, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, png }), ...ETQ_MODOS[etqImp.modo || 0] });
      const j = await res.json().catch(() => ({}));
      bien = res.ok && j.ok; msg = j.mensaje || null;
    } catch (e) { msg = e.message; }
    if (!reintento || bien) await supaFetch('rpc/etiqueta_k_salio', 'POST', { p_tanda: tanda, p_ok: bien, p_mensaje: msg }).catch(() => {});
    if (!bien) throw new Error((msg || 'La impresora no contestó') + '. Los códigos quedan apartados y en «Revisar»');
    showToast(`Salieron ${ekCodigosLista(etiquetas)}`, 'success', 6000);
    etqRevisarImpresora();
    return;
  }
  await supaFetch('etiqueta_trabajo', 'POST', { k_tanda_id: tanda, primero: 1, reintento: !!reintento, nombre, png });
  etqTimbrar('trabajo nuevo', true);
  showToast(`Mandadas al taller: ${ekCodigosLista(etiquetas)}`, 'success', 6000);
}
async function ekReponer(tandaId) {
  const t = (ek.tandas || []).find(x => x.tanda_id === tandaId);
  if (!t || ek.ocupado) return;
  if (!(await confirmar(`¿Volver a imprimir ${ekCodigos(t)}? Salen los mismos códigos, no se suma nada.`))) return;
  if (!(await etqRolloOk('chico'))) return;
  ek.ocupado = true;
  try { await _ekCargarQR(); await ekMandar(t.tanda_id, t.etiquetas || [], true, t.talla_2026); }
  catch (e) { showToast('No se imprimió: ' + e.message, 'error', 8000); }
  finally { ek.ocupado = false; try { await ekCargar(); } catch (_) { /* nada */ } ekRender(); }
}
async function ekAnular(tandaId) {
  const t = (ek.tandas || []).find(x => x.tanda_id === tandaId);
  if (!t) return;
  const motivo = await pedirTexto(`¿Por qué se anula ${ekCodigos(t)}? Las etiquetas impresas se botan. Los códigos no se vuelven a usar.`, '');
  if (motivo === null) return;
  try { await supaFetch('rpc/etiqueta_k_anular', 'POST', { p_tanda: tandaId, p_motivo: motivo || null }); showToast('Tanda anulada', 'success'); }
  catch (e) { showToast('No se anuló: ' + e.message, 'error', 8000); }
  try { await ekCargar(); } catch (_) { /* nada */ }
  ekRender();
}
async function ekRevisado(tandaId) {
  try { await supaFetch('rpc/etiqueta_k_revisado', 'POST', { p_tanda: tandaId }); }
  catch (e) { showToast('No se guardó: ' + e.message, 'error', 8000); }
  try { await ekCargar(); } catch (_) { /* nada */ }
  ekRender();
}

// ── Al escanear: una K sin corte no tiene bulto; se dice qué es ────────────
async function ekBuscarPorQR(id8) {
  try {
    const r = await supaFetch('etiqueta_k', 'GET', null, `?qr_id8=eq.${encodeURIComponent(String(id8).toLowerCase())}&select=codigo,produccion_bulto_id,anulada,tanda_id&limit=1`);
    return (r && r[0]) || null;
  } catch (_) { return null; }
}
