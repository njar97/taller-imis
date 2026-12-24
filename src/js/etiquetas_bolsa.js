// ══════════════════════════════════════════════════════════════════════
// ETIQUETAS DE BOLSA (v3.58) — Brother TD-4210D, rollo 51 × 26 mm
// Una etiqueta por bolsa (2 prendas de la misma talla). Cada etiqueta lleva
// un n.º de control que sirve para CONTAR las bolsas: correlativo por
// empresa + prenda + color + talla. La base reparte los números
// (rpc/etiqueta_bolsa_imprimir); reponer repite el número y no suma.
// El dibujo copia punto por punto el de etiqueta_bolsa.py (382 × 156 puntos,
// 203 dpi, blanco y negro). No rediseñar: es la etiqueta ya aprobada.
// ══════════════════════════════════════════════════════════════════════

const ETQ_W = 382, ETQ_H = 156, ETQ_M = 4;
const ETQ_MM_W = 51, ETQ_MM_H = 26;                 // la etiqueta del rollo
const ETQ_DIB_MM_W = +(ETQ_W / 203 * 25.4).toFixed(2); // 47.80 mm: lo que ocupa el dibujo
const ETQ_DIB_MM_H = +(ETQ_H / 203 * 25.4).toFixed(2); // 19.52 mm
const ETQ_EMPRESA = { NELSON: 'JAV', IMIS: 'IMIS', AMERICA: 'AME' };
const ETQ_ORDEN_EMP = ['NELSON', 'AMERICA', 'IMIS'];   // v3.77: JAV primero, luego AME, IMIS hasta de último

let etq = {
  temporadaId: null, provs: [], cuenta: [], hist: [],
  emp: null,          // id de la empresa elegida
  sel: null,          // clave «prenda|color|talla» abierta
  recien: null,       // tanda recién mandada: se pregunta si salió bien
  n: null,            // cuántas se van a imprimir
  reponer: null,      // números tocados para reponer (null = cerrado)
  verHist: false,
  busca: '',          // lo escrito en el buscador
  tipo: null,         // selector de prenda: CAMISA, PANTALÓN, FALDA, SHORT (null = todas)
  abierta: null,      // prenda desplegada en la lista (una a la vez)
  cola: null,         // lo mandado al taller desde aquí: { impresion, estado, total, listos, fin }
  ocupado: false,
  avisando: false,    // abierto el aviso de bodega (que no se abra dos veces)
  anio: null,         // año de la temporada (sale en la hoja de caja)
  cajas: [],          // hojas de caja de la talla abierta (no anuladas, de la última a la primera)
  cajaCfg: null,      // bolsas por caja guardadas para la talla abierta
  verCajas: false,
  verEntregado: false,   // apartado «Entregado» abierto
  esp: [],            // alumnos con talla especial (todas las empresas)
  verEsp: false,      // abierta la vista de tallas especiales
  verK: false,        // v3.118: abierta la vista de etiquetas K de bulto
};

function etqOrdenEmp(cod) { const i = ETQ_ORDEN_EMP.indexOf(cod); return i < 0 ? 99 : i; }
function etqEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function etqNum(n) { return (Number(n) || 0).toLocaleString('es-SV'); }
function etqCtl(n) { return String(n).padStart(3, '0'); }
function etqClave(f) { return `${f.prenda}|${f.color}|${f.talla}`; }
function etqProv() { return etq.provs.find(p => p.id === etq.emp) || null; }
function etqFila() { return etq.cuenta.find(f => f.proveedor_id === etq.emp && f.activo && etqClave(f) === etq.sel) || null; }
// La última bolsa de un pedido impar lleva 1 prenda.
function etqCantidad(f, control) { return (control === f.bolsas && f.piezas % 2 === 1) ? 1 : 2; }

// ── Dibujo de la etiqueta (igual que etiqueta_bolsa.py) ──────────────────
function etqFuente(tam, negrita) { return `${negrita ? 'bold ' : ''}${tam}px Arial, "Liberation Sans", Helvetica, sans-serif`; }
// Alto de la letra sobre la línea base, como lo redondea el programa original.
function etqSube(tam) { return Math.ceil(tam * 0.9053); }
function etqAjustar(ctx, txt, tam, maxAncho, negrita = true, minimo = 10) {
  ctx.font = etqFuente(tam, negrita);
  while (ctx.measureText(txt).width > maxAncho && tam > minimo) { tam--; ctx.font = etqFuente(tam, negrita); }
  return tam;
}
function etqTexto(ctx, txt, x, y, tam, negrita = true) {
  ctx.font = etqFuente(tam, negrita);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(txt, x, y + etqSube(tam));
}

// d = { nombre, control, prenda, color, talla, codigo, cantidad, marca }
function etqDibujar(d) {
  const cv = document.createElement('canvas');
  cv.width = ETQ_W; cv.height = ETQ_H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ETQ_W, ETQ_H);
  ctx.fillStyle = '#000'; ctx.strokeStyle = '#000';

  // Fila 1: nombre del proveedor estirado + n.º de control en recuadro
  let anchoNombre = ETQ_W - 2 * ETQ_M;
  if (d.control) {
    ctx.font = etqFuente(13, false);
    const cw = ctx.measureText(d.control).width;
    const x0 = Math.round(ETQ_W - cw - 10);
    ctx.fillRect(x0, 2, ETQ_W - x0, 1); ctx.fillRect(x0, 20, ETQ_W - x0, 1);
    ctx.fillRect(x0, 2, 1, 19); ctx.fillRect(ETQ_W - 1, 2, 1, 19);
    etqTexto(ctx, d.control, ETQ_W - cw - 6, 4, 13, false);
    anchoNombre = ETQ_W - cw - 24 - ETQ_M;
  }
  if (d.nombre) {
    const tmp = document.createElement('canvas');
    const tc = tmp.getContext('2d');
    tc.font = etqFuente(40, true);
    const m = tc.measureText(d.nombre);
    const izq = m.actualBoundingBoxLeft, ancho = Math.ceil(izq + m.actualBoundingBoxRight);
    const alto = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    tmp.width = ancho + 4; tmp.height = alto + 4;
    tc.fillStyle = '#fff'; tc.fillRect(0, 0, tmp.width, tmp.height);
    tc.fillStyle = '#000'; tc.font = etqFuente(40, true); tc.textBaseline = 'alphabetic';
    tc.fillText(d.nombre, 2 + izq, 2 + m.actualBoundingBoxAscent);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, ETQ_M, 3, Math.floor(anchoNombre), 28);
  }
  ctx.fillRect(0, 34, ETQ_W, 2);

  // Fila 2: prenda + color a la izquierda, talla grande a la derecha
  const tamTalla = etqAjustar(ctx, d.talla, 78, 150);
  const xt = ETQ_W - ETQ_M - ctx.measureText(d.talla).width;
  etqTexto(ctx, d.talla, xt, 26, tamTalla);
  const prenda = String(d.prenda || '').toUpperCase();
  etqTexto(ctx, prenda, ETQ_M, 38, etqAjustar(ctx, prenda, 36, xt - 2 * ETQ_M));
  if (d.color) {
    const color = String(d.color).toUpperCase();
    etqTexto(ctx, color, ETQ_M, 76, etqAjustar(ctx, color, 30, xt - 2 * ETQ_M));
  }
  ctx.fillRect(0, 112, ETQ_W, 2);

  // Fila 3: código del proveedor | cantidad
  etqTexto(ctx, 'CÓD.', ETQ_M, 116, 14, false);
  if (d.codigo) etqTexto(ctx, d.codigo, ETQ_M + 40, 114, 36);
  else ctx.fillRect(ETQ_M + 40, 150, 206, 1);
  ctx.fillRect(262, 112, 2, ETQ_H - 112);
  etqTexto(ctx, 'CANT.', 268, 116, 14, false);
  etqTexto(ctx, String(d.cantidad), 326, 114, 36);

  // Todo a blanco y negro puro (la Brother no imprime grises)
  const img = ctx.getImageData(0, 0, ETQ_W, ETQ_H), px = img.data;
  // Franja negra que distingue a la empresa: arriba = IMIS, abajo = AME
  const y0 = d.marca === 'franja_arriba' ? 0 : d.marca === 'franja_abajo' ? 111 : -1;
  const y1 = d.marca === 'franja_arriba' ? 36 : ETQ_H;
  for (let y = 0; y < ETQ_H; y++) {
    const invertir = y0 >= 0 && y >= y0 && y < y1;
    for (let x = 0; x < ETQ_W; x++) {
      const i = (y * ETQ_W + x) * 4;
      const lum = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
      let negro = lum < 140;
      if (invertir) negro = !negro;
      px[i] = px[i + 1] = px[i + 2] = negro ? 0 : 255; px[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function etqDatos(f, control) {
  const p = etq.provs.find(x => x.id === f.proveedor_id) || {};
  return {
    nombre: p.nombre_etiqueta || '', control: etqCtl(control),
    prenda: f.prenda, color: f.color, talla: f.talla,
    codigo: p.codigo_mined || '', cantidad: etqCantidad(f, control), marca: p.marca_etiqueta || null,
  };
}

// ── Carga ────────────────────────────────────────────────────────────────
async function initEtiquetasBolsa() {
  const cont = document.getElementById('etq-contenido');
  if (!cont) return;
  if (!etq.cuenta.length) cont.innerHTML = '<div class="card text-muted" style="padding:20px;text-align:center">Cargando etiquetas...</div>';
  try {
    if (!etq.temporadaId) {
      const t = await supaFetch('temporada', 'GET', null, '?estado=eq.activa&select=id,anio&order=anio.desc&limit=1');
      etq.temporadaId = t[0] ? t[0].id : null;
      etq.anio = t[0] ? t[0].anio : null;
    }
    if (!etq.temporadaId) { cont.innerHTML = '<div class="alert alert-error">No hay una temporada activa.</div>'; return; }
    await etqCargar();
    // Desde Inicio («Tallas por proveedor»): abre esa talla de ese proveedor.
    const pista = window._etqHint;
    window._etqHint = null;
    // v3.87: desde Inicio, «Empacar tallas especiales» entra directo a esa opción.
    if (window._etqHintEsp && !etq.ocupado && !etq.recien) { if (!etq.verEsp) { etq.espTodas = true; etq.espEmpAntes = etq.emp; } etq.verEsp = true; etq.sel = null; }
    window._etqHintEsp = false;
    if (pista && !etq.ocupado && !etq.recien && etq.provs.some(p => p.id === pista.emp)) {
      Object.assign(etq, { emp: pista.emp, hist: [], reponer: null, n: null, busca: '', tipo: null, abierta: null, verHist: false });
      etq.sel = etq.cuenta.some(f => f.proveedor_id === pista.emp && f.activo && etqClave(f) === pista.clave) ? pista.clave : null;
      if (etq.sel) await etqCargarHistorial();
    }
    etqRender();
  } catch (e) {
    cont.innerHTML = `<div class="alert alert-error">No se pudo cargar: ${etqEsc(e.message)}</div>`;
  }
}

async function etqCargar() {
  const [provs, cuenta, esp] = await Promise.all([
    supaFetch('proveedor', 'GET', null, '?activo=eq.true&select=id,codigo,nombre,codigo_mined,nombre_etiqueta,nombre_caja,marca_etiqueta'),
    supaFetch('vw_etiqueta_bolsa_cuenta', 'GET', null, `?temporada_id=eq.${etq.temporadaId}&limit=1000`),
    espqCargar(etq.temporadaId),
  ]);
  etq.esp = esp;
  // v3.74: topes por falta de tela (simulación) y lista general de conteos por revisar.
  // Si la base todavía no tiene la tabla, sigue sin topes.
  const [topes, origen] = await Promise.all([
    supaFetch('etiqueta_bolsa_tope', 'GET', null, `?temporada_id=eq.${etq.temporadaId}&activo=eq.true&select=proveedor_id,prenda,color,talla,tope_prendas&limit=1000`).catch(() => []),
    // v3.76: saldos «del año anterior» y «de plancha» por talla. Si la base
    // todavía no los tiene (null), no se pregunta el origen y todo sigue igual.
    supaFetch('vw_etiqueta_bolsa_origen', 'GET', null, '?select=prenda,color,talla,cod_prenda,plancha_cargada,viejas_total,sin_origen,saldo_viejas,saldo_plancha&limit=1000').catch(() => null),
    etqCargarRevisar(),
  ]);
  etq.origen = origen ? new Map(origen.map(o => [`${o.prenda}|${o.color}|${o.talla}`, o])) : null;
  const porClave = new Map(topes.map(t => [[t.proveedor_id, t.prenda, t.color, t.talla].join('|'), t]));
  cuenta.forEach(f => {
    const t = porClave.get([f.proveedor_id, f.prenda, f.color, f.talla].join('|'));
    f.tope_prendas = t ? Number(t.tope_prendas) : null;
    f.tope_bolsas = t ? Math.min(f.bolsas, Math.floor(Number(t.tope_prendas) / 2)) : null;   // bolsa de 2: el impar baja
  });
  const conPedido = new Set(cuenta.map(f => f.proveedor_id));
  etq.provs = provs.filter(p => conPedido.has(p.id))
    .sort((a, b) => etqOrdenEmp(a.codigo) - etqOrdenEmp(b.codigo));
  etq.cuenta = cuenta.sort((a, b) => (a.orden - b.orden) || a.color.localeCompare(b.color) ||
    (parseInt(a.talla.slice(1), 10) || 0) - (parseInt(b.talla.slice(1), 10) || 0));
  if (!etq.emp || !etq.provs.some(p => p.id === etq.emp)) {
    let guardada = null;
    try { guardada = localStorage.getItem('etq-empresa'); } catch (_) { /* sin almacenamiento */ }
    etq.emp = (etq.provs.find(p => p.id === guardada) || etq.provs[0] || {}).id || null;
  }
  if (etq.sel) await etqCargarHistorial();
  // v3.107: pedido por escuela para el filtro de escuelas (el mismo de Inicio). Si falla, no sale el filtro.
  etq.escData = await Promise.all([
    pedidoDeTemporada(etq.temporadaId),
    cachedFetch('dash-etq-prendas', () => supaFetch('etiqueta_bolsa_prenda', 'GET', null, '?select=prenda,color,cod_prenda'), { ttl: 600_000, group: 'etiquetas' }),
    cachedFetch('dashboard-escuelas', () => supaFetchAll('escuela', '?activa=eq.true&select=id,alias,nombre,codigo_cde&order=alias'), { ttl: 300_000, group: 'escuelas' }),
  ]).then(([pedidoTemp, etqPrendas, escuelas]) => ({ pedidoTemp, etqPrendas, escuelas })).catch(() => null);
}

// ── v3.107 (Javier, 21-dic): filtro por escuelas, el mismo de Inicio ──
// Con escuelas elegidas solo salen las tallas que ellas piden, y «faltan» es lo que
// falta para cubrirlas: mientras nadie haya recibido esa talla, lo ya empacado del
// proveedor les sirve. La impresión no cambia (sigue hasta el pedido del proveedor).
function etqEscuelas() { return etq.escData ? _tpEscuelas(etq.emp, { ...etq.escData, etqCuenta: etq.cuenta }) : []; }
function etqEscFilas() {
  if (!etq.escData) return null;
  const ids = etqEscuelas().filter(e => _tpEscuelasSel.includes(e.id)).map(e => e.id);
  if (!ids.length) return null;
  return new Map(_tpFilasEscuela(etq.emp, ids, { ...etq.escData, etqCuenta: etq.cuenta }).map(f => [etqClave(f), f]));
}
// Bolsas que faltan, a la vista (con escuelas: las de ellas).
function etqFaltanVista(f, m) {
  const base = Math.max(etqLim(f) - f.ultimo, 0);
  const e = m && f.proveedor_id === etq.emp ? m.get(etqClave(f)) : null;
  if (!e || Number(f.entregadas) > 0) return base;
  return Math.max(0, e.bolsas - f.ultimo);
}

// v3.74 · Todos los conteos que quedaron «Revisar», de cualquier prenda y talla.
async function etqCargarRevisar() {
  etq.revisar = await supaFetch('etiqueta_bolsa_conteo', 'GET', null,
    '?revisar=eq.true&deshecho=eq.false&order=creado_en.desc&limit=200').catch(() => []);
}
// v3.74 · Hasta qué bolsa se puede imprimir: el pedido, o el tope por tela si lo hay.
// v3.94 (Javier, 19-dic): el tope ya no frena: avisa, lleva a lo que toca antes y deja seguir.
function etqLim(f) { return f.tope_bolsas != null ? Math.min(f.bolsas, f.tope_bolsas) : f.bolsas; }
function etqEnTope(f) { return f.tope_bolsas != null && f.tope_bolsas < f.bolsas; }
// v3.77 · Orden de las listas (JAV → AME → IMIS): la lista anterior a la que
// todavía le faltan bolsas de esta misma talla (hasta su tope por tela), o null.
function etqListaAntes(f) {
  const ord = id => etqOrdenEmp((etq.provs.find(p => p.id === id) || {}).codigo);
  const mio = ord(f.proveedor_id);
  let antes = null;
  for (const g of etq.cuenta) {
    if (!g.activo || g.proveedor_id === f.proveedor_id || etqClave(g) !== etqClave(f)) continue;
    const o = ord(g.proveedor_id);
    if (o >= mio) continue;
    const lim = g.tope_bolsas != null ? Math.min(g.bolsas, g.tope_bolsas) : g.bolsas;
    if (g.ultimo >= lim) continue;
    if (!antes || o < antes.orden) antes = { orden: o, fila: g, faltan: lim - g.ultimo, nombre: ETQ_EMPRESA[(etq.provs.find(p => p.id === g.proveedor_id) || {}).codigo] || '' };
  }
  return antes;
}
// v3.94 · Aviso si la tanda de n bolsas no es lo que toca ahora: hay una lista
// antes, o se pasa del tope. Dice qué toca (fila) y nunca impide seguir.
function etqAvisoOrden(f, n) {
  const nom = g => ETQ_EMPRESA[(etq.provs.find(p => p.id === g.proveedor_id) || {}).codigo] || '';
  const antes = etqListaAntes(f);
  if (antes) return { fila: antes.fila, titulo: `Primero ${antes.nombre}`, boton: `Ir a ${antes.nombre}`,
    texto: `A ${antes.nombre} le faltan ${etqNum(antes.faltan)} bolsas de ${f.prenda} ${f.color} ${f.talla}; esta lista va después.` };
  if (!etqEnTope(f) || f.ultimo + n <= f.tope_bolsas) return null;
  const falta = g => g.activo && g.ultimo < etqLim(g) && !etqListaAntes(g);
  const fila = etq.cuenta.find(g => g.proveedor_id !== f.proveedor_id && etqClave(g) === etqClave(f) && falta(g))
    || etq.cuenta.find(g => g.proveedor_id === f.proveedor_id && g !== f && falta(g)) || null;
  return { fila, titulo: 'Pasa del tope', boton: fila ? `Ir a ${nom(fila)} · ${fila.prenda} ${fila.talla}` : '',
    texto: `El tope de esta talla es ${etqNum(f.tope_bolsas)} bolsas y van ${etqNum(f.ultimo)}.` +
      (fila ? ` Lo que toca ahora es ${nom(fila)}: ${fila.prenda} ${fila.color} ${fila.talla}, le faltan ${etqNum(etqLim(fila) - fila.ultimo)}.` : '') };
}
function etqIrALista(id, clave = etq.sel) {
  etq.emp = id; etq.verEsp = false; etq.busca = ''; etq.tipo = null; etq.abierta = null;
  try { localStorage.setItem('etq-empresa', id); } catch (_) { /* nada */ }
  etqAbrir(clave);
}

async function etqCargarHistorial() {
  const f = etqFila();
  if (!f) { etq.hist = []; etq.cajas = []; etq.cajaCfg = null; etq.conteos = []; return; }
  const filtro = `?temporada_id=eq.${etq.temporadaId}&proveedor_id=eq.${f.proveedor_id}` +
    `&prenda=eq.${encodeURIComponent(f.prenda)}&color=eq.${encodeURIComponent(f.color)}&talla=eq.${encodeURIComponent(f.talla)}`;
  const [hist, cajas, cfg] = await Promise.all([
    supaFetch('etiqueta_bolsa_impresion', 'GET', null, filtro + '&order=creado_en.desc&limit=200'),
    supaFetch('etiqueta_caja', 'GET', null, filtro + '&anulada=eq.false&order=numero.desc&limit=500').catch(() => []),
    supaFetch('etiqueta_caja_config', 'GET', null, filtro + '&select=bolsas_por_caja').catch(() => []),
  ]);
  etq.hist = hist; etq.cajas = cajas;
  etq.cajaCfg = cfg[0] ? cfg[0].bolsas_por_caja : null;
  // v3.73: conteos hechos al imprimir (si la base aún no los tiene, sin ellos)
  etq.conteos = await supaFetch('etiqueta_bolsa_conteo', 'GET', null,
    `?prenda=eq.${encodeURIComponent(f.prenda)}&color=eq.${encodeURIComponent(f.color)}&talla=eq.${encodeURIComponent(f.talla)}&order=creado_en.desc&limit=200`).catch(() => []);
}

// ── Pantalla ─────────────────────────────────────────────────────────────
// Dos vistas: la LISTA (empresa → tarjetas de prenda con sus tallas) y la
// TALLA elegida (etiqueta a la vista, cuántas imprimir, reponer tocando).
const ETQ_COLOR = { BLANCA: '#FFFFFF', AZUL: '#1F3A6E', CELESTE: '#9CC9EE', BEIGE: '#D8C3A0' };
function etqPunto(color) {
  return `<i class="etq-punto" style="background:${ETQ_COLOR[color] || '#999'}" aria-hidden="true"></i>`;
}
function etqIco(n) { return typeof ico === 'function' ? ico(n) : ''; }

// Repintado de los avisos que llegan solos (cada 3 s mientras hay algo en cola):
// si la persona está escribiendo en la pantalla, espera a que termine para no quitarle el cursor.
let _etqRenderPend = null;
function etqRenderSuave() {
  const cont = document.getElementById('etq-contenido');
  const a = document.activeElement;
  const escribiendo = cont && a && cont.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'espq-busca';
  if (!escribiendo) { etqRender(); return; }
  if (_etqRenderPend) return;
  _etqRenderPend = setTimeout(() => { _etqRenderPend = null; etqRenderSuave(); }, 1500);
}
function etqRender() {
  const cont = document.getElementById('etq-contenido');
  if (!cont) return;
  const f = etqFila();
  // Que el repintado no saque el cursor del buscador de tallas especiales.
  const foco = document.activeElement && document.activeElement.id === 'espq-busca' ? document.activeElement.selectionStart : null;
  cont.innerHTML = `<div class="card etq" style="padding:14px">${f ? etqTallaHtml(f) : etq.verEsp ? espqHtml() : etqListaHtml()}</div>`;
  const bus = foco != null && document.getElementById('espq-busca');
  if (bus) { bus.focus(); bus.setSelectionRange(foco, foco); }
  // v3.126: la hoja de etiquetas K (aparte) se repinta con el estado de la impresora.
  if (typeof ekAbierta === 'function' && ekAbierta() && !(document.activeElement && /ek-cant|ek-nota/.test(document.activeElement.className || ''))) ekRender();
  const prev = document.getElementById('etq-vista');
  if (prev && f) {
    const cv = etqDibujar(etqDatos(f, Math.min(f.ultimo + 1, f.bolsas)));
    cv.className = 'etq-canvas';
    prev.appendChild(cv);
  }
  etqPintarFoco();
  etqVigilarImpresora();
}

// ── ¿Este aparato tiene la impresora? ──
// Imprime SOLO el aparato donde contesta el ayudante de etiquetas (la compu del
// taller, que tiene la Brother por USB). Un celular no lo tiene: ahí solo se ve
// la cuenta y el estado de la impresora del taller, y no se anota nada.
// A los celulares ni se les pregunta (evita el aviso de «red local»).
function etqPuedeTenerImpresora() {
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}
function etqTieneImpresora() {
  return etqPuedeTenerImpresora() && etqImp.directo && !!etqImp.estado && etqImp.estado !== 'sin_ayudante';
}
// ── ¿La impresora está lista? ──
// Una página web no puede ver las impresoras. En la compu del taller corre un
// ayudante (herramientas/ayudante_etiquetas) que lee el estado que da Windows
// y contesta en http://127.0.0.1:17651/estado. Si dice que la impresora está
// apagada, desconectada o con error, NO se manda nada ni se anota ningún
// número. Si el ayudante no contesta, este aparato no imprime.
const ETQ_AYUDANTE = 'http://127.0.0.1:17651/estado';
const ETQ_AYUDANTE_IMPRIMIR = 'http://127.0.0.1:17651/imprimir';
const ETQ_TANDA_DIRECTA = 100;   // etiquetas por envío al ayudante
const ETQ_IMP_MALA = ['desconectada', 'error', 'no_instalada'];
let etqImp = { estado: null, mensaje: '', t: 0, reloj: null, enCurso: null, modo: null, directo: false, cola: 0 };
function etqImpresoraMala() { return ETQ_IMP_MALA.includes(etqImp.estado); }
// Formas de pedirle al ayudante: Chrome nuevo exige decir que la dirección es
// de esta misma computadora. Se recuerda la que funcionó.
const ETQ_MODOS = [{}, { targetAddressSpace: 'loopback' }, { targetAddressSpace: 'local' }];
async function etqPreguntarAyudante() {
  const pedir = async extra => {
    const ctl = new AbortController(), tope = setTimeout(() => ctl.abort(), 1500);
    try {
      const r = await fetch(ETQ_AYUDANTE, { cache: 'no-store', signal: ctl.signal, ...extra });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(tope); }
  };
  if (etqImp.modo != null) {
    try { return await pedir(ETQ_MODOS[etqImp.modo]); } catch (_) { etqImp.modo = null; }
  }
  let ultimo;
  for (let i = 0; i < ETQ_MODOS.length; i++) {
    try { const j = await pedir(ETQ_MODOS[i]); etqImp.modo = i; return j; } catch (e) { ultimo = e; }
  }
  throw ultimo;
}
// Revisa la impresora y repinta el aviso. Devuelve true si se puede imprimir.
// Si ya hay una revisión en camino se espera esa (no se cruzan respuestas).
function etqRevisarImpresora() {
  if (!etqPuedeTenerImpresora()) return Promise.resolve(false);
  if (etqImp.enCurso) return etqImp.enCurso;
  const antes = etqTieneImpresora(), primera = !etqImp.estado;
  etqImp.enCurso = (async () => {
    let nuevo;
    try {
      const j = await etqPreguntarAyudante();
      nuevo = { estado: j.estado || 'error', mensaje: j.mensaje || '' };
      etqImp.version = Number(j.version) || 0;
      etqImp.directo = !!j.imprime; etqImp.cola = Number(j.trabajos_en_cola) || 0;
      etqImp.trabajos = Array.isArray(j.trabajos) ? j.trabajos : null;
    } catch (_) {
      nuevo = { estado: 'sin_ayudante', mensaje: 'No se pudo revisar la impresora' };
      etqImp.directo = false; etqImp.cola = 0; etqImp.trabajos = null;
    }
    etqImp.estado = nuevo.estado; etqImp.mensaje = nuevo.mensaje; etqImp.t = Date.now();
    etqImp.enCurso = null;
    if ((etqTieneImpresora() !== antes || primera) && !etq.ocupado && !etq.reponer) etqRender();
    else etqPintarFoco();
    return etqTieneImpresora() && !etqImpresoraMala();
  })();
  return etqImp.enCurso;
}
// ── La impresora vista desde lejos ──
// La compu del taller NO consulta la base a cada rato (3-dic-2026: eso agotó el
// disco de Supabase). Escucha un «timbrazo» por Realtime (broadcast, no toca la
// base) y solo entonces reporta su estado (tabla etiqueta_impresora_estado) y
// toma lo que haya en la cola. Aquí se timbra al abrir esta pantalla, cada
// minuto mientras está abierta y a la vista, al tocar «Revisar» y al mandar.
let etqRem = { fila: null, kyo: null, t: 0, enCurso: false, timbre: 0, vivo: 0, canal: null };
const ETQ_CANAL = 'etiquetas-taller';
async function etqTimbrar(motivo, forzar) {
  if (!forzar && Date.now() - etqRem.timbre < 20000) return;
  etqRem.timbre = Date.now();
  try {
    await fetch(`${SUPA_URL}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY },
      body: JSON.stringify({ messages: [{ topic: ETQ_CANAL, event: 'revisar', payload: { motivo: motivo || '' }, private: false }] }),
    });
  } catch (_) { /* sin red: la compu igual revisa sola cada 15 min */ }
  // La compu (v8) contesta en 1-3 s por Realtime; si no llegó nada, se lee la base.
  const t0 = etqRem.timbre;
  setTimeout(() => { if (etqRem.vivo < t0) etqLeerRemoto(); }, 4500);
}
// Estado al instante: la compu del taller (ayudante v8) avisa por Realtime
// (evento «estado») en cuanto cambia algo mientras esta pantalla está abierta.
function etqEscuchar() {
  if (etqRem.canal || typeof initSupaClient !== 'function') return;
  const sb = initSupaClient(); if (!sb) return;
  etqRem.canal = sb.channel(ETQ_CANAL, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'estado' }, m => etqEstadoEnVivo(m && m.payload))
    .subscribe();
}
function etqEstadoEnVivo(p) {
  if (!p || !p.brother) return;
  const antes = etqPuedeMandar(), kAntes = etqKyoTexto().txt, ahora = new Date().toISOString();
  etqRem.fila = { id: 'brother', estado: p.brother.estado, mensaje: p.brother.mensaje, trabajos_en_cola: Number(p.brother.cola) || 0, actualizado_en: ahora, version: p.version, cola_detalle: Array.isArray(p.brother.trabajos) ? p.brother.trabajos : null };
  if (p.kyocera) etqRem.kyo = { id: 'kyocera', estado: p.kyocera.estado, mensaje: p.kyocera.mensaje, trabajos_en_cola: Number(p.kyocera.cola) || 0, actualizado_en: ahora, version: p.version, cola_detalle: Array.isArray(p.kyocera.trabajos) ? p.kyocera.trabajos : null };
  etqRem.t = etqRem.vivo = Date.now();
  etqTrasLeer(antes, kAntes);
}
function etqTrasLeer(antes, kAntes) {
  if ((etqPuedeMandar() !== antes || etqKyoTexto().txt !== kAntes) && !etq.ocupado && !etq.reponer) etqRender();
  else etqPintarFoco();
}
// Recién timbrado y la compu todavía no contesta: se muestra «revisando».
function etqEsperandoTimbre() { return Date.now() - etqRem.timbre < 12000; }
async function etqLeerRemoto() {
  if (etqRem.enCurso) return;
  etqRem.enCurso = true;
  const antes = etqPuedeMandar(), kAntes = etqKyoTexto().txt;
  try {
    const r = await supaFetch('etiqueta_impresora_estado', 'GET', null, '?id=in.(brother,kyocera)&select=id,estado,mensaje,trabajos_en_cola,actualizado_en,version,cola_detalle');
    // La base se escribe solo cuando algo cambia: no pisar un aviso en vivo más nuevo.
    const nuevo = (vieja, fila) => !fila ? vieja : (!vieja || new Date(fila.actualizado_en) >= new Date(vieja.actualizado_en) ? fila : vieja);
    etqRem.fila = nuevo(etqRem.fila, r.find(x => x.id === 'brother'));
    etqRem.kyo = nuevo(etqRem.kyo, r.find(x => x.id === 'kyocera'));
    etqRem.t = Date.now();
  } catch (_) { /* sin red: se queda con lo último */ }
  finally { etqRem.enCurso = false; }
  etqTrasLeer(antes, kAntes);
}
// La compu del taller reporta hace menos de 2 min, la impresora está lista y
// su ayudante toma pedidos de la cola (v4 o más).
function etqRemotoListo() {
  const f = etqRem.fila;
  if (!f || f.estado !== 'lista' || (Number(f.version) || 0) < 4) return false;
  return (Date.now() - new Date(f.actualizado_en).getTime()) <= 120000;
}
// Kyocera del taller (hojas de caja): la reporta el ayudante v7 junto con la Brother.
// Lista = reportó hace menos de 2 min que contesta en la red.
function etqKyoLista() {
  const k = etqRem.kyo;
  return !!k && k.estado === 'lista' && (Date.now() - new Date(k.actualizado_en).getTime()) <= 120000;
}
function etqKyoTexto() {
  const k = etqRem.kyo;
  if (!k) return etqRem.t && !etqEsperandoTimbre() ? { clase: 'gris', txt: 'Kyocera del taller: la compu del taller todavía no la reporta' } : { clase: 'gris', txt: 'Revisando la Kyocera del taller…' };
  const seg = Math.max(0, Math.round((Date.now() - new Date(k.actualizado_en).getTime()) / 1000));
  if (seg > 120) return etqEsperandoTimbre() ? { clase: 'gris', txt: 'Revisando la Kyocera del taller…' } : { clase: 'gris', txt: 'Kyocera: la compu del taller no reporta (apagada o sin internet). No se puede mandar.' };
  if (k.estado === 'lista') return { clase: 'verde', txt: (Array.isArray(k.cola_detalle) ? etqColaPendientes(k.cola_detalle).length : k.trabajos_en_cola) > 0 ? 'Kyocera del taller: imprimiendo…' : 'Kyocera del taller: encendida y lista' };
  return { clase: 'rojo', txt: 'Kyocera: ' + (k.mensaje || 'no está lista') + '. No se puede mandar.' };
}
// Revisión fresca antes de mandar una hoja: timbra y espera hasta ~8 s.
async function etqKyoRevisar() {
  if (etqKyoLista()) return true;
  etqTimbrar('revisar kyocera', true);
  for (let i = 0; i < 4 && !etqKyoLista(); i++) { await new Promise(r => setTimeout(r, 2000)); await etqLeerRemoto(); }
  return etqKyoLista();
}
// ¿Este aparato puede mandar a imprimir? Directo (compu del taller) o por la cola.
function etqPuedeMandar() { return etqTieneImpresora() || etqRemotoListo(); }
// { clase, txt } según lo último que reportó la compu del taller.
function etqRemotoTexto() {
  const f = etqRem.fila;
  if (!f) return etqRem.t && !etqEsperandoTimbre() ? { clase: 'gris', txt: 'La compu del taller todavía no reporta la impresora' } : { clase: 'gris', txt: 'Revisando la impresora del taller…' };
  const seg = Math.max(0, Math.round((Date.now() - new Date(f.actualizado_en).getTime()) / 1000));
  if (seg > 120 && etqEsperandoTimbre()) return { clase: 'gris', txt: 'Revisando la impresora del taller…' };
  if (seg > 120) {
    const hace = seg < 3600 ? `${Math.round(seg / 60)} min` : seg < 172800 ? `${Math.round(seg / 3600)} h` : `${Math.round(seg / 86400)} días`;
    return { clase: 'gris', txt: `La compu del taller no reporta desde hace ${hace} (apagada o sin internet)` };
  }
  if (f.estado === 'lista') return { clase: 'verde', txt: (Array.isArray(f.cola_detalle) ? etqColaPendientes(f.cola_detalle).length : f.trabajos_en_cola) > 0 ? 'Impresora del taller: imprimiendo…' : 'Impresora del taller: conectada y lista' };
  return { clase: 'rojo', txt: 'Impresora del taller: ' + (f.mensaje || 'no está lista') };
}

// Revisión fresca justo antes de mandar algo (en este aparato o la del taller).
async function etqRevisarAhora() {
  if (etqImp.enCurso) await etqImp.enCurso;
  if (etqPuedeTenerImpresora() && await etqRevisarImpresora()) return true;
  if (etqTieneImpresora()) return false;
  await etqLeerRemoto();
  if (!etqRemotoListo()) {
    // Reporte viejo: timbrar y esperar la respuesta de la compu (hasta ~8 s).
    etqTimbrar('antes de mandar', true);
    for (let i = 0; i < 4 && !etqRemotoListo(); i++) { await new Promise(r => setTimeout(r, 2000)); await etqLeerRemoto(); }
  }
  return etqRemotoListo();
}
function etqMotivoNoLista() {
  if (etqTieneImpresora()) return etqImp.mensaje || 'La impresora no está lista';
  const f = etqRem.fila;
  return f && f.estado !== 'lista' ? 'Impresora del taller: ' + (f.mensaje || 'no está lista') : 'La compu del taller no está lista para imprimir';
}
function etqFocoHtml() {
  const e = etqImp.estado;
  if (!etqTieneImpresora()) {
    const r = etqRemotoTexto();
    return `<span class="etq-foco ${r.clase}"><i aria-hidden="true"></i>${etqEsc(r.txt)}</span>
      <button type="button" class="etq-chip" onclick="etqRevisarTodo()">Revisar</button>${etqColaHtml()}`;
  }
  const clase = !e ? 'gris' : e === 'lista' ? 'verde' : 'rojo';
  const txt = !e ? 'Revisando la impresora…' : e === 'lista' ? (etqImp.cola > 0 ? 'Imprimiendo…' : 'Impresora conectada y lista') : etqImp.mensaje || 'La impresora no está lista';
  return `<span class="etq-foco ${clase}"><i aria-hidden="true"></i>${etqEsc(txt)}${clase === 'rojo' ? ' · no se manda nada' : ''}</span>
    ${clase === 'rojo' ? '<button type="button" class="etq-chip" onclick="etqRevisarTodo()">Revisar otra vez</button>' : ''}${etqColaHtml()}`;
}

// ── Cola de impresión de Windows, vista y limpiada desde la app (v3.72) ──
// El ayudante v10 manda la lista de trabajos de cada impresora; aquí se ven y se
// dejan órdenes (quitar uno, quitar todos, seguir uno detenido) en impresora_orden.
// Sirve desde cualquier aparato: la compu del taller las cumple al timbrazo.
let etqColaUi = { abierta: false, orden: null };
const ETQ_COLA_VERSION = 10;
// v3.90: la Kyocera del taller deja en la lista lo que YA salió («Complete, Retained»): eso no está en cola.
function etqColaTerminado(t) {
  const e = String((t && t.estado) || '');
  return /Complete|Printed/i.test(e) && !/Error|Offline|PaperOut|Blocked|UserIntervention|Paused|Printing|Spooling/i.test(e);
}
function etqColaPendientes(lista) { return (lista || []).filter(t => !etqColaTerminado(t)); }
function etqColaTrabajos() {
  const b = etqTieneImpresora() && Array.isArray(etqImp.trabajos) ? etqImp.trabajos : (etqRem.fila && etqRem.fila.cola_detalle) || [];
  const k = (etqRem.kyo && etqRem.kyo.cola_detalle) || [];
  return { brother: etqColaPendientes(b), kyocera: etqColaPendientes(k) };
}
function etqColaVersion() { return Math.max(Number(etqImp.version) || 0, Number(etqRem.fila && etqRem.fila.version) || 0); }
function etqColaEstado(t) {
  const e = String(t.estado || '');
  if (/Error|Offline|PaperOut|Blocked|UserIntervention/i.test(e)) return { txt: 'trabado (error)', mala: true };
  if (/Deleting/i.test(e)) return { txt: 'quitándose', mala: true };
  if (/Paused/i.test(e)) return { txt: 'detenido', mala: true };
  if (/Printing/i.test(e)) return { txt: 'imprimiendo', mala: false };
  if (/Spooling/i.test(e)) return { txt: 'preparando', mala: false };
  return { txt: 'en espera', mala: false };
}
function etqColaHtml() {
  const c = etqColaTrabajos(), n = c.brother.length + c.kyocera.length;
  if (!n && !etqColaUi.abierta) return '';
  const boton = `<button type="button" class="etq-chip${n ? ' etq-cola-chip' : ''}" onclick="etqColaVer()" aria-expanded="${etqColaUi.abierta}">Cola de impresión (${n}) ${etqColaUi.abierta ? '▴' : '▾'}</button>`;
  if (!etqColaUi.abierta) return boton;
  const puede = etqColaVersion() >= ETQ_COLA_VERSION;
  const ocup = !!etqColaUi.orden;
  const grupo = (imp, titulo, lista) => !lista.length ? '' : `
    <div class="etq-cola-imp">${titulo}</div>
    ${lista.map(t => {
      const st = etqColaEstado(t);
      const pags = t.total ? `${t.paginas || 0} de ${t.total} páginas` : `${t.paginas || 0} páginas`;
      const nom = String(t.nombre || '').replace(/'/g, '');
      return `<div class="etq-cola-fila${st.mala ? ' mala' : ''}">
        <span><strong>${etqEsc(t.nombre || 'Trabajo ' + t.id)}</strong><small>${etqEsc(st.txt)} · ${pags}</small></span>
        ${puede ? `${/detenido|trabado/.test(st.txt) ? `<button type="button" class="etq-chip" ${ocup ? 'disabled' : ''} onclick="etqColaOrden('${imp}','seguir',${Number(t.id)},'${etqEsc(nom)}')">Seguir</button>` : ''}
        <button type="button" class="etq-chip etq-cola-quitar" ${ocup ? 'disabled' : ''} onclick="etqColaOrden('${imp}','quitar',${Number(t.id)},'${etqEsc(nom)}')">Quitar</button>` : ''}
      </div>`;
    }).join('')}
    ${puede && lista.length > 1 ? `<button type="button" class="etq-chip etq-cola-quitar" ${ocup ? 'disabled' : ''} onclick="etqColaOrden('${imp}','quitar_todos',null,'')">Quitar todos (${lista.length})</button>` : ''}`;
  return `${boton}<div class="etq-cola">
    ${n ? grupo('brother', 'Brother · etiquetas', c.brother) + grupo('kyocera', 'Kyocera · hojas', c.kyocera) : '<div class="etq-cola-vacia">La cola está vacía.</div>'}
    ${!puede && n ? '<div class="etq-cola-vacia">Para quitar trabajos desde aquí, la compu del taller necesita la actualización del ayudante (versión 10).</div>' : ''}
    ${ocup ? `<div class="etq-cola-vacia">${etqEsc(etqColaUi.orden)}</div>` : ''}
  </div>`;
}
function etqColaVer() { etqColaUi.abierta = !etqColaUi.abierta; if (etqColaUi.abierta) etqRevisarTodo(); etqPintarFoco(); }
async function etqColaOrden(impresora, accion, id, nombre) {
  if (etqColaUi.orden) return;
  const que = accion === 'quitar_todos' ? `Se van a quitar TODOS los trabajos de la cola de la ${impresora === 'kyocera' ? 'Kyocera' : 'Brother'}.`
    : accion === 'quitar' ? `Se va a quitar de la cola «${nombre || 'trabajo ' + id}».`
    : `La impresora va a seguir con «${nombre || 'trabajo ' + id}».`;
  const extra = accion === 'seguir' ? '\n\nAntes, revise que el rollo esté bien puesto.' : '\n\nLo que no salió no se vuelve a mandar solo: si faltan etiquetas, mándelas otra vez.';
  if (!(await confirmar(que + extra + '\n\n¿Seguimos?'))) return;
  etqColaUi.orden = 'Mandando la orden a la compu del taller…'; etqPintarFoco();
  try {
    const r = await supaFetch('impresora_orden', 'POST', { impresora, accion, trabajo_id: id, trabajo_nombre: nombre || null });
    const oid = Array.isArray(r) ? r[0] && r[0].id : r && r.id;
    etqTimbrar('orden', true);
    let fila = null;
    for (let i = 0; i < 15 && oid; i++) {
      await new Promise(ok => setTimeout(ok, 2000));
      try { fila = (await supaFetch('impresora_orden', 'GET', null, `?id=eq.${oid}&select=estado,mensaje`))[0]; } catch (_) { fila = null; }
      if (fila && fila.estado !== 'pendiente') break;
      if (i === 5) etqTimbrar('orden', true);
    }
    if (!fila || fila.estado === 'pendiente') showToast('La compu del taller todavía no contesta: la orden queda en espera 10 minutos', 'warn', 9000);
    else if (fila.estado === 'hecha') showToast(fila.mensaje || 'Listo', 'success');
    else showToast('No se pudo: ' + (fila.mensaje || 'error'), 'error', 10000);
  } catch (e) {
    showToast('No se pudo mandar la orden: ' + e.message, 'error', 9000);
  } finally {
    etqColaUi.orden = null;
    etqRevisarTodo(); etqPintarFoco();
  }
}
function etqRevisarTodo(forzar) {
  if (!etqTieneImpresora()) etqTimbrar('revisar', forzar !== false);
  etqLeerRemoto();
  if (etqPuedeTenerImpresora()) etqRevisarImpresora();
}
// Repinta solo el aviso y los botones (sin redibujar la pantalla ni perder lo escrito).
function etqPintarFoco() {
  const c = document.getElementById('etq-foco');
  if (c) c.innerHTML = etqFocoHtml();
  etqPintarN();
  const mala = etqImpresoraMala();
  document.querySelectorAll('.etq-necesita-impresora').forEach(b => { b.disabled = mala || etq.ocupado; });
  const br = document.getElementById('etq-btn-reponer');
  if (br) br.disabled = mala || !etq.reponer || !etq.reponer.size;
}
// Mientras la pantalla de etiquetas está abierta, revisa cada 6 segundos
// (la impresora de este aparato) y timbra a la del taller cada minuto.
function etqVigilarImpresora() {
  etqEscuchar();
  if (etqImp.reloj) return;
  etqRevisarTodo(false);
  let vuelta = 0;
  etqImp.reloj = setInterval(() => {
    const v = document.getElementById('view-etiquetas');
    if (!v || !v.classList.contains('active')) { clearInterval(etqImp.reloj); etqImp.reloj = null; return; }
    if (document.visibilityState !== 'visible' || etq.ocupado) return;
    vuelta++;
    if (etqPuedeTenerImpresora()) etqRevisarImpresora();
    // Sin Brother aquí, o con una prenda abierta (hojas de caja: hay que saber de la Kyocera).
    if ((!etqTieneImpresora() || etqFila()) && Date.now() - etqRem.timbre > 60000) etqTimbrar('pantalla abierta');
    // Con avisos en vivo no hace falta leer la base; sin ellos (ayudante viejo o sin Realtime), cada ~18 s.
    if (vuelta % 3 === 0 || !etqTieneImpresora()) { if (Date.now() - etqRem.t > 18000 && Date.now() - etqRem.vivo > 90000) etqLeerRemoto(); else etqPintarFoco(); }
  }, 6000);
}

function etqSinImpresoraHtml() {
  let txt;
  if (etqPuedeTenerImpresora() && !etqImp.estado) txt = 'Buscando la impresora en esta computadora…';
  else {
    const f = etqRem.fila;
    const viejo = f && (Date.now() - new Date(f.actualizado_en).getTime()) > 120000;
    if ((!f || viejo) && etqEsperandoTimbre()) txt = 'Revisando la impresora del taller…';
    else if (!f || viejo) txt = 'No se puede mandar: la <strong>compu del taller</strong> no está reportando (apagada o sin internet).';
    else if (f.estado !== 'lista') txt = 'No se puede mandar: ' + etqEsc(f.mensaje || 'la impresora del taller no está lista') + '.';
    else txt = 'Para mandar desde aquí hay que actualizar el ayudante de la <strong>compu del taller</strong>.';
  }
  return `<div class="etq-aviso">${etqIco('imprimir')}<span>${txt}</span></div>`;
}

// ── Vista 1: empresa y sus prendas ──
// Compacta: buscador + selector de prenda arriba; una línea por prenda con
// sus tallas al lado.
function etqSinTilde(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function etqTipo(f) { return f.prenda.split(' ')[0]; }   // CAMISA, PANTALÓN, FALDA, SHORT
// Tallas de la empresa elegida que pasan el selector y lo escrito en el buscador.
// «pan 16» → pantalones talla 16. Un número solo busca esa talla exacta.
function etqFiltradas() {
  const palabras = etqSinTilde(etq.busca).split(/\s+/).filter(Boolean);
  // v3.104 (Javier, 20-dic): escribiendo, busca en las TRES listas (no siempre se sabe de cuál es).
  const enTodas = palabras.length > 0;
  const m = enTodas ? null : etqEscFilas();   // buscando no se filtra por escuela
  return etq.cuenta.filter(f => {
    if ((!enTodas && f.proveedor_id !== etq.emp) || !f.activo) return false;
    if (m && !m.has(etqClave(f))) return false;
    if (etq.tipo && etqTipo(f) !== etq.tipo) return false;
    const texto = etqSinTilde(`${f.prenda} ${f.color}`), num = f.talla.replace(/\D/g, '');
    return palabras.every(w => /^t?\d+$/.test(w) ? w.replace('t', '') === num : texto.includes(w));
  });
}

// v3.92 (Javier, 18-dic: «que no vaya apareciendo lo que ya no necesitamos a la vista»):
// lo que ya se ENTREGÓ completo a la escuela baja a un apartado cerrado «Entregado».
function etqEntregada(f) { const pz = Number(f.piezas) || 0; return pz > 0 && (Number(f.entregadas) || 0) >= pz; }
function etqVerEntregado() {
  etq.verEntregado = !etq.verEntregado;
  const c = document.getElementById('etq-renglones');
  if (c) c.innerHTML = etqRenglonesHtml();
}

function etqListaHtml() {
  const p = etqProv();
  const filas = etq.cuenta.filter(f => f.proveedor_id === etq.emp);
  const activas = filas.filter(f => f.activo), pend = filas.filter(f => !f.activo);
  // Con escuelas elegidas la cuenta de arriba es la de ellas, no la del proveedor entero.
  const mTot = etqEscFilas(), deEsc = f => { const e = mTot && mTot.get(etqClave(f)); return e ? e.bolsas : 0; };
  const totB = activas.reduce((s, f) => s + (mTot ? deEsc(f) : f.bolsas), 0);
  const totI = activas.reduce((s, f) => s + (mTot ? Math.max(0, deEsc(f) - etqFaltanVista(f, mTot)) : f.ultimo), 0);
  const ayuda = typeof ayudaHtml === 'function'
    ? ayudaHtml('etiquetas', 'Cada bolsa lleva una etiqueta con su número. Elija el proveedor y busque la prenda: escriba por ejemplo «pantalón 16» o toque Camisa, Pantalón, Falda o Short. Después toque la talla: ahí se imprimen las que faltan y se repone la que se dañó o se perdió. El número al lado de la talla es cuántas faltan. Se imprime desde la computadora del taller, que es la que tiene la impresora de etiquetas; en el celular solo se ve la cuenta.')
    : '';

  const empresas = etq.provs.map(x => `<button type="button" class="${x.id === etq.emp ? 'activa' : ''}" aria-pressed="${x.id === etq.emp}"
      onclick="etqElegirEmpresa('${x.id}')">${etqEsc(ETQ_EMPRESA[x.codigo] || x.codigo)}</button>`).join('');

  const tipos = [...new Set(activas.map(etqTipo))];
  if (etq.tipo && !tipos.includes(etq.tipo)) etq.tipo = null;
  const selector = tipos.length > 1 ? `
    <span class="etq-tipos" role="group" aria-label="Prenda">
      <button type="button" class="etq-chip${!etq.tipo ? ' sel' : ''}" onclick="etqElegirTipo('')">Todas</button>
      ${tipos.map(t => `<button type="button" class="etq-chip${etq.tipo === t ? ' sel' : ''}" onclick="etqElegirTipo('${etqEsc(t)}')">${etqEsc(t.charAt(0) + t.slice(1).toLowerCase())}</button>`).join('')}
    </span>` : '';

  const pendientes = pend.length
    ? `<div class="etq-nota">Todavía no se imprimen: ${[...new Set(pend.map(f => f.nota || `${f.prenda} ${f.color}`))].map(etqEsc).join(' · ')}</div>` : '';

  return `
    ${ayuda}
    ${espqPestanasHtml()}
    <div class="etq-top">
      <strong>Etiquetas de bolsa</strong>
      <span class="etq-seg" role="group" aria-label="Proveedor">${empresas}</span>
    </div>
    ${p ? `<div class="etq-linea">${escFiltroHtml('etq', etqEscuelas(), 'etq-esc')}<span>Código <strong>${etqEsc(p.codigo_mined || 'falta')}</strong> · ${etqNum(totI)} de ${etqNum(totB)} bolsas</span>
      <span class="etq-barra"><i style="width:${totB ? totI * 100 / totB : 0}%"></i></span></div>` : ''}
    ${p && !p.codigo_mined ? etqFaltaCodigoHtml(p) : ''}
    ${etq.recien ? etqRecienHtml() : ''}
    ${etqConteosHtml(true)}
    <div id="etq-foco" class="etq-foco-caja"></div>
    <div class="etq-buscar">
      <span class="etq-buscar-caja">${etqIco('buscar')}
        <input type="search" id="etq-busca" value="${etqEsc(etq.busca)}" placeholder="Buscar: pantalón 16" autocomplete="off" enterkeyhint="go"
          aria-label="Buscar prenda y talla" oninput="etqBuscar(this.value)" onkeydown="if (event.key === 'Enter') etqBuscarAbrir()"></span>
      ${selector}
    </div>
    <div id="etq-renglones">${etqRenglonesHtml()}</div>
    ${pendientes}
    ${typeof dashEs2026 === 'function' && dashEs2026() ? `<div class="etq-bodega"><strong>Bodega</strong>
      <button type="button" onclick="tareaIr('contar')">Contar</button>
      <button type="button" onclick="tareaIr('bodega')">Lo que hay</button>
      <button type="button" onclick="tareaIr('movimientos')">Movimientos</button>
      <button type="button" onclick="tareaIr('materiales')">Materiales</button></div>` : ''}`;
}

// Los renglones (se repintan solos al escribir en el buscador).
function etqRenglonesHtml() {
  const lista = etqFiltradas();
  const filtrando = !!(etq.tipo || etq.busca.trim());
  const mEsc = etq.busca.trim() ? null : etqEscFilas();
  if (!lista.length) {
    return `<div class="etq-nota" style="padding:10px 0">${etq.busca.trim() ? 'No hay ninguna prenda así en ninguna de las tres listas.' : filtrando ? 'No hay ninguna prenda así de este proveedor.' : 'Este proveedor no tiene prendas en el pedido.'}
      ${filtrando ? '<button type="button" class="etq-chip" onclick="etqLimpiarFiltro()">Ver todas</button>' : ''}</div>`;
  }
  // Atajo: lo que ya está empezado y no se ha terminado.
  // v3.104: solo lo que de verdad falta; lo que llegó a su tope no sale aquí.
  const empezadas = filtrando ? [] : lista.filter(f => f.ultimo > 0 && etqFaltanVista(f, mEsc) > 0 && !etqEntregada(f));
  const seguir = empezadas.length ? `
    <div class="etq-seguir"><span>Seguir con</span>
      ${empezadas.map(f => `<button type="button" onclick="etqAbrir('${etqEsc(etqClave(f))}')">${etqPunto(f.color)}${etqEsc(f.prenda)} <b>${etqEsc(f.talla)}</b> · faltan ${etqNum(etqFaltanVista(f, mEsc))}</button>`).join('')}
    </div>` : '';
  // Sin buscar: lo ya entregado completo no estorba, va al apartado del final.
  const entregadas = filtrando ? [] : lista.filter(etqEntregada);
  const aLaVista = filtrando ? lista : lista.filter(f => !etqEntregada(f));
  const grupos = new Map();
  const variasListas = new Set(aLaVista.map(f => f.proveedor_id)).size > 1;
  for (const f of aLaVista) {
    const k = `${f.proveedor_id}|${f.prenda}|${f.color}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(f);
  }
  let apartado = '';
  if (entregadas.length) {
    const pz = entregadas.reduce((t, f) => t + (Number(f.piezas) || 0), 0);
    const porPrenda = new Map();
    for (const f of entregadas) {
      const k = `${f.prenda}|${f.color}`;
      if (!porPrenda.has(k)) porPrenda.set(k, []);
      porPrenda.get(k).push(f);
    }
    apartado = `
    <div class="etq-ren etq-entregado${etq.verEntregado ? ' abierta' : ''}">
      <button type="button" class="etq-ren-nom" aria-expanded="${!!etq.verEntregado}" onclick="etqVerEntregado()">
        <span>✔ Entregado</span>
        <small>${etqNum(pz)} prendas · ${entregadas.length} ${entregadas.length === 1 ? 'talla' : 'tallas'}</small><i class="etq-flecha" aria-hidden="true"></i>
      </button>
      ${etq.verEntregado ? [...porPrenda.values()].map(g => `
      <div class="etq-entregado-fila"><span>${etqPunto(g[0].color)}${etqEsc(g[0].prenda)} ${etqEsc(g[0].color)}</span>
        <div class="etq-ren-tallas">${g.map(f => etqTallaBtnHtml(f)).join('')}</div></div>`).join('') : ''}
    </div>`;
  }
  if (!aLaVista.length) {
    return `<div class="etq-nota" style="padding:10px 0">Todo lo de este proveedor ya se entregó.</div>` + apartado;
  }
  // Lista plegable: cada prenda es un renglón; al tocarla se abren sus tallas.
  // Buscando o con una prenda elegida, se muestran abiertas.
  return seguir + [...grupos.entries()].map(([k, g]) => {
    const faltan = g.reduce((t, f) => t + (mEsc ? etqFaltanVista(f, mEsc) : f.bolsas - f.ultimo), 0);
    const abierta = filtrando || etq.abierta === k;
    return `
    <div class="etq-ren${abierta ? ' abierta' : ''}">
      <button type="button" class="etq-ren-nom" aria-expanded="${abierta}" onclick="etqPlegar('${etqEsc(k)}')">
        <span>${etqPunto(g[0].color)}${etqEsc(g[0].prenda)} ${etqEsc(g[0].color)}${variasListas ? ` · <b>${etqEsc(etqListaDe(g[0].proveedor_id))}</b>` : ''}</span>
        <small>${faltan > 0 ? `faltan ${etqNum(faltan)}` : '✔ completa'}</small><i class="etq-flecha" aria-hidden="true"></i>
      </button>
      ${abierta ? `<div class="etq-ren-tallas">${g.map(f => etqTallaBtnHtml(f, mEsc)).join('')}</div>` : ''}
    </div>`;
  }).join('') + apartado;
}
function etqPlegar(k) {
  etq.abierta = etq.abierta === k ? null : k;
  const c = document.getElementById('etq-renglones');
  if (c) c.innerHTML = etqRenglonesHtml();
}
function etqBuscar(txt) {
  etq.busca = txt;
  const c = document.getElementById('etq-renglones');
  if (c) c.innerHTML = etqRenglonesHtml();
}
// Enter en el buscador: si quedó una sola talla, la abre.
function etqBuscarAbrir() {
  const lista = etqFiltradas();
  if (lista.length === 1) etqAbrirDe(lista[0].proveedor_id, etqClave(lista[0]));
}
function etqElegirTipo(t) { etq.tipo = t || null; etqRender(); }
function etqLimpiarFiltro() { etq.tipo = null; etq.busca = ''; etqRender(); }

function etqTallaBtnHtml(f, mEsc) {
  const faltan = mEsc ? etqFaltanVista(f, mEsc) : etqLim(f) - f.ultimo;
  const estado = faltan <= 0 ? (etqEnTope(f) ? 'lista tope' : 'lista') : f.ultimo > 0 ? 'empezada' : 'nueva';
  if (etqEntregada(f)) {
    return `<button type="button" class="etq-t entregada" onclick="etqAbrirDe('${f.proveedor_id}','${etqEsc(etqClave(f))}')"
      aria-label="${etqEsc(f.prenda)} ${etqEsc(f.color)} ${etqEsc(f.talla)}: entregada, ${etqNum(f.piezas)} prendas"><b>${etqEsc(f.talla)}</b>${etqNum(f.piezas)}</button>`;
  }
  return `<button type="button" class="etq-t ${estado}" onclick="etqAbrirDe('${f.proveedor_id}','${etqEsc(etqClave(f))}')"
      aria-label="${etqEsc(f.prenda)} ${etqEsc(f.color)} ${etqEsc(f.talla)}: ${faltan > 0 ? 'faltan ' + faltan : etqEnTope(f) ? 'llegó al tope por tela' : 'completa'}"><b>${etqEsc(f.talla)}</b>${faltan > 0 ? etqNum(faltan) : etqEnTope(f) ? 'tope' : '✔'}</button>`;
}

function etqFaltaCodigoHtml(p) {
  return `
    <div class="alert alert-error" style="margin:10px 0">
      Falta el código de proveedor de ${etqEsc(ETQ_EMPRESA[p.codigo] || p.codigo)}. Sin el código no se imprime.
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
        <input type="text" id="etq-codigo-nuevo" placeholder="00-000" inputmode="numeric" maxlength="12" style="max-width:130px" aria-label="Código de proveedor">
        <button type="button" class="btn btn-primary btn-sm" onclick="etqGuardarCodigo()">Guardar código</button>
      </div>
    </div>`;
}

// ── Vista 2: una prenda y talla ──
function etqTallaHtml(f) {
  const p = etqProv();
  const lim = etqLim(f), conTope = etqEnTope(f);
  const faltan = Math.max(lim - f.ultimo, 0), pct = f.bolsas ? f.ultimo * 100 / f.bolsas : 0;
  const sinCodigo = !p || !p.codigo_mined, impar = f.piezas % 2 === 1;
  const quedan = Math.max(f.bolsas - f.ultimo, 0);
  const tope = Math.min(quedan, 500), todas = Math.min(faltan > 0 ? faltan : quedan, 500);
  if (etq.n == null || etq.n > tope || etq.n < 1) etq.n = Math.min(todas, 50);
  const rapidas = [10, 25, 50, 100].filter(n => n < todas);

  const topeHtml = !conTope ? '' : `<div class="etq-tope${f.ultimo >= f.tope_bolsas ? ' lleno' : ''}">
      <strong>Tope: ${etqNum(f.tope_bolsas)} bolsas</strong> (${etqNum(f.tope_prendas)} prendas) · van <strong>${etqNum(f.ultimo)}</strong>${f.ultimo < f.tope_bolsas ? ` · faltan ${etqNum(f.tope_bolsas - f.ultimo)} para el tope` : f.ultimo > f.tope_bolsas ? ` · <strong>${etqNum(f.ultimo - f.tope_bolsas)} por encima del tope</strong>` : ''}</div>`;
  const mE = etqEscFilas(), fe = mE && mE.get(etqClave(f));
  // v3.125 (Javier, 22-dic): con escuelas elegidas, SU cuenta va primero y en grande.
  const nEsc = !fe ? 0 : etqEscuelas().filter(e => _tpEscuelasSel.includes(e.id)).length;
  const escHtml = !fe ? '' : `<div class="etq-esc-cta"><b>${etqNum(fe.bolsas)} ${fe.bolsas === 1 ? 'bolsa' : 'bolsas'}</b><span>${etqNum(fe.piezas)} prendas · ${nEsc === 1 ? 'la escuela elegida' : `las ${nEsc} escuelas elegidas`}${Number(f.entregadas) > 0 ? '' : etqFaltanVista(f, mE) > 0 ? `<br>Faltan <strong>${etqNum(etqFaltanVista(f, mE))}</strong> bolsas` : '<br>✔ Ya están impresas'}</span></div>`;
  const av = quedan > 0 ? etqAvisoOrden(f, 1) : null;
  const avisoHtml = !av ? '' : `<div class="etq-tope lleno"><strong>${etqEsc(av.titulo)}.</strong> ${etqEsc(av.texto)}
        ${av.fila ? `<br><button type="button" class="btn btn-primary btn-sm" onclick="etqIrALista('${av.fila.proveedor_id}','${etqEsc(etqClave(av.fila))}')">${etqEsc(av.boton)}</button>` : ''}
        <br>Si igual va a empacar esta, imprima abajo: queda anotado el aviso.</div>`;
  const imprimir = quedan <= 0
    ? '<div class="etq-ok">✔ Ya están todas las etiquetas de este pedido.</div>'
    : !etqPuedeMandar() ? etqSinImpresoraHtml()
    : sinCodigo ? '<div class="alert alert-error">Falta el código de proveedor: se pone en la pantalla anterior.</div>'
    : `
    <div class="etq-cuantas">
      <button type="button" class="etq-mm" onclick="etqCambiarN(-1)" aria-label="Una menos">−</button>
      <input type="number" id="etq-n" min="1" max="${tope}" value="${etq.n}" inputmode="numeric" aria-label="Cuántas etiquetas" oninput="etqEscribirN(this.value)">
      <button type="button" class="etq-mm" onclick="etqCambiarN(1)" aria-label="Una más">+</button>
      ${rapidas.map(n => `<button type="button" class="etq-chip" data-n="${n}" onclick="etqFijarN(${n})">${n}</button>`).join('')}
      <button type="button" class="etq-chip" data-n="${todas}" onclick="etqFijarN(${todas})">${faltan > 0 && etqEnTope(f) ? 'Hasta el tope' : 'Todas'}</button>
    </div>
    <button type="button" class="etq-btn-imprimir" id="etq-btn-imprimir" onclick="etqImprimirSiguientes()">
      ${etqIco('imprimir')}<strong id="etq-btn-tit"></strong><small id="etq-btn-sub"></small>
    </button>`;

  const puedeReponer = f.ultimo > 0 && !sinCodigo && etqPuedeMandar();
  const hist = etq.verHist && etq.hist.length ? `<div class="etq-hist-caja">${etq.hist.map(h => etqHistFilaHtml(h, f)).join('')}</div>` : '';

  return `
    <div class="etq-top">
      <button type="button" class="etq-volver" onclick="etqCerrar()" aria-label="Volver a las prendas">${etqIco('volver')}</button>
      <strong>${etqPunto(f.color)}${etqEsc(f.prenda)} ${etqEsc(f.color)} ${etqEsc(f.talla)}</strong>
      <span class="etq-emp-chico">${etqEsc(ETQ_EMPRESA[(p || {}).codigo] || '')}</span>
    </div>
    ${escHtml}<div class="etq-linea"><span>${fe ? `Todo ${etqEsc(etqListaDe(f.proveedor_id))}: ` : ''}<strong>${etqNum(f.ultimo)}</strong> de ${etqNum(f.bolsas)} bolsas · ${conTope && faltan <= 0 && f.ultimo < f.bolsas ? `tope <strong class="falta">${etqNum(f.tope_bolsas)}</strong>` : `faltan <strong class="falta">${etqNum(faltan)}</strong>`}${impar ? ` · la ${etqCtl(f.bolsas)} lleva 1` : ''}${Number(f.sin_empacar) > 0 ? ` · <strong class="falta">${etqNum(f.sin_empacar)} impresas sin empacar</strong>` : ''}</span>
      <span class="etq-barra"><i style="width:${pct}%"></i></span></div>
    ${topeHtml}
    ${etqOrigenHtml(f)}
    ${etq.recien ? etqRecienHtml() : ''}
    ${etqConteosHtml()}
    <div id="etq-vista" class="etq-vista" aria-label="Así sale la etiqueta que sigue"></div>
    <div id="etq-foco" class="etq-foco-caja"></div>
    ${etq.recien || etq.reponer ? '' : avisoHtml + imprimir}
    ${etq.recien ? '' : (etq.reponer ? etqReponerHtml(f) : `
    <div class="etq-enlaces">
      ${puedeReponer ? `<button type="button" class="etq-necesita-impresora" onclick="etqReponerAbrir()">${etqIco('recargar')} Reponer una</button>` : ''}
      ${etq.hist.length ? `<button type="button" onclick="etqVerHist()">${etqIco('lista')} ${etq.verHist ? 'Ocultar' : 'Ver'} lo impreso</button>` : ''}
    </div>`)}
    ${hist}
    ${etq.recien || etq.reponer ? '' : etqCajasHtml(f)}`;
}

// ── Hojas de caja (Kyocera, carta) ──────────────────────────────────────
// Cada caja lleva un rango continuo de bolsas que YA tienen etiqueta. Las
// bolsas por caja quedan guardadas por prenda y talla (etiqueta_caja_config).
// Volver a sacar una hoja no suma; borrar solo la última (sus bolsas vuelven
// a quedar sin caja).
const ETQ_CAJA_BOLSAS = 30;   // lo que cabe en la caja (Javier, 3-dic); se cambia por talla
function etqEnCaja() { return etq.cajas.length ? Math.max(...etq.cajas.map(c => c.hasta)) : 0; }
function etqPrendasCaja(f, c) { return (c.hasta - c.desde + 1) * 2 - (c.hasta >= f.bolsas && f.piezas % 2 === 1 ? 1 : 0); }
function etqCajasHtml(f) {
  const enCaja = etqEnCaja(), libres = Math.max(f.ultimo - enCaja, 0);
  const n = etq.cajaCfg || ETQ_CAJA_BOLSAS;
  const completas = n ? Math.floor(libres / n) : 0;
  let acciones = '';
  if (libres <= 0) {
    acciones = f.ultimo ? (enCaja >= f.bolsas ? '<div class="etq-ok">✔ Todas las bolsas del pedido tienen caja.</div>'
      : '<div class="etq-caja-nota">Todas las bolsas etiquetadas ya tienen caja. Cuando se impriman más etiquetas, aquí se sacan sus cajas.</div>')
      : '<div class="etq-caja-nota">Todavía no hay bolsas etiquetadas.</div>';
  } else {
    const d = enCaja + 1;
    acciones = `<div class="etq-caja-botones">
      ${completas >= 1 ? `<button type="button" ${etqKyoLista() && !etq.ocupado ? '' : 'disabled'} class="etq-btn-caja" onclick="etqCajaSacar(1, false)">${etqIco('imprimir')} Sacar 1 caja <small>bolsas ${etqCtl(d)}–${etqCtl(d + n - 1)}</small></button>` : ''}
      ${completas >= 2 ? `<button type="button" ${etqKyoLista() && !etq.ocupado ? '' : 'disabled'} class="etq-btn-caja sec" onclick="etqCajaSacar(${completas}, false)">${etqIco('imprimir')} Sacar las ${completas} cajas completas <small>bolsas ${etqCtl(d)}–${etqCtl(d + completas * n - 1)}</small></button>` : ''}
      ${libres % n && completas === 0 ? `<button type="button" ${etqKyoLista() && !etq.ocupado ? '' : 'disabled'} class="etq-btn-caja sec" onclick="etqCajaSacar(1, true)">${etqIco('imprimir')} Caja con las ${libres} que hay <small>bolsas ${etqCtl(d)}–${etqCtl(f.ultimo)}${f.ultimo < f.bolsas ? ' · faltan etiquetas para llenarla' : ''}</small></button>` : ''}
    </div>`;
  }
  const lista = etq.verCajas && etq.cajas.length ? `<div class="etq-caja-lista">${etq.cajas.map((c, i) => `
      <div class="etq-caja-fila">
        <span><strong>Caja ${c.numero}</strong> · bolsas ${etqCtl(c.desde)}–${etqCtl(c.hasta)} · ${etqNum(etqPrendasCaja(f, c))} prendas${c.veces > 1 ? ` · sacada ${c.veces} veces` : ''}</span>
        <span class="etq-caja-acc">
          <button type="button" ${etqKyoLista() && !etq.ocupado ? '' : 'disabled title="La Kyocera del taller no está lista"'} onclick="etqCajaOtraVez('${c.id}')">Volver a sacar</button>
          <button type="button" onclick="etqCajaAqui('${c.id}')" title="Abre la hoja en este aparato para imprimirla aquí">Imprimir aquí</button>
          ${i === 0 ? `<button type="button" class="rojo" onclick="etqCajaBorrar('${c.id}', ${c.numero})">Borrar</button>` : ''}
        </span>
      </div>`).join('')}</div>` : '';
  return `
    <div class="etq-cajas">
      <div class="etq-cajas-tit">${etqIco('lista')} Hojas de caja <small>(salen en la Kyocera del taller, hoja carta)</small></div>
      <div class="etq-kyo ${etqKyoTexto().clase}">🖨 ${etqEsc(etqKyoTexto().txt)}</div>
      ${etqCajaColaHtml()}
      <div class="etq-linea"><span><strong>${etqNum(etq.cajas.length)}</strong> cajas · bolsas en caja <strong>${etqNum(enCaja)}</strong> de ${etqNum(f.ultimo)} etiquetadas · sin caja <strong class="falta">${etqNum(libres)}</strong></span></div>
      <label class="etq-caja-cant">Bolsas por caja
        <input type="number" id="etq-caja-n" min="1" max="500" inputmode="numeric" value="${n}" placeholder="${ETQ_CAJA_BOLSAS}" onchange="etqCajaGuardarCantidad(this.value)">
      </label>
      ${acciones}
      ${etq.cajas.length ? `<div class="etq-enlaces"><button type="button" onclick="etqVerCajas()">${etqIco('lista')} ${etq.verCajas ? 'Ocultar' : 'Ver'} las cajas</button></div>` : ''}
      ${lista}
    </div>`;
}
function etqVerCajas() { etq.verCajas = !etq.verCajas; etqRender(); }
function etqCajaParams(f) {
  return { p_temporada: etq.temporadaId, p_proveedor: f.proveedor_id, p_prenda: f.prenda, p_color: f.color, p_talla: f.talla };
}
async function etqCajaGuardarCantidad(txt) {
  const f = etqFila(); const n = parseInt(txt, 10);
  if (!f) return;
  if (!(n >= 1 && n <= 500)) { showToast('Las bolsas por caja van de 1 a 500', 'warn'); return; }
  if (n === etq.cajaCfg) return;
  try {
    await supaFetch('rpc/etiqueta_caja_guardar_cantidad', 'POST', { ...etqCajaParams(f), p_bolsas: n });
    etq.cajaCfg = n; etqRender();
    showToast(`Guardado: ${n} bolsas por caja`, 'success');
  } catch (e) { showToast('No se guardó la cantidad: ' + e.message, 'error'); }
}
// La ventana se abre en el mismo toque (si no, el navegador la bloquea).
function etqCajaVentana() {
  const w = window.open('', '_blank');
  if (w) w.document.write('<p style="font:16px sans-serif;padding:20px">Preparando la hoja de caja…</p>');
  else showToast('El navegador bloqueó la ventana de impresión: permita ventanas emergentes para esta página', 'warn', 8000);
  return w;
}
function etqCajaImprimir(w, f, cajas) {
  if (!w) return;
  w.document.open(); w.document.write(etqCajaHojaHtml(f, cajas)); w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch (_) { /* el usuario imprime a mano */ } }, 900);
}
async function etqCajaSacar(cajas, incompleta) {
  const f = etqFila(); const n = etq.cajaCfg || ETQ_CAJA_BOLSAS;
  if (!f || etq.ocupado) return;
  etq.ocupado = true; etqRender();
  if (!await etqKyoRevisar()) {
    etq.ocupado = false; etqRender();
    showToast(etqKyoTexto().txt + ' Encienda la Kyocera y vuelva a intentar: no se anotó ninguna caja.', 'warn', 9000);
    return;
  }
  let nuevas = [];
  try {
    const r = await supaFetch('rpc/etiqueta_caja_sacar', 'POST', { ...etqCajaParams(f), p_bolsas: n, p_cajas: cajas, p_incompleta: !!incompleta });
    nuevas = (r && r.cajas) || [];
    // La caja ya quedó anotada: si la lista no se puede refrescar (mala señal), igual se manda la hoja.
    try { await etqCargarHistorial(); } catch (_) { /* se refresca después */ }
    showToast(nuevas.length === 1 ? `Caja ${nuevas[0].numero} anotada` : `${nuevas.length} cajas anotadas`, 'success');
  } catch (e) {
    showToast('No se sacó la hoja: ' + e.message + ' Antes de volver a intentar, vea en la lista de abajo si la caja quedó anotada.', 'error', 10000);
    try { await etqCargarHistorial(); } catch (_) { /* sin señal */ }
    etq.ocupado = false; etqRender(); return;
  }
  try { await etqCajaMandarTaller(f, nuevas); }
  catch (e) { showToast('La caja quedó anotada, pero no se mandó a la Kyocera: ' + e.message + '. Use «Volver a sacar».', 'error', 10000); }
  finally { etq.ocupado = false; etqRender(); }
}
async function etqCajaOtraVez(id) {
  const f = etqFila();
  if (!f || etq.ocupado) return;
  etq.ocupado = true; etqRender();
  if (!await etqKyoRevisar()) {
    etq.ocupado = false; etqRender();
    showToast(etqKyoTexto().txt + ' Encienda la Kyocera y vuelva a intentar.', 'warn', 9000);
    return;
  }
  try {
    const c = await supaFetch('rpc/etiqueta_caja_reimprimir', 'POST', { p_id: id });
    await etqCajaMandarTaller(f, [c]);
    try { await etqCargarHistorial(); } catch (_) { /* ya se mandó; la lista se refresca después */ }
  } catch (e) {
    showToast('No se pudo: ' + e.message, 'error');
  } finally { etq.ocupado = false; etqRender(); }
}
// Imprimir la hoja en ESTE aparato (cuadro de imprimir del navegador), sin contarla de nuevo.
function etqCajaAqui(id) {
  const f = etqFila(); const c = etq.cajas.find(x => x.id === id);
  if (!f || !c) return;
  etqCajaImprimir(etqCajaVentana(), f, [c]);
}
async function etqCajaBorrar(id, numero) {
  if (etq.ocupado) return;
  if (!(await confirmar(`¿Borrar la caja ${numero}? Sus bolsas vuelven a quedar sin caja y la próxima hoja usa otra vez ese número.`))) return;
  if (etq.ocupado) return;
  etq.ocupado = true;
  try {
    await supaFetch('rpc/etiqueta_caja_borrar', 'POST', { p_id: id, p_motivo: 'Borrada desde la app' });
    await etqCargarHistorial();
    showToast(`Caja ${numero} borrada`, 'success');
  } catch (e) { showToast('No se borró: ' + e.message, 'error'); }
  finally { etq.ocupado = false; etqRender(); }
}
// Una hoja carta ACOSTADA por caja, una línea por dato (Javier 3-dic): prenda,
// talla, cantidad, proveedor, código y una línea chica de control nuestro.
// Sin «de N» cajas ni el rango de n.º de bolsas (Javier, 3-dic); el rango queda en la app. Base: hoja_caja.py (v2, 27-nov,
// el que se le hizo a Nelson) + «de N» y el rango de n.º de bolsas.
// v3.79 (Javier, 13-dic): la hoja de caja puede llevar otro nombre que la etiqueta
// de bolsa (proveedor.nombre_caja). Si no tiene, sale el de la etiqueta, como antes.
function etqCajaNombre(p) { return (p && (p.nombre_caja || p.nombre_etiqueta || p.nombre)) || ''; }
function etqCajaHojaHtml(f, cajas) {
  const p = etq.provs.find(x => x.id === f.proveedor_id) || {};
  const hojas = cajas.map(c => {
    const bolsas = c.hasta - c.desde + 1, prendas = etqPrendasCaja(f, c), impar = prendas % 2 === 1;
    return `
    <section class="h">
      <div class="r prenda"><b>${etqEsc(f.prenda)} ${etqEsc(f.color)}</b></div>
      <div class="r talla"><b>${etqEsc(f.talla)}</b></div>
      <div class="r cant"><b><span class="n">${prendas}</span> UNIDADES</b></div>
      <div class="r prov"><b>${etqEsc(etqCajaNombre(p))}</b></div>
      <div class="r cod"><b><span class="et">CÓDIGO PROVEEDOR</span>${etqEsc(p.codigo_mined || '')}</b></div>
      <div class="r nuestro"><b>CAJA ${c.numero} · ${bolsas} BOLSAS DE 2${impar ? ' (LA ÚLTIMA DE 1)' : ''}</b></div>
    </section>`;
  }).join('');
  // Letra lo más grande que quepa (Javier, 3-dic): cada texto parte grande y
  // un ajuste al abrir la hoja lo achica solo si se sale de su recuadro.
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Caja ${etqEsc(f.prenda)} ${etqEsc(f.talla)}</title><style>
    @page { size: letter landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
    .h { width: 259mm; height: 195mm; border: 1.6mm solid #000; display: flex; flex-direction: column; overflow: hidden; break-after: page; page-break-after: always; }
    .h:last-child { break-after: auto; page-break-after: auto; }
    /* Una línea por dato, sin títulos, centrado (Javier, 3-dic). Lo del MINED
       grande; la línea de abajo (caja · bolsas · n.º) es control nuestro. */
    .h { border-width: 2.2mm; }
    .r { display: flex; align-items: center; justify-content: center; padding: 0 6mm; border-bottom: .5mm solid #000; overflow: hidden; }
    .r:last-child { border-bottom: 0; }
    .r b { display: block; max-width: 100%; font-weight: 700; line-height: .95; white-space: nowrap; text-align: center; }
    /* Letra «negra» (Arial Black) en lo que se lee de lejos; si el aparato no la tiene, Arial negrita. */
    .prenda b, .talla b, .cant b, .cod b { font-family: 'Arial Black', 'Arial Bold', Arial, sans-serif; font-weight: 900; }
    .prenda { height: 32mm; } .prenda b { font-size: 96pt; letter-spacing: -1pt; }
    .talla  { height: 56mm; } .talla b  { font-size: 190pt; letter-spacing: -3pt; }
    .cant   { height: 42mm; } .cant b   { font-size: 60pt; line-height: 1; } .cant .n { font-size: 122pt; letter-spacing: -2pt; }
    .prov   { height: 24mm; padding: 4mm 6mm; } .prov b   { font-size: 44pt; }
    .cod    { height: 27mm; } .cod .et { font-family: Arial, sans-serif; font-size: 15pt; font-weight: 700; letter-spacing: 0; margin-right: 6mm; vertical-align: middle; } .cod b    { font-size: 84pt; letter-spacing: 2pt; }
    .nuestro { flex: 1; justify-content: flex-end; } .nuestro b { font-size: 20pt; font-weight: 700; color: #000; }
  </style><script>
    // Cada dato parte grande y se achica solo si no cabe a lo ancho de su línea.
    // (max-width 100%: el <b> mide a lo sumo la línea; si el texto es más largo, desborda)
    function tam(e) { return parseFloat(getComputedStyle(e).fontSize); }
    function cabe() {
      document.querySelectorAll('.r b').forEach(e => {
        for (let n = 0; n < 80 && e.scrollWidth > e.clientWidth + 1; n++) e.style.fontSize = (tam(e) * 0.96) + 'px';
      });
    }
    window.addEventListener('load', cabe);
  <\/script></head><body>${hojas}</body></html>`;
}

// La misma hoja dibujada como imagen (carta acostada, 150 dpi = 1650 × 1275)
// para mandarla a la Kyocera por la compu del taller (caja_trabajo, v3.68).
// Medidas iguales a etqCajaHojaHtml; cada texto se achica si no cabe a lo ancho.
const ETQ_CAJA_DPI = 150;
function etqCajaPng(f, c) {
  const mm = v => v * ETQ_CAJA_DPI / 25.4, pt = v => v * ETQ_CAJA_DPI / 72;
  const cv = document.createElement('canvas'); cv.width = 1650; cv.height = 1275;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
  const p = etq.provs.find(x => x.id === f.proveedor_id) || {};
  const bolsas = c.hasta - c.desde + 1, prendas = etqPrendasCaja(f, c), impar = prendas % 2 === 1;
  const X = mm(10), Y = mm(10), W = mm(259), H = mm(195), B = mm(2.2);
  g.fillRect(X, Y, W, B); g.fillRect(X, Y + H - B, W, B); g.fillRect(X, Y, B, H); g.fillRect(X + W - B, Y, B, H);
  const NEGRA = '"Arial Black", "Arial Bold", Arial, sans-serif', ARIAL = 'Arial, Helvetica, sans-serif';
  const fuente = (peso, tam, fam, esp) => { g.font = `${peso} ${tam}px ${fam}`; if ('letterSpacing' in g) g.letterSpacing = (esp || 0) + 'px'; };
  // piezas: [{t, peso, tam(pt), fam, esp(pt)}] en una misma línea; se achican juntas hasta caber en «ancho».
  function linea(piezas, y0, alto, ancho, alinear, sep) {
    let k = 1, total = 0;
    const medir = () => {
      total = 0;
      piezas.forEach((q, i) => { fuente(q.peso, pt(q.tam) * k, q.fam, pt(q.esp || 0) * k); q.w = g.measureText(q.t).width; q.m = g.measureText(q.t); total += q.w + (i ? pt(sep || 0) * k : 0); });
    };
    medir();
    for (let n = 0; n < 80 && total > ancho; n++) { k *= 0.96; medir(); }
    // Centro vertical del texto más alto de la línea; los demás van a su misma base.
    const alta = piezas.reduce((a, q) => (q.m.actualBoundingBoxAscent > a.m.actualBoundingBoxAscent ? q : a), piezas[0]);
    const base = y0 + alto / 2 + (alta.m.actualBoundingBoxAscent - alta.m.actualBoundingBoxDescent) / 2;
    let x = alinear === 'der' ? X + W - B - mm(6) - total : X + (W - total) / 2;
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    piezas.forEach((q, i) => {
      if (i) x += pt(sep || 0) * k;
      fuente(q.peso, pt(q.tam) * k, q.fam, pt(q.esp || 0) * k);
      const yq = q.medio ? y0 + alto / 2 + (q.m.actualBoundingBoxAscent - q.m.actualBoundingBoxDescent) / 2 : base;
      g.fillText(q.t, x, yq); x += q.w;
    });
  }
  const ancho = W - 2 * B - mm(12);
  const filas = [
    [32, [{ t: `${f.prenda} ${f.color}`, peso: 900, tam: 96, fam: NEGRA, esp: -1 }]],
    [56, [{ t: f.talla, peso: 900, tam: 190, fam: NEGRA, esp: -3 }]],
    [42, [{ t: String(prendas), peso: 900, tam: 122, fam: NEGRA, esp: -2 }, { t: 'UNIDADES', peso: 900, tam: 60, fam: NEGRA }], 0, 14],
    [24, [{ t: etqCajaNombre(p), peso: 700, tam: 44, fam: ARIAL }]],
    [27, [{ t: 'CÓDIGO PROVEEDOR', peso: 700, tam: 15, fam: ARIAL, medio: true }, { t: p.codigo_mined || '', peso: 900, tam: 84, fam: NEGRA, esp: 2 }], 0, 17],
  ];
  let y = Y + B;
  filas.forEach(([alto, piezas, , sep]) => {
    const h = mm(alto);
    linea(piezas, y, h, alto === 24 ? ancho - mm(0) : ancho, 'centro', sep);
    y += h; g.fillRect(X + B, y - mm(0.25), W - 2 * B, mm(0.5));
  });
  const resto = Y + H - B - y;
  linea([{ t: `CAJA ${c.numero} · ${bolsas} BOLSAS DE 2${impar ? ' (LA ÚLTIMA DE 1)' : ''}`, peso: 700, tam: 20, fam: ARIAL }], y, resto, ancho, 'der');
  return cv;
}
// Manda las hojas a la cola de la Kyocera y despierta a la compu del taller.
async function etqCajaMandarTaller(f, cajas) {
  const ids = [];
  for (const c of cajas) {
    const fila = await supaFetch('caja_trabajo', 'POST', {
      caja_id: c.id, nombre: `Caja ${c.numero} ${f.prenda} ${f.color} ${f.talla}`,
      png: etqCajaPng(f, c).toDataURL('image/png').split(',')[1],
    }, '?select=id');
    const r = Array.isArray(fila) ? fila[0] : fila;
    if (r && r.id) ids.push(r.id);
  }
  etqTimbrar('hoja de caja', true);
  etq.cajaCola = { ids, numeros: cajas.map(c => c.numero), estado: 'pendiente', mensaje: '', desde: Date.now() };
  etqRender();
  etqCajaSeguir(ids);
}
// Sigue lo mandado (cada 3 s, hasta 10 min) y lo muestra en la pantalla.
async function etqCajaSeguir(ids) {
  const clave = ids.join(',');
  while (etq.cajaCola && etq.cajaCola.ids.join(',') === clave && !etq.cajaCola.fin) {
    await new Promise(ok => setTimeout(ok, 3000));
    if (!etq.cajaCola || etq.cajaCola.ids.join(',') !== clave) return;
    let filas = [];
    try { filas = await supaFetch('caja_trabajo', 'GET', null, `?id=in.(${ids.join(',')})&select=estado,mensaje`); } catch (_) { continue; }
    const est = filas.map(x => x.estado);
    const cc = etq.cajaCola;
    if (est.length && est.every(e => e === 'impreso')) { cc.estado = 'impreso'; cc.fin = true; showToast('Hoja de caja impresa en la Kyocera', 'success'); }
    else if (est.some(e => e === 'error' || e === 'cancelado')) { cc.estado = 'error'; cc.fin = true; cc.mensaje = (filas.find(x => x.estado !== 'impreso' && x.mensaje) || {}).mensaje || ''; }
    else if (est.some(e => e === 'imprimiendo')) cc.estado = 'imprimiendo';
    if (!cc.fin && Date.now() - cc.desde > 10 * 60 * 1000) { cc.estado = 'espera'; cc.fin = true; }
    etqRenderSuave();
  }
}
async function etqCajaCancelarCola() {
  const cc = etq.cajaCola; if (!cc) return;
  try {
    const n = await supaFetch('rpc/caja_trabajo_cancelar', 'POST', { p_ids: cc.ids });
    showToast(n ? 'Cancelado: no se imprime' : 'Ya no se puede: la compu del taller ya la tomó', n ? 'success' : 'warn');
    if (n) { cc.estado = 'error'; cc.mensaje = 'Cancelada desde la app'; cc.fin = true; }
  } catch (e) { showToast('No se pudo cancelar: ' + e.message, 'error'); }
  etqRender();
}
function etqCajaColaHtml() {
  const cc = etq.cajaCola; if (!cc) return '';
  const que = cc.numeros.length === 1 ? `Caja ${cc.numeros[0]}` : `Cajas ${cc.numeros.join(', ')}`;
  const txt = {
    pendiente: `⏳ ${que}: en espera de la compu del taller (Kyocera)… <button type="button" onclick="etqCajaCancelarCola()">Cancelar</button>`,
    imprimiendo: `🖨 ${que}: imprimiendo en la Kyocera…`,
    impreso: `✔ ${que}: impresa en la Kyocera.`,
    error: `✖ ${que}: no salió${cc.mensaje ? ' — ' + etqEsc(cc.mensaje) : ''}. Use «Volver a sacar».`,
    espera: `⏳ ${que}: sigue en espera. ¿Está encendida la compu del taller? Sale sola cuando la enciendan.`,
  }[cc.estado] || '';
  return `<div class="etq-caja-nota etq-caja-cola ${cc.estado}">${txt}</div>`;
}

// Reponer: se tocan los números ya impresos.
function etqReponerHtml(f) {
  const sel = etq.reponer;
  let botones = '';
  for (let c = 1; c <= f.ultimo; c++) {
    botones += `<button type="button" class="etq-num${sel.has(c) ? ' sel' : ''}" aria-pressed="${sel.has(c)}" onclick="etqReponerTocar(${c}, this)">${etqCtl(c)}</button>`;
  }
  return `
    <div class="etq-guia">Toque las que hay que volver a sacar (salen con su mismo número)</div>
    <div class="etq-nums">${botones}</div>
    <div class="etq-pie">
      <button type="button" class="btn btn-ghost" onclick="etqReponerCerrar()">Cancelar</button>
      <button type="button" class="btn btn-primary" id="etq-btn-reponer" onclick="etqReponer()" ${sel.size ? '' : 'disabled'}>${etqReponerTxt()}</button>
    </div>`;
}
function etqReponerTxt() {
  const n = etq.reponer ? etq.reponer.size : 0;
  return n ? `Volver a sacar ${n}: ${etqResumirLista([...etq.reponer])}` : 'Toque un número';
}

function etqHistFilaHtml(h, f) {
  const fecha = new Date(h.creado_en).toLocaleString('es-SV', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const que = h.tipo === 'nueva'
    ? `${etqCtl(h.desde)}${h.hasta > h.desde ? ' a ' + etqCtl(h.hasta) : ''} (${etqNum(h.hasta - h.desde + 1)})`
    : `Repuestas: ${etqResumirLista(h.controles)}`;
  const esUltima = h.tipo === 'nueva' && !h.anulada && h.hasta === f.ultimo;
  const origen = etq.origen && !h.sin_empacar ? etqOrigenTxt(h, f) : '';   // v3.76
  // v3.78: tanda impresa que no se usó (solo si la base ya trae la columna)
  const sinEmp = h.tipo !== 'nueva' || h.anulada || h.sin_empacar === undefined ? ''
    : h.sin_empacar ? `<small class="etq-or-chip est"><strong>Impresa sin empacar</strong> · no cuenta como empacada <button type="button" onclick="etqSinEmpacar('${h.id}', false)">Ya se empacaron</button></small>`
    : `<small class="etq-or-chip"><button type="button" onclick="etqSinEmpacar('${h.id}', true)">No se usaron (sin empacar)</button></small>`;
  return `
    <div class="etq-hist${h.anulada ? ' anulada' : ''}">
      <div><strong>${que}</strong>${h.anulada ? ' · anulada' : ''}${!h.anulada && Number(h.sin_entrada) > 0 ? ` <span class="etq-sin-ent" title="Se imprimió sin que bodega tuviera esas piezas: revisar la entrada a bodega">⚠ ${etqNum(h.sin_entrada)} sin entrada a bodega</span>` : ''}<small>${etqEsc(fecha)} · ${etqEsc(String(h.usuario || '').split('@')[0])}${h.nota && !h.paso_tope ? ' · ' + etqEsc(h.nota) : ''}</small>${h.paso_tope && !h.anulada ? `<small class="etq-sin-ent" style="white-space:normal">⚠ ${etqEsc(h.nota || 'Pasó el tope')}</small>` : ''}${origen ? `<small class="etq-or-chip${h.origen_estimado || h.de_viejas == null ? ' est' : ''}">${etqEsc(origen)} <button type="button" onclick="etqOrigenCambiar('${h.id}')">Cambiar</button></small>` : ''}${sinEmp}</div>
      ${esUltima && !etq.recien ? `<span class="etq-hist-bot"><button type="button" class="btn btn-ghost btn-sm" onclick="etqCorregirDesdeHistorial('${h.id}')">No salió bien</button> <button type="button" class="btn btn-ghost btn-sm" onclick="etqMeEquivoque('${h.id}')">Me equivoqué de prenda o color</button></span>` : ''}
    </div>`;
}

// 51,52,53,60 → «051 a 053, 060»
function etqResumirLista(nums) {
  const a = [...(nums || [])].sort((x, y) => x - y), partes = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    partes.push(j > i ? `${etqCtl(a[i])} a ${etqCtl(a[j])}` : etqCtl(a[i]));
    i = j;
  }
  return partes.join(', ');
}

// Después de mandar una tanda: ¿salió bien? Si no, se toca la última buena.
function etqRecienHtml() {
  const r = etq.recien, cuantas = r.hasta - r.desde + 1, varias = cuantas > 1;
  const cuales = varias ? `${etqCtl(r.desde)} a ${etqCtl(r.hasta)}` : etqCtl(r.desde);
  if (etq.cola && etq.cola.impresion === r.id && !etq.cola.fin) {
    const c = etq.cola;
    const txt = c.estado === 'imprimiendo' ? 'Imprimiendo en el taller…' : 'Mandado al taller · esperando la impresora…';
    return `
    <div class="etq-recien" role="status">
      <span><strong>${txt}</strong> ${etqEsc(r.titulo)} · ${cuales}${c.listos ? ` · ${c.listos} de ${c.total} envíos listos` : ''}</span>
      ${c.estado === 'pendiente' ? `<button type="button" class="etq-no" onclick="etqCancelarCola()">Cancelar</button>` : ''}
    </div>`;
  }
  if (!r.problema) {
    return `
    <div class="etq-recien" role="status">
      <span><strong>${etq.cola && etq.cola.impresion === r.id ? '✔ Salió por la impresora del taller. ' : ''}¿${varias ? 'Salieron bien' : 'Salió bien'}?</strong> ${etqEsc(r.titulo)} · ${cuales}</span>
      <button type="button" class="etq-si" onclick="etqRecienListo()">✔ Sí</button>
      <button type="button" class="etq-no" onclick="etqRecienProblema()">No</button>
    </div>`;
  }
  let botones = '';
  for (let c = r.desde; c < r.hasta; c++) {
    botones += `<button type="button" class="etq-num${r.ultimaBuena === c ? ' sel' : ''}" aria-pressed="${r.ultimaBuena === c}" onclick="etqRecienTocar(${c})">${etqCtl(c)}</button>`;
  }
  return `
    <div class="etq-recien problema" role="status">
      <span><strong>¿Qué pasó?</strong> ${etqEsc(r.titulo)} · ${cuales}</span>
      <div class="etq-pie">
        <button type="button" class="btn btn-ghost etq-necesita-impresora" onclick="etqMandarDeNuevo()">Mandar otra vez</button>
        <button type="button" class="btn btn-ghost" onclick="etqCorregir('${r.id}', null)">No salió ninguna</button>
        <button type="button" class="btn btn-ghost" onclick="etqRecienVolver()">Volver</button>
      </div>
      ${varias ? `
      <div class="etq-guia">¿Salieron solo algunas? Toque la ÚLTIMA que salió bien</div>
      <div class="etq-nums">${botones}</div>
      ${r.ultimaBuena ? `<button type="button" class="etq-btn-imprimir" onclick="etqCorregir('${r.id}', ${r.ultimaBuena})">
        <strong>Anotar: salió hasta la ${etqCtl(r.ultimaBuena)}</strong><small>sigue la ${etqCtl(r.ultimaBuena + 1)}</small></button>` : ''}` : ''}
    </div>`;
}

// ── Acciones ─────────────────────────────────────────────────────────────
function etqElegirEmpresa(id) {
  etq.emp = id; etq.verEsp = false; etq.sel = null; etq.hist = []; etq.reponer = null; etq.n = null; etq.busca = ''; etq.tipo = null; etq.abierta = null;
  try { localStorage.setItem('etq-empresa', id); } catch (_) { /* nada */ }
  etqRender();
}

// v3.104: el resultado puede ser de otra lista: primero se pasa a esa lista y después se abre la talla.
function etqListaDe(id) { const p = etq.provs.find(x => x.id === id); return p ? (ETQ_EMPRESA[p.codigo] || p.codigo) : ''; }
function etqAbrirDe(prov, clave) {
  if (prov && prov !== etq.emp) { etq.emp = prov; try { localStorage.setItem('etq-empresa', prov); } catch (_) { /* nada */ } }
  return etqAbrir(clave);
}
async function etqAbrir(clave) {
  etq.sel = clave; etq.hist = []; etq.reponer = null; etq.n = null; etq.verHist = false;
  etqRender();
  window.scrollTo(0, 0);
  try { await etqCargarHistorial(); etqRender(); }
  catch (e) { showToast('No se pudo cargar lo impreso: ' + e.message, 'error'); }
}
function etqVerHist() { etq.verHist = !etq.verHist; etqRender(); }
function etqCerrar() {
  etq.sel = null; etq.hist = []; etq.reponer = null; etq.n = null;
  etqRender();
  window.scrollTo(0, 0);
}

// Cantidad a imprimir: botones − / +, cantidades rápidas o escrita.
function etqTope() { const f = etqFila(); return f ? Math.min(Math.max(f.bolsas - f.ultimo, 0), 500) : 0; }
function etqFijarN(n) {
  const tope = etqTope();
  etq.n = Math.max(1, Math.min(tope, Math.round(Number(n) || 1)));
  const inp = document.getElementById('etq-n');
  if (inp) inp.value = etq.n;
  etqPintarN();
}
function etqCambiarN(d) { etqFijarN((etq.n || 0) + d); }
function etqEscribirN(txt) {
  const n = parseInt(txt, 10);
  etq.n = (Number.isInteger(n) && n >= 1 && n <= etqTope()) ? n : null;
  etqPintarN();
}
// Pone en el botón grande qué va a salir, sin redibujar la pantalla.
function etqPintarN() {
  const f = etqFila(), btn = document.getElementById('etq-btn-imprimir');
  if (!f || !btn) return;
  const tit = document.getElementById('etq-btn-tit'), sub = document.getElementById('etq-btn-sub');
  if (!tit || !sub) return;
  const n = etq.n;
  btn.disabled = !n || etq.ocupado || (etqTieneImpresora() ? etqImpresoraMala() : !etqRemotoListo());
  const lejos = !etqTieneImpresora() ? ' · sale en el taller' : '';
  if (etq.ocupado) { tit.textContent = 'Mandando a la impresora…'; sub.textContent = ''; }
  else if (!n) { tit.textContent = `Escriba de 1 a ${etqTope()}`; sub.textContent = ''; }
  else {
    tit.textContent = `Imprimir ${etqNum(n)}`;
    sub.textContent = (n === 1 ? `· la ${etqCtl(f.ultimo + 1)}` : `· de la ${etqCtl(f.ultimo + 1)} a la ${etqCtl(f.ultimo + n)}`) + lejos;
  }
  document.querySelectorAll('.etq-chip').forEach(c => c.classList.toggle('sel', Number(c.dataset.n) === n));
}

// ── Rollo puesto (v3.100) ──
// La Brother no dice qué rollo tiene. La base recuerda el último tamaño impreso
// o confirmado; si ahora toca otro (o no se sabe), se pregunta antes de mandar.
const ETQ_ROLLOS = { chico: 'chico (51 × 26 mm, etiquetas de bolsa)', grande: 'grande (102 × 50 mm, tallas especiales)' };
async function etqRolloAnotar(rollo) {
  try { await supaFetch('rpc/etiqueta_rollo_anotar', 'POST', { p_rollo: rollo }); } catch (_) { /* solo es un recordatorio */ }
}
async function etqRolloOk(rollo) {
  let ultimo = null;
  try { ultimo = ((await supaFetch('etiqueta_impresora_estado', 'GET', null, '?id=eq.brother&select=rollo'))[0] || {}).rollo || null; } catch (_) { /* sin dato: se pregunta */ }
  if (ultimo === rollo) return true;
  const ok = await dialogoApp({ tipo: 'confirmar', titulo: '⚠ Revise el rollo de la impresora', clase: 'dlg-app-aviso', foco: 'no',
    mensaje: `${ultimo ? `Lo último fue con el rollo ${ultimo}.` : 'No se sabe qué rollo está puesto.'}\n\nPara esto va el rollo ${ETQ_ROLLOS[rollo]}. ¿Ya está puesto?`,
    si: `Sí, está el ${rollo}`, no: 'Todavía no' });
  if (!ok) { showToast('No se mandó nada. Ponga el rollo y vuelva a tocar imprimir.', 'warn', 8000); return false; }
  await etqRolloAnotar(rollo);
  return true;
}

async function etqImprimirSiguientes() {
  const f = etqFila();
  if (!f || etq.ocupado) return;
  const n = etq.n;
  if (!etqPuedeMandar()) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'warn', 8000); return; }
  if (!n) { showToast('Ponga cuántas etiquetas', 'warn'); return; }
  if (etq.recien) { showToast('Primero diga si la tanda anterior salió bien', 'warn'); return; }
  // Si bodega no tiene para lo que se va a imprimir: aviso, no bloqueo.
  if (etq.avisando) return;
  // v3.94: no es lo que toca (otra lista va antes, o pasa del tope): avisa y deja seguir.
  const av = etqAvisoOrden(f, n);
  if (av) {
    etq.avisando = true;
    let igual = false;
    try { igual = await dialogoApp({ tipo: 'confirmar', titulo: `⚠ ${av.titulo}`, clase: 'dlg-app-aviso', foco: 'no',
      mensaje: `${av.texto} Si sigue, queda anotado con su nombre.`, si: 'Empacar igual', no: av.fila ? av.boton : 'No imprimir' }); } finally { etq.avisando = false; }
    if (!igual) { if (av.fila) etqIrALista(av.fila.proveedor_id, etqClave(av.fila)); return; }
  }
  // v3.81 (17-dic): confirmar prenda y color antes de imprimir (se imprimió azul en vez de beige).
  const nPrendas = etqPrendasTanda(f, f.ultimo + 1, f.ultimo + n);
  etq.avisando = true;
  let okPrenda = false;
  try { okPrenda = await dialogoApp({ tipo: 'confirmar', titulo: `${f.prenda} ${f.color} · ${f.talla}`,
    mensaje: `Van ${etqNum(n)} etiqueta${n === 1 ? '' : 's'} (${etqNum(nPrendas)} prendas), de la ${etqCtl(f.ultimo + 1)} a la ${etqCtl(f.ultimo + n)}. ¿Es esa prenda y ese color?`,
    si: 'Sí, imprimir', no: 'No, me equivoqué', clase: 'etq-confirmar-prenda' }); } finally { etq.avisando = false; }
  if (!okPrenda) return;
  etq.avisando = true;
  let okRollo = false;
  try { okRollo = await etqRolloOk('chico'); } finally { etq.avisando = false; }
  if (!okRollo) return;
  etq.avisando = true;
  let seguir = true;   // true = alcanza · false = canceló · objeto = lo que contó
  let deViejas = null; // v3.76: cuántas prendas de la tanda son del año anterior
  try {
    const nuevas = etqPrendasTanda(f, f.ultimo + 1, f.ultimo + n);
    if (etq.origen && nuevas > 0) {
      // v3.115 (Javier, 21-dic): si del año anterior no queda nada, solo pueden
      // venir de plancha: no se pregunta. Si hay de las dos, sí se pregunta.
      const so = etq.origen.get(etqClave(f)) || null;
      if (so && (Number(so.saldo_viejas) || 0) <= 0) {
        deViejas = 0;
        showToast('Del año anterior no quedan: van de plancha', 'info', 3500);
      } else {
        const o = await etqDialogoOrigen({ f, n, nuevas, s: so });
        if (!o) return;
        deViejas = o.de_viejas;
      }
    }
    const sal = deViejas > 0 && etq.origen ? etq.origen.get(etqClave(f)) : null;
    const sv = sal ? Math.max(Number(sal.saldo_viejas) || 0, 0) : null;
    if (sv != null && deViejas > sv) {
      // Pasan del saldo del año anterior: conteo obligatorio, sin él no avanza.
      seguir = await etqConteoViejas(f, n, deViejas, sv, sal.cod_prenda);
    } else {
      const pre = deViejas == null ? null : deViejas === 0 ? 'produccion' : deViejas === nuevas ? 'vieja' : null;
      seguir = await etqAvisoBodega(f, n, pre);
    }
  } finally { etq.avisando = false; }
  if (!seguir) return;
  const conteo = typeof seguir === 'object' ? seguir : null;
  etq.ocupado = true; etqPintarN();
  try {
    if (!(await etqRevisarAhora())) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'error', 8000); return; }
    const r = await supaFetch('rpc/etiqueta_bolsa_imprimir', 'POST', {
      p_temporada: etq.temporadaId, p_proveedor: f.proveedor_id,
      p_prenda: f.prenda, p_color: f.color, p_talla: f.talla, p_n: n,
      ...(conteo ? { p_contadas: conteo.contadas, p_origen: conteo.origen, p_de_donde: conteo.de_donde || null } : {}),
      ...(av ? { p_pasar_tope: true } : {}),
      ...(deViejas != null ? { p_de_viejas: deViejas } : {}),
    });
    if (Number(r.entran) > 0) showToast(`Anotadas ${etqNum(r.entran)} en bodega con su nombre (apartado viejo ${etqNum(r.del_apartado)} · encontradas ${etqNum(r.encontradas)}).${r.revisar ? ' Javier lo revisa.' : ''}`, r.revisar ? 'warn' : 'success', 9000);
    if (Number(r.entran_plancha) > 0) showToast(`Entraron ${etqNum(r.entran_plancha)} de plancha a bodega con su nombre.${Number(r.sin_entrada) > 0 ? ` Faltan ${etqNum(r.sin_entrada)}: Javier lo revisa.` : ''}`, Number(r.sin_entrada) > 0 ? 'warn' : 'success', 9000);
    else if (!(Number(r.entran) > 0) && Number(r.sin_entrada) > 0) showToast(`Tanda marcada: ${etqNum(r.sin_entrada)} sin entrada a bodega. Falta anotarla con el cuaderno de plancha o el bulto.`, 'warn', 8000);
    const nums = [];
    for (let c = r.desde; c <= r.hasta; c++) nums.push(c);
    // La cuenta que devolvió la base manda (otro aparato pudo cambiarla).
    const fila = { ...f, bolsas: r.bolsas, piezas: r.piezas };
    etq.recien = { id: r.id, desde: r.desde, hasta: r.hasta, titulo: `${f.prenda} ${f.color} ${f.talla}`, fila, nums };
    etq.n = null;
    try { await etqMandarAImpresora(fila, nums, r.id); }
    catch (e) {
      if (!e.directo) throw e;
      if (e.yaCorregido) { etq.recien = null; showToast(e.message, 'error', 10000); await etqCargar(); return; }
      // No salieron todas: se anota hasta donde se mandó (o se anula si no se mandó ninguna).
      const hasta = e.enviadas > 0 ? r.desde + e.enviadas - 1 : null;
      try {
        await supaFetch('rpc/etiqueta_bolsa_corregir', 'POST', { p_id: r.id, p_salio_hasta: hasta, p_motivo: 'Falló el envío a la impresora' });
        etq.recien = hasta ? { ...etq.recien, hasta, nums: nums.slice(0, e.enviadas) } : null;
        showToast(`${e.message}. ${hasta ? `Se mandó solo hasta la ${etqCtl(hasta)}.` : 'No se mandó ninguna y no se anotó nada.'}`, 'error', 10000);
      } catch (e2) {
        // Sin señal para anotar la corrección: la tanda queda en pantalla para corregirla con «No salió bien».
        etq.recien.problema = true;
        showToast(`${e.message}. La tanda ${etqCtl(r.desde)}–${etqCtl(r.hasta)} quedó anotada completa y ${hasta ? `solo se mandó hasta la ${etqCtl(hasta)}` : 'no se mandó ninguna'}: marque abajo hasta cuál salió.`, 'error', 15000);
      }
    }
    // Ya se anotó y se mandó: si la cuenta no se puede refrescar (mala señal) no es que no se imprimió.
    try { await etqCargar(); } catch (_) { showToast('Se mandó a imprimir. No hay señal para actualizar la cuenta: se pone al día sola.', 'warn', 8000); }
  } catch (e) {
    showToast('No se imprimió: ' + e.message, 'error', 8000);
    // Por si la base sí alcanzó a anotarla (respuesta que no llegó): se vuelve a leer la cuenta para verlo antes de repetir.
    try { await etqCargar(); } catch (_) { /* sin señal */ }
  } finally {
    etq.ocupado = false; etqRender();
    window.scrollTo(0, 0);
  }
}

// ── Aviso de bodega (v3.70) ──────────────────────────────────────────────
// Etiqueta impresa = bolsa empacada = salida de bodega. Si en bodega no hay
// piezas sin etiqueta para lo que se va a imprimir, se AVISA y se deja
// imprimir (Javier, 3-dic: «que lean la advertencia y que quede marcado,
// porque puede haber errores de conteo»). La base marca la tanda (sin_entrada).
const ETQ_PLURAL = { CAMISA: 'camisas', BLUSA: 'blusas', 'PANTALÓN': 'pantalones', FALDA: 'faldas', SHORT: 'shorts' };
const ETQ_COLOR_PL = { BLANCA: 'blancas', AZUL: 'azules', CELESTE: 'celestes', BEIGE: 'beige' };
function etqPrendasTxt(f, n) {
  const p = String(f.prenda || '').toUpperCase(), c = String(f.color || '').toUpperCase();
  const uno = n === 1;
  const base = uno ? etqTipo(f).toLowerCase() : (ETQ_PLURAL[etqTipo(f)] || etqTipo(f).toLowerCase());
  const extra = /ELÁSTICO/.test(p) ? ' c/ elástico' : '';
  const color = uno ? c.toLowerCase() : (ETQ_COLOR_PL[c] || c.toLowerCase());
  return `${etqNum(n)} ${base}${extra} ${color} ${f.talla}`;
}
async function etqAvisoBodega(f, n, pre) {
  const nuevas = Math.min((f.ultimo + n) * 2, f.piezas) - Math.min(f.ultimo * 2, f.piezas);
  if (nuevas <= 0) return true;
  let b = null;
  try {
    const filas = await supaFetch('vw_etiqueta_bolsa_bodega', 'GET', null,
      `?prenda=eq.${encodeURIComponent(f.prenda)}&color=eq.${encodeURIComponent(f.color)}&talla=eq.${encodeURIComponent(f.talla)}&select=cod_prenda,en_bodega,empacado,bodega_libre,en_proceso&limit=1`);
    b = filas && filas[0];
  } catch (_) { return true; }   // sin el dato no se frena a nadie
  if (!b) return true;
  const libre = Number(b.bodega_libre) || 0;
  if (nuevas <= libre) return true;
  // v3.73: se anota cuántas hay y de dónde vienen (número obligatorio).
  let apartado = 0;
  try {
    const cod = b.cod_prenda;
    const [ap, usados] = await Promise.all([
      supaFetch('bodega_apartado_viejo', 'GET', null, `?cod_prenda=eq.${encodeURIComponent(cod)}&talla_2026=eq.${encodeURIComponent(f.talla)}&select=cantidad`),
      supaFetch('etiqueta_bolsa_conteo', 'GET', null, `?cod_prenda=eq.${encodeURIComponent(cod)}&talla_2026=eq.${encodeURIComponent(f.talla)}&deshecho=eq.false&select=del_apartado`),
    ]);
    apartado = Math.max((ap[0] ? Number(ap[0].cantidad) : 0) - usados.reduce((t, c) => t + (Number(c.del_apartado) || 0), 0), 0);
  } catch (_) { apartado = 0; }
  return etqDialogoConteo({ f, n, nuevas, libre, apartado, enProceso: Number(b.en_proceso) || 0, pre });
}

// v3.76 · Lo marcado «del año anterior» pasa del saldo: se cuentan las del año
// anterior. Sin el número, o si contó menos de las que va a embolsar, no imprime.
async function etqConteoViejas(f, n, v, sv, cod) {
  let apartado = 0;
  try {
    const [ap, usados] = await Promise.all([
      supaFetch('bodega_apartado_viejo', 'GET', null, `?cod_prenda=eq.${encodeURIComponent(cod)}&talla_2026=eq.${encodeURIComponent(f.talla)}&select=cantidad`),
      supaFetch('etiqueta_bolsa_conteo', 'GET', null, `?cod_prenda=eq.${encodeURIComponent(cod)}&talla_2026=eq.${encodeURIComponent(f.talla)}&deshecho=eq.false&select=del_apartado`),
    ]);
    apartado = Math.max((ap[0] ? Number(ap[0].cantidad) : 0) - usados.reduce((t, c) => t + (Number(c.del_apartado) || 0), 0), 0);
  } catch (_) { apartado = 0; }
  return etqDialogoConteo({ f, n, nuevas: v, libre: sv, apartado, enProceso: 0, viejas: true });
}

// Cuadro del conteo. Devuelve { contadas, origen, de_donde } o false si cierra.
function etqDialogoConteo({ f, n, nuevas, libre, apartado, enProceso, pre, viejas }) {
  return new Promise(resolve => {
    const plural = etqPrendasTxt(f, 2).replace(/^\S+\s/, '');   // «faldas azules T14»
    const ov = document.createElement('div');
    ov.className = 'dlg-app-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `
      <div class="dlg-app dlg-app-aviso etq-ct">
        <button type="button" class="etq-ct-x" aria-label="Cancelar">✕</button>
        <div class="dlg-app-tit">${viejas ? '⚠ Hay que contar las del año anterior' : '⚠ No hay registro en bodega'}</div>
        <div class="dlg-app-msg">Vas a ${viejas ? 'embolsar' : `imprimir <strong>${etqNum(n)} ${n === 1 ? 'bolsa' : 'bolsas'} =`} <strong>${etqEsc(etqPrendasTxt(f, nuevas))}</strong>${viejas ? ' del año anterior' : ''}.</div>
        <div class="etq-ct-dato">${viejas
          ? `Del año anterior la app solo tiene <strong>${etqNum(libre)}</strong>. Sin contarlas no imprime.`
          : `La app solo tiene <strong>${etqNum(libre)}</strong> en bodega. De las demás no hay registro: no se anotaron cuando entraron de producción, o son de las viejas.`}</div>
        <label class="etq-ct-lbl" for="etq-ct-n">¿Cuántas ${etqEsc(plural)} ${viejas ? 'del año anterior ' : ''}hay en bodega?</label>
        <div class="etq-ct-num"><input id="etq-ct-n" type="number" inputmode="numeric" min="0" max="5000" class="dlg-app-input" autocomplete="off"><span>${viejas ? 'Cuente solo las del año anterior' : 'Cuéntelas todas'}, también las que va a embolsar.<br>Las que ya tienen etiqueta no.</span></div>
        ${viejas ? '' : `<div class="etq-ct-lbl">Las que no estaban anotadas, ¿vienen de plancha o estaban guardadas en bodega del año anterior?</div>
        <div class="etq-ct-origen" role="group">
          <button type="button" data-o="produccion" aria-pressed="false">Vienen de plancha</button>
          <button type="button" data-o="vieja" aria-pressed="false">Guardadas en bodega del año anterior</button>
        </div>`}
        ${apartado > 0 ? `<div class="etq-ct-donde" hidden><small>Del inventario viejo hay ${etqNum(apartado)} apartadas de esta talla.</small></div>` : ''}
        <div class="etq-ct-res" hidden></div>
        <div class="dlg-app-botones"><button type="button" class="btn btn-primary dlg-app-btn etq-ct-ok" disabled>Anotar e imprimir</button></div>
        <div class="etq-ct-pie">Sin el número no imprime.</div>
      </div>`;
    const $ = q => ov.querySelector(q);
    const inN = $('#etq-ct-n'), res = $('.etq-ct-res'), ok = $('.etq-ct-ok');
    let origen = viejas ? 'vieja' : null;
    const leer = () => {
      const c = inN.value.trim() === '' ? null : parseInt(inN.value, 10);
      return (Number.isInteger(c) && c >= 0 && c <= 5000) ? c : null;
    };
    const pintar = () => {
      const c = leer(), dn = $('.etq-ct-donde');
      if (dn) dn.hidden = origen !== 'vieja';
      ok.disabled = c == null || !origen;
      if (c == null || !origen) { res.hidden = true; return; }
      if (viejas && c < nuevas) {   // no avanza: contó menos de las que va a embolsar
        ok.disabled = true;
        res.innerHTML = `<span class="mal">Contó ${etqNum(c)} y va a embolsar ${etqNum(nuevas)} del año anterior. Así no imprime: revise el conteo o cierre y cambie de dónde vienen.</span>`;
        res.hidden = false; return;
      }
      const lineas = [];
      if (origen === 'vieja') {
        const entran = Math.max(c - libre, 0), ap = Math.min(entran, apartado), enc = entran - ap;
        lineas.push(entran > 0
          ? `Entran <strong>${etqNum(entran)}</strong> a bodega con su nombre${ap ? ` (${etqNum(ap)} del inventario viejo apartado${enc ? ` · ${etqNum(enc)} encontradas` : ''})` : ''}.`
          : 'No entra nada: la app ya tenía esas.');
        if (entran > 0 && (enProceso > 0 || enc > 0)) lineas.push(`Queda el aviso para Javier${enProceso > 0 ? `: de esta talla hay ${etqNum(enProceso)} en producción` : ''}.`);
      } else {
        // v3.80: la entrada de plancha la hace la base al imprimir, por lo que falta.
        const falta = Math.max(nuevas - libre, 0), entra = Math.min(falta, Math.max(enProceso, 0));
        if (entra > 0) lineas.push(`Entran <strong>${etqNum(entra)}</strong> de plancha a bodega con su nombre y bajan de producción (quedan ${etqNum(enProceso - entra)}).`);
        if (falta > entra) lineas.push(`<span class="mal">En producción la app solo tiene ${etqNum(Math.max(enProceso, 0))}: ${etqNum(falta - entra)} quedan sin entrada y sale el aviso para Javier.</span>`);
      }
      const hay = origen === 'vieja' ? Math.max(c, libre) : c;
      if (origen === 'vieja' || c < nuevas) lineas.push(hay >= nuevas
        ? `Alcanzan para estas ${etqNum(nuevas)} y quedan ${etqNum(hay - nuevas)} en bodega.`
        : `Ojo: contó ${etqNum(c)} y va a embolsar ${etqNum(nuevas)}. ${origen === 'vieja' ? 'Se imprime igual y queda marcado.' : 'Revise: se cuentan prendas, no bolsas.'}`);
      res.innerHTML = lineas.join('<br>'); res.hidden = false;
    };
    const cerrar = v => { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); };
    const aceptar = () => { if (!ok.disabled) cerrar({ contadas: leer(), origen, de_donde: origen === 'vieja' ? 'Guardadas en bodega del año anterior' : null }); };
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); aceptar(); }
    }
    ov.querySelectorAll('.etq-ct-origen button').forEach(bt => bt.onclick = () => {
      origen = bt.dataset.o;
      ov.querySelectorAll('.etq-ct-origen button').forEach(x => { x.classList.toggle('sel', x === bt); x.setAttribute('aria-pressed', x === bt); });
      pintar();
    });
    inN.oninput = pintar;
    ok.onclick = aceptar; $('.etq-ct-x').onclick = () => cerrar(false);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    // v3.76: si la tanda ya se marcó toda de plancha o toda del año anterior, viene elegido.
    if (pre) { const bt = ov.querySelector(`.etq-ct-origen button[data-o="${pre}"]`); if (bt) bt.click(); }
    inN.focus();
  });
}

// ── Origen de la tanda (v3.76) ───────────────────────────────────────────
// Sugerencia de Nelson (12-dic): en CADA impresión se pregunta si las prendas
// vienen de plancha o estaban guardadas del año anterior, para saber qué
// bolsas llevan viejas. Dos saldos por talla (los comparten las tres listas):
// del año anterior (conteo de bodega) y de plancha (cuaderno cargado).
// v3.80: al imprimir «de plancha», lo que la bodega no tiene entra solo y baja
// de producción. Es un adelanto: al cargar el cuaderno o el bulto se reemplaza.
function etqPrendasTanda(f, desde, hasta) { return Math.min(hasta * 2, f.piezas) - Math.min((desde - 1) * 2, f.piezas); }
function etqOrigenTxt(h, f) {
  if (h.tipo !== 'nueva' || h.anulada) return '';
  if (h.de_viejas == null) return 'sin origen';
  const pr = etqPrendasTanda(f, h.desde, h.hasta), v = Math.min(Number(h.de_viejas) || 0, pr);
  const t = v === pr ? 'del año anterior' : v === 0 ? 'de plancha' : `${etqNum(v)} del año anterior · ${etqNum(pr - v)} de plancha`;
  return t + (h.origen_estimado ? ' (estimado)' : '');
}
function etqOrigenHtml(f) {
  const s = etq.origen && etq.origen.get(etqClave(f));
  if (!s) return '';
  const sv = Number(s.saldo_viejas) || 0, sp = Number(s.saldo_plancha) || 0, so = Number(s.sin_origen) || 0;
  const a = sv >= 0 ? `Del año anterior quedan <strong>${etqNum(sv)}</strong>` : `<span class="mal">Del año anterior: ${etqNum(-sv)} embolsadas de más · revisar</span>`;
  const b = sp >= 0 ? `De plancha quedan <strong>${etqNum(sp)}</strong> (cuaderno: ${etqNum(s.plancha_cargada)})`
    : `<span class="ojo">De plancha: ${etqNum(-sp)} embolsadas que el cuaderno aún no trae</span>`;
  return `<div class="etq-or-saldo">${a} · ${b}${so > 0 ? ` · ${etqNum(so)} sin origen` : ''}<small>En bodega, entre las tres listas.</small></div>`;
}
// Cuadro del origen. Devuelve { de_viejas } o false si cierra.
// Con `cambiar` es para una tanda ya impresa (sin saldos, botón «Guardar»).
function etqDialogoOrigen({ f, n, nuevas, s, cambiar, actual }) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'dlg-app-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `
      <div class="dlg-app etq-ct etq-or">
        <button type="button" class="etq-ct-x" aria-label="Cancelar">✕</button>
        <div class="dlg-app-tit">¿De dónde vienen?</div>
        <div class="dlg-app-msg">${cambiar ? 'Tanda de' : 'Vas a imprimir'} <strong>${etqNum(n)} ${n === 1 ? 'bolsa' : 'bolsas'} = ${etqEsc(etqPrendasTxt(f, nuevas))}</strong>.</div>
        <div class="etq-ct-origen" role="group">
          <button type="button" data-o="plancha" aria-pressed="false">Vienen de plancha</button>
          <button type="button" data-o="vieja" aria-pressed="false">Guardadas en bodega del año anterior</button>
          ${nuevas > 1 ? '<button type="button" data-o="mixta" aria-pressed="false">De las dos</button>' : ''}
        </div>
        <div class="etq-or-mix" hidden>
          <label class="etq-ct-lbl" for="etq-or-n">¿Cuántas son del año anterior?</label>
          <div class="etq-ct-num"><input id="etq-or-n" type="number" inputmode="numeric" min="1" max="${nuevas - 1}" class="dlg-app-input" autocomplete="off"><span>Las demás vienen de plancha.<br>Mejor: cada una en su tanda.</span></div>
        </div>
        <div class="etq-ct-res" hidden></div>
        <div class="dlg-app-botones"><button type="button" class="btn btn-primary dlg-app-btn etq-ct-ok" disabled>${cambiar ? 'Guardar' : 'Seguir'}</button></div>
        <div class="etq-ct-pie">${cambiar ? 'Las etiquetas impresas no se tocan.' : 'Sin esto no imprime.'}</div>
      </div>`;
    const $ = q => ov.querySelector(q);
    const inN = $('#etq-or-n'), res = $('.etq-ct-res'), ok = $('.etq-ct-ok'), mix = $('.etq-or-mix');
    let origen = null;
    const viejas = () => {
      if (origen === 'plancha') return 0;
      if (origen === 'vieja') return nuevas;
      if (origen !== 'mixta') return null;
      const c = inN.value.trim() === '' ? null : parseInt(inN.value, 10);
      return (Number.isInteger(c) && c >= 1 && c <= nuevas - 1) ? c : null;
    };
    const pintar = () => {
      mix.hidden = origen !== 'mixta';
      const v = viejas();
      ok.disabled = v == null;
      if (v == null || cambiar || !s) { res.hidden = true; return; }
      const p = nuevas - v, sv = Number(s.saldo_viejas) || 0, sp = Number(s.saldo_plancha) || 0, lineas = [];
      if (v > 0) lineas.push(v <= sv
        ? `Del año anterior la app tiene ${etqNum(sv)}: quedan <strong>${etqNum(sv - v)}</strong>.`
        : `<span class="mal">Ojo: del año anterior la app solo tiene ${etqNum(Math.max(sv, 0))} y va a embolsar ${etqNum(v)}. Se imprime igual y queda el aviso para Javier.</span>`);
      if (p > 0) lineas.push(p <= sp
        ? `De plancha hay ${etqNum(sp)} anotadas del cuaderno: quedan <strong>${etqNum(sp - p)}</strong>.`
        : `De plancha hay ${etqNum(Math.max(sp, 0))} anotadas. Lo que falte en bodega entra solo al imprimir; cuando se cargue el cuaderno no entra dos veces.`);
      res.innerHTML = lineas.join('<br>'); res.hidden = false;
    };
    const cerrar = v => { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); };
    const aceptar = () => { if (!ok.disabled) cerrar({ de_viejas: viejas() }); };
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); aceptar(); }
    }
    ov.querySelectorAll('.etq-ct-origen button').forEach(bt => bt.onclick = () => {
      origen = bt.dataset.o;
      ov.querySelectorAll('.etq-ct-origen button').forEach(x => { x.classList.toggle('sel', x === bt); x.setAttribute('aria-pressed', x === bt); });
      pintar();
      if (origen === 'mixta') inN.focus();
    });
    inN.oninput = pintar;
    ok.onclick = aceptar; $('.etq-ct-x').onclick = () => cerrar(false);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    if (actual != null) {
      const o = actual <= 0 ? 'plancha' : actual >= nuevas ? 'vieja' : 'mixta';
      const bt = ov.querySelector(`.etq-ct-origen button[data-o="${o}"]`);
      if (o === 'mixta') inN.value = actual;
      if (bt) bt.click();
    }
  });
}
// Cambiar el origen de una tanda ya impresa (lo estimado lo corrige quien se acuerde).
// v3.78 · Tanda «impresa sin empacar»: conserva sus números, pero sus prendas
// no cuentan como empacadas. Al empacarlas de verdad se dice el origen.
async function etqSinEmpacar(id, sin) {
  const f = etqFila(), h = (etq.hist || []).find(x => x.id === id);
  if (!f || !h) return;
  const nuevas = etqPrendasTanda(f, h.desde, h.hasta);
  const cuales = `${etqCtl(h.desde)}${h.hasta > h.desde ? ' a ' + etqCtl(h.hasta) : ''}`;
  const cuerpo = { p_id: id, p_sin: !!sin };
  if (sin) {
    if (!(await dialogoApp({ tipo: 'confirmar', titulo: 'Impresas, todavía sin empacar',
      mensaje: `Esto es para etiquetas BUENAS (prenda y color correctos) que se guardan para cuando estén las prendas. Las ${etqCtl(h.desde)}${h.hasta > h.desde ? ' a ' + etqCtl(h.hasta) : ''} dejan de contar como empacadas; los números no se vuelven a imprimir. Si se equivocó de prenda o color, NO use esto: use «Me equivoqué de prenda o color».`,
      si: 'Sí, guardarlas', no: 'Cancelar' }))) return;
  } else {
    const o = await etqDialogoOrigen({ f, n: h.hasta - h.desde + 1, nuevas, cambiar: true, actual: null });
    if (!o) return;
    cuerpo.p_de_viejas = o.de_viejas;
  }
  try { await supaFetch('rpc/etiqueta_bolsa_sin_empacar', 'POST', cuerpo); showToast(sin ? 'Marcada: impresa sin empacar' : 'Listo: ya cuenta como empacada', 'success'); }
  catch (e) { showToast('No se guardó: ' + e.message, 'error', 9000); }
  await etqCargar(); await etqCargarHistorial().catch(() => {}); etqRender();
}
async function etqOrigenCambiar(id) {
  const f = etqFila(), h = (etq.hist || []).find(x => x.id === id);
  if (!f || !h) return;
  const nuevas = etqPrendasTanda(f, h.desde, h.hasta);
  const o = await etqDialogoOrigen({ f, n: h.hasta - h.desde + 1, nuevas, cambiar: true, actual: h.de_viejas == null ? null : Math.min(Number(h.de_viejas), nuevas) });
  if (!o) return;
  try { await supaFetch('rpc/etiqueta_bolsa_origen_corregir', 'POST', { p_id: id, p_de_viejas: o.de_viejas }); showToast('Origen guardado', 'success'); }
  catch (e) { showToast('No se guardó: ' + e.message, 'error', 8000); }
  await etqCargar(); etqRender();
}

// Conteos por revisar de la talla abierta: quién, cuántas y qué marcó.
function etqConteosHtml(general) {
  const lista = ((general ? etq.revisar : etq.conteos) || []).filter(c => c.revisar && !c.deshecho);
  if (!lista.length) return '';
  return `<div class="etq-ct-rev"><strong>⚠ Revisar${general ? ` · ${lista.length} ${lista.length === 1 ? 'conteo' : 'conteos'} de todas las tallas` : ''}</strong>${lista.map(c => {
    const quien = etqEsc(String(c.usuario || '').split('@')[0]);
    const fecha = new Date(c.creado_en).toLocaleString('es-SV', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const que = c.origen === 'vieja'
      ? `contó ${etqNum(c.contadas)} y marcó «guardadas en bodega del año anterior»: entraron ${etqNum(c.entran)} a bodega${c.encontradas ? ` · ${etqNum(c.encontradas)} no estaban ni en el apartado` : ''}${c.en_proceso ? ` · había ${etqNum(c.en_proceso)} en producción` : ''}`
      : `contó ${etqNum(c.contadas)} y marcó «vienen de plancha»: ${c.entran > 0 ? `entraron ${etqNum(c.entran)} a bodega y bajaron de producción` : 'no se sumó nada'}${c.nuevas - c.entran - (c.cuadradas || 0) > 0 ? ` · faltan ${etqNum(c.nuevas - c.entran - (c.cuadradas || 0))} por anotar` : ''}`;
    return `<div class="etq-ct-fila"><span>${general ? `<b>${etqEsc(c.prenda)} ${etqEsc(c.color)} ${etqEsc(c.talla)}</b> · ` : ''}${quien} · ${etqEsc(fecha)} · ${que}</span><span class="etq-ct-acc">
      ${c.entran > 0 ? `<button type="button" class="btn btn-ghost btn-sm" onclick="etqConteoDeshacer('${c.id}', ${Number(c.entran)})">Deshacer</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="etqConteoRevisado('${c.id}')">Ya lo revisé</button></span></div>`;
  }).join('')}</div>`;
}
async function etqConteoDeshacer(id, entran) {
  if (!(await confirmar(`¿Deshacer este conteo? Salen de bodega las ${etqNum(entran)} que había metido. Las etiquetas impresas no se tocan.`))) return;
  try { await supaFetch('rpc/etiqueta_bolsa_conteo_deshacer', 'POST', { p_id: id }); showToast('Conteo deshecho', 'success'); }
  catch (e) { showToast('No se deshizo: ' + e.message, 'error', 8000); }
  await Promise.all([etqCargarHistorial(), etqCargarRevisar()]); etqRender();
}
async function etqConteoRevisado(id) {
  try { await supaFetch('rpc/etiqueta_bolsa_conteo_revisado', 'POST', { p_id: id }); }
  catch (e) { showToast('No se guardó: ' + e.message, 'error', 8000); }
  await Promise.all([etqCargarHistorial(), etqCargarRevisar()]); etqRender();
}

function etqReponerAbrir() { etq.reponer = new Set(); etqRender(); }
function etqReponerCerrar() { etq.reponer = null; etqRender(); }
function etqReponerTocar(c, btn) {
  if (!etq.reponer) return;
  if (etq.reponer.has(c)) etq.reponer.delete(c); else etq.reponer.add(c);
  if (btn) { btn.classList.toggle('sel', etq.reponer.has(c)); btn.setAttribute('aria-pressed', etq.reponer.has(c)); }
  const b = document.getElementById('etq-btn-reponer');
  if (b) { b.textContent = etqReponerTxt(); b.disabled = !etq.reponer.size; }
}
async function etqReponer() {
  const f = etqFila();
  if (!f || etq.ocupado || !etq.reponer || !etq.reponer.size) return;
  if (!etqPuedeMandar()) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'warn', 8000); return; }
  const nums = [...etq.reponer].sort((a, b) => a - b);
  etq.ocupado = true;
  try {
    if (!(await etqRolloOk('chico'))) return;
    if (!(await etqRevisarAhora())) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'error', 8000); return; }
    const r = await supaFetch('rpc/etiqueta_bolsa_reponer', 'POST', {
      p_temporada: etq.temporadaId, p_proveedor: f.proveedor_id,
      p_prenda: f.prenda, p_color: f.color, p_talla: f.talla, p_controles: nums,
    });
    try { await etqMandarAImpresora({ ...f, bolsas: r.bolsas, piezas: r.piezas }, r.controles, r.id); }
    catch (e) {
      // Reposición que no se mandó completa: se anula lo anotado.
      if (e.directo && !e.yaCorregido) {
        try { await supaFetch('rpc/etiqueta_bolsa_corregir', 'POST', { p_id: r.id, p_salio_hasta: null, p_motivo: 'Falló el envío a la impresora' }); }
        catch (_) { e.message += ' (quedó anotada como repuesta: avísele a Javier)'; }
      }
      throw e;
    }
    if (!etq.cola) showToast(`Mandadas otra vez: ${etqResumirLista(r.controles)}`, 'success');
    etq.reponer = null;
    try { await etqCargar(); } catch (_) { /* ya se mandó; la cuenta se pone al día después */ }
  } catch (e) {
    showToast('No se repuso: ' + e.message, 'error', 8000);
  } finally {
    etq.ocupado = false; etqRender();
  }
}

function etqRecienListo() { etq.recien = null; etqRender(); }
function etqRecienProblema() { if (etq.recien) { etq.recien.problema = true; etqRender(); } }
function etqRecienVolver() { if (etq.recien) { etq.recien.problema = false; etq.recien.ultimaBuena = null; etqRender(); } }
function etqRecienTocar(c) { if (etq.recien) { etq.recien.ultimaBuena = etq.recien.ultimaBuena === c ? null : c; etqRender(); } }
// Vuelve a abrir la impresión de la misma tanda (sin anotar nada nuevo).
async function etqMandarDeNuevo() {
  const r = etq.recien;
  if (!r || etq.ocupado) return;
  etq.ocupado = true; etqRender();
  try {
    if (!(await etqRevisarAhora())) { showToast(etqMotivoNoLista() + '. No se mandó nada.', 'error', 8000); return; }
    if (!(await etqRolloOk('chico'))) return;
    await etqMandarAImpresora(r.fila, r.nums, r.id, true); r.problema = false;
  }
  catch (e) { showToast('No se pudo imprimir: ' + e.message, 'error'); }
  finally { etq.ocupado = false; etqRender(); }
}
async function etqCorregir(id, salioHasta, motivo = null) {
  if (etq.ocupado) return;
  etq.ocupado = true;
  try {
    const r = await supaFetch('rpc/etiqueta_bolsa_corregir', 'POST', { p_id: id, p_salio_hasta: salioHasta, p_motivo: motivo });
    etq.recien = null;
    showToast(r.anulada ? 'Anotado: no salió ninguna. Esos números quedan libres' : `Anotado: salió hasta la ${etqCtl(r.hasta)}`, 'success');
    await etqCargar();
  } catch (e) {
    showToast('No se pudo anotar: ' + e.message, 'error', 8000);
  } finally {
    etq.ocupado = false; etqRender();
  }
}
// v3.81: se imprimió la prenda o el color equivocado → anular la tanda entera (deshace también la entrada de plancha).
async function etqMeEquivoque(id) {
  const h = (etq.hist || []).find(x => x.id === id), f = etqFila();
  if (!h || !f) return;
  const cuales = `${etqCtl(h.desde)}${h.hasta > h.desde ? ' a ' + etqCtl(h.hasta) : ''}`;
  if (!(await dialogoApp({ tipo: 'confirmar', titulo: `Anular ${f.prenda} ${f.color} ${f.talla} · ${cuales}`,
    mensaje: `Se anula esa tanda: las ${etqNum(etqPrendasTanda(f, h.desde, h.hasta))} prendas dejan de contar como empacadas, lo que entró de plancha vuelve a «en proceso» y el siguiente número vuelve a ser la ${etqCtl(h.desde)}. Las etiquetas impresas se botan. Después imprima la prenda correcta.`,
    si: 'Sí, anular', no: 'Cancelar' }))) return;
  await etqCorregir(id, null, 'Me equivoqué de prenda o color');
  await etqCargarHistorial().catch(() => {}); etqRender();
}
// Desde lo impreso: la última tanda vuelve a quedar en «¿qué pasó?».
function etqCorregirDesdeHistorial(id) {
  const h = etq.hist.find(x => x.id === id), f = etqFila();
  if (!h || !f) return;
  const nums = [];
  for (let c = h.desde; c <= h.hasta; c++) nums.push(c);
  etq.recien = { id: h.id, desde: h.desde, hasta: h.hasta, titulo: `${f.prenda} ${f.color} ${f.talla}`, fila: f, nums, problema: true };
  etqRender();
  window.scrollTo(0, 0);
}

async function etqGuardarCodigo() {
  const p = etqProv(), inp = document.getElementById('etq-codigo-nuevo');
  const cod = inp ? inp.value.trim() : '';
  if (!p || !/^\d{2}-\d{3}$/.test(cod)) { showToast('El código va así: 03-073', 'warn'); return; }
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/proveedor?id=eq.${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': `Bearer ${await authTokenFresh()}`, 'Prefer': 'return=minimal' },
      body: JSON.stringify({ codigo_mined: cod }),
    });
    if (!res.ok) throw new Error((await res.text()).slice(0, 200));
    showToast('Código guardado', 'success');
    await etqCargar(); etqRender();
  } catch (e) { showToast('No se guardó: ' + e.message, 'error'); }
}

// ── Impresión: una etiqueta por página de 51 × 26 mm, sin márgenes ───────
function etqHojaHtml(fila, nums) {
  const paginas = nums.map(c => `<div class="e"><img src="${etqDibujar(etqDatos(fila, c)).toDataURL('image/png')}" alt=""></div>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas de bolsa</title><style>
    @page { size: ${ETQ_MM_W}mm ${ETQ_MM_H}mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .e { width: ${ETQ_MM_W}mm; height: ${ETQ_MM_H - 0.2}mm; display: flex; align-items: center; justify-content: center; overflow: hidden; break-after: page; page-break-after: always; }
    .e:last-child { break-after: auto; page-break-after: auto; }
    .e img { width: ${ETQ_DIB_MM_W}mm; height: ${ETQ_DIB_MM_H}mm; display: block; image-rendering: pixelated; }
  </style></head><body>${paginas}</body></html>`;
}

// Manda las etiquetas a la Brother. Si el ayudante de la compu del taller
// contesta, van DIRECTO (sin cuadro de imprimir ni elegir papel). Si no
// contesta, no se manda nada.
function etqMandarAImpresora(fila, nums, impresionId, reintento = false) {
  if (etqTieneImpresora()) return etqMandarDirecto(fila, nums);
  if (etqRemotoListo()) return etqMandarCola(fila, nums, impresionId, reintento);
  const err = new Error(etqMotivoNoLista());
  err.directo = true; err.enviadas = 0;
  return Promise.reject(err);
}

// ── Cola: mandar desde el celular ──
// Las etiquetas se dibujan aquí (igual que en la compu del taller) y se dejan
// en etiqueta_trabajo, de a 100. El ayudante de la compu del taller las toma
// cuando la impresora está lista. Si no se pudieron imprimir, la base corrige
// sola la cuenta. Aquí se sigue el avance hasta que terminan.
async function etqMandarCola(fila, nums, impresionId, reintento) {
  const filas = [];
  for (let i = 0; i < nums.length; i += ETQ_TANDA_DIRECTA) {
    const parte = nums.slice(i, i + ETQ_TANDA_DIRECTA);
    filas.push({
      impresion_id: impresionId, primero: parte[0], reintento: !!reintento,
      nombre: `Etiquetas bolsa ${fila.prenda} ${fila.color} ${fila.talla} ${etqCtl(parte[0])}-${etqCtl(parte[parte.length - 1])}`,
      png: parte.map(c => etqDibujar(etqDatos(fila, c)).toDataURL('image/png').split(',')[1]),
    });
  }
  try {
    for (const f of filas) await supaFetch('etiqueta_trabajo', 'POST', f);
    etqTimbrar('trabajo nuevo', true);
  } catch (e) {
    // No quedó en la cola: lo que alcanzó a entrar se cancela y la tanda se anula.
    try { await supaFetch('rpc/etiqueta_trabajo_cancelar', 'POST', { p_impresion: impresionId }); } catch (_) { /* no había nada */ }
    const err = new Error('No se pudo mandar al taller: ' + e.message);
    err.directo = true; err.enviadas = 0; err.yaCorregido = !reintento;
    if (!reintento) { try { await supaFetch('rpc/etiqueta_bolsa_corregir', 'POST', { p_id: impresionId, p_salio_hasta: null, p_motivo: 'No se pudo mandar al taller' }); } catch (_) { /* ya anulada */ } }
    throw err;
  }
  etq.cola = { impresion: impresionId, estado: 'pendiente', total: filas.length, listos: 0, fin: false, reintento: !!reintento };
  etqSeguirCola(impresionId).catch(e => console.warn('cola de etiquetas:', e));
}
// Sigue el avance de lo mandado al taller (cada 3 s, hasta 15 min).
async function etqSeguirCola(impresionId) {
  const inicio = Date.now();
  while (etq.cola && etq.cola.impresion === impresionId && !etq.cola.fin) {
    await new Promise(ok => setTimeout(ok, 3000));
    if (!etq.cola || etq.cola.impresion !== impresionId) return;
    let filas;
    try { filas = await supaFetch('etiqueta_trabajo', 'GET', null, `?impresion_id=eq.${impresionId}&reintento=eq.${etq.cola.reintento}&select=estado,mensaje,primero&order=creado_en.desc&limit=${etq.cola.total}`); }
    catch (_) { continue; }
    const c = etq.cola;
    const malo = filas.find(x => x.estado === 'error');
    const cancel = filas.length && filas.every(x => x.estado === 'cancelado');
    c.listos = filas.filter(x => x.estado === 'impreso').length;
    c.estado = filas.some(x => x.estado === 'imprimiendo') || c.listos ? 'imprimiendo' : 'pendiente';
    if (malo || cancel) {
      c.fin = true;
      showToast(malo ? `No salió en el taller: ${malo.mensaje || 'error'}` : 'Se canceló antes de imprimir', 'error', 12000);
      etq.recien = null;
      await etqCargar().catch(() => {}); await etqCargarHistorial().catch(() => {});
      etqRender(); return;
    }
    if (c.listos >= c.total) {
      c.fin = true;
      if (!etq.recien || etq.recien.id !== impresionId) showToast('Salieron por la impresora del taller', 'success');
      await etqCargar().catch(() => {}); await etqCargarHistorial().catch(() => {});
      etqRender(); return;
    }
    if (Date.now() - inicio > 15 * 60000) {
      c.fin = true;
      showToast('Sigue en espera en el taller: se imprimirá cuando la impresora esté lista', 'warn', 10000);
      etqRender(); return;
    }
    if (etq.recien && etq.recien.id === impresionId) etqRenderSuave();
  }
}
async function etqCancelarCola() {
  const c = etq.cola;
  if (!c || etq.ocupado) return;
  etq.ocupado = true;
  try {
    const r = await supaFetch('rpc/etiqueta_trabajo_cancelar', 'POST', { p_impresion: c.impresion });
    c.fin = true; etq.recien = null;
    showToast(r.cuenta === 'tanda anulada' ? 'Cancelado: no se imprimió nada y esos números quedan libres' : 'Cancelado lo que faltaba por imprimir', 'success');
    await etqCargar(); await etqCargarHistorial().catch(() => {});
  } catch (e) {
    showToast('No se pudo cancelar: ' + e.message, 'error', 8000);
  } finally {
    etq.ocupado = false; etqRender();
  }
}
// Directo: imágenes de 382 × 156 al ayudante, de a 100. Si falla a medias,
// el error dice cuántas alcanzaron a mandarse (err.enviadas).
async function etqMandarDirecto(fila, nums) {
  let enviadas = 0;
  try {
    for (let i = 0; i < nums.length; i += ETQ_TANDA_DIRECTA) {
      const parte = nums.slice(i, i + ETQ_TANDA_DIRECTA);
      const png = parte.map(c => etqDibujar(etqDatos(fila, c)).toDataURL('image/png').split(',')[1]);
      const nombre = `Etiquetas bolsa ${fila.prenda} ${fila.color} ${fila.talla} ${etqCtl(parte[0])}-${etqCtl(parte[parte.length - 1])}`;
      const r = await fetch(ETQ_AYUDANTE_IMPRIMIR, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, png }), ...ETQ_MODOS[etqImp.modo || 0],
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.mensaje || 'La computadora del taller no pudo imprimir');
      enviadas += parte.length;
    }
  } catch (e) {
    const err = new Error(e.message || 'No se pudo mandar a la impresora');
    err.directo = true; err.enviadas = enviadas;
    throw err;
  }
  etqRevisarImpresora();
}
