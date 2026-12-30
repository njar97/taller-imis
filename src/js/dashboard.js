// ══════════════════════════════════════════════════════════════════════
// DASHBOARD GENERAL (v25)
// Home con resumen global de la temporada activa.
// Desde 2026 el pedido viene por CANTIDADES (tabla pedido, sin alumnos):
// Inicio cuenta piezas por escuela × prenda × talla. Las temporadas con
// alumnos (2025) se siguen viendo con el selector «Ver:».
// ══════════════════════════════════════════════════════════════════════

let dashboardCache = {
  temporadaActiva: null,
  temporadaSel: null,   // id elegido en «Ver:» (null = la temporada activa)
  resumen: {},
  cargando: false,
};

async function initDashboard() {
  if (dashboardCache.cargando) return;
  dashboardCache.cargando = true;

  const cont = document.getElementById('dashboard-contenido');
  if (!cont) { dashboardCache.cargando = false; return; }

  // Inicio = tareas del día arriba + dashboard "Hoy". Por-escuela e
  // histórico viven en Estadística. Las tareas se pintan antes de cargar
  // datos: si la red falla, igual se puede ir a trabajar.
  // PANTALLA ÚNICA: 1) cómo vamos · 2) los 4 pasos del día · 3) desglose ·
  // 4) «Todo lo demás». Los pasos se pintan antes de cargar datos: si la
  // red falla, igual se puede ir a trabajar.
  // 2026 (v3.70): cómo vamos · tallas por proveedor · para revisar · 4 pasos.
  // INICIO CORTO (26-dic, Javier: «simplificame la app más… sin quitar nada de lo más
  // importante»): en 2026 van primero los botones del trabajo, «Cómo vamos» en corto, los
  // demás bloques cerrados y «Más». El orden lo pone _inicioOrden() según la temporada.
  cont.innerHTML = `
    <div id="dash-aviso"></div>
    <div id="dash-como-vamos">
      <div class="card text-muted" style="padding:20px;text-align:center;margin-bottom:10px">Cargando cómo vamos...</div>
    </div>
    <div id="dash-foco"></div>
    <div id="dash-tallas"></div>
    <div id="dash-revisar"></div>
    ${tareasInicioHtml()}
    <div id="dashboard-sub-contenido"></div>
    <button type="button" id="dash-mas" class="menumas-btn mas-inicio" onclick="switchTab('mas')">
      <span class="tj-ico tj-gris">${ico('mas')}</span><span class="mas-txt"><strong>Más</strong><small class="solo-asistencia"><span class="solo-2026">Corte, producción, bodega, empaque, contratos y ajustes</span><span class="oculto-2026">Bodega, registro, estadística, ajustes y las pantallas completas</span></small></span>${ico('ir')}
    </button>
  `;
  _inicioOrden();

  await cargarDashboardHoy();
  dashboardCache.cargando = false;
}

function dashElegirTemporada(id) {
  dashboardCache.temporadaSel = id;
  initDashboard();
}

// ══════════════════════════════════════════════════════════════════════
// «¿QUÉ VAS A HACER HOY?» — botones grandes de tarea arriba de Inicio
// Cada uno lleva a la pantalla que ya existe para esa tarea. Los ven
// todos los roles (el taller es quien los usa).
// ══════════════════════════════════════════════════════════════════════
// Solo los 4 pasos del trabajo, en el orden en que pasa. Lo demás (entrada
// y conteo de bodega, tallas especiales…) se abre desde «Todo lo demás».
// tareaIr() sigue aceptando los otros ids (los usa el buscador).
// Icono dibujado del sprite de nav.html (#i-nombre). Toma el color del texto.
function ico(n) { return `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`; }
const TAREAS_INICIO = [
  { id: 'corte',    n: 1, ico: 'tijera', tit: 'Tender',   sub: 'El corte que sigue' },
  { id: 'bulto',    n: 2, ico: 'hilo', tit: 'Terminar', sub: 'El bulto sale de costura y entra a bodega' },
  { id: 'empacar',  n: 3, ico: 'caja', tit: 'Empacar',  sub: 'Apartar lo de una escuela' },
  { id: 'entregar', n: 4, ico: 'camion', tit: 'Entregar', sub: 'Lo empacado se va a la escuela' },
];
// 2026 (v3.70): «lo que manda es la orden de pedido». Empacar = imprimir la
// etiqueta de bolsa (2 prendas por bolsa); no se empaca ni se entrega por escuela.
// 26-dic: «Cortar» pasó a «Más» → Corte (nadie anota cortes desde el teléfono) y entra
// «Escanear», que es por donde se hace todo lo del bulto.
const TAREAS_2026 = [
  { id: 'escanear',  n: 1, ico: 'qr',       tit: 'Escanear', sub: 'La etiqueta de un bulto' },
  { id: 'bulto',     n: 2, ico: 'hilo',     tit: 'Coser',    sub: 'Los bultos en costura' },
  { id: 'etiquetas', n: 3, ico: 'etiqueta', tit: 'Empacar',  sub: 'Etiquetas de bolsa' },
];
// true = temporada por cantidades (2026) con lo de antes escondido (core.js)
function dashEs2026() { return typeof tiOcultar2026 === 'function' && tiOcultar2026(); }
function tareasDeHoy() { return dashEs2026() ? TAREAS_2026 : TAREAS_INICIO; }
// Orden de los bloques de Inicio. 2026: los botones del trabajo arriba y «Más» al final
// (26-dic: «Ver temporada» pasó a «Más» y se vuelve a cargar con la flecha de «Cómo vamos»).
// Lo de antes queda como estaba, con su «Ver:» y su «Refrescar» al pie.
function _inicioOrden() {
  const c = document.getElementById('dashboard-contenido');
  if (!c) return;
  const orden = dashEs2026()
    ? ['dash-tareas', 'dash-aviso', 'dash-como-vamos', 'dash-foco', 'dash-tallas', 'dash-revisar', 'dash-mas', 'dashboard-sub-contenido']
    : ['dash-aviso', 'dash-como-vamos', 'dash-foco', 'dash-tallas', 'dash-revisar', 'dash-tareas', 'dashboard-sub-contenido', 'dash-mas'];
  const els = orden.map(id => document.getElementById(id)).filter(e => e && e.parentNode === c);
  if (els.map(e => e.id).join() === [...c.children].map(e => e.id).join()) return;   // ya está en orden
  els.forEach(e => c.appendChild(e));
}
const AYUDA_INICIO_2026 = 'Arriba, los botones del trabajo: Escanear la etiqueta de un bulto, Coser y Empacar. «Cómo vamos» dice cómo va el taller entero: morado es lo empacado (bolsas con etiqueta), verde lo que está en bodega, amarillo lo que está en costura y gris lo que falta empezar. Cada título se abre con un toque y se queda como usted lo deje. «Tallas especiales» sale aquí solo mientras falte algún alumno; cuando ya salieron todas, se ven en Empacar. En «Tallas por proveedor» el número grande es el pedido, el morado lo que ya está empacado y el verde lo que está completo; toque una talla para ver cuánto hay en bodega y en qué corte sale. «Para revisar» avisa las etiquetas impresas sin entrada a bodega y las tallas que urge empezar. «Más» abre el resto de pantallas, entre ellas Corte; ahí también se elige otra temporada. Para volver a cargar los números, la flecha redonda de «Cómo vamos». Con la casita de arriba se vuelve aquí.';
// Texto vivo debajo de cada paso («Sigue Plan T1 · faltan 6»…).
function tareaSubtitulo(id, txt) {
  const el = document.getElementById('tarea-sub-' + id);
  if (el && txt) {
    el.textContent = txt;
    el.classList.remove('solo-asistencia');   // es un dato, no ayuda: siempre a la vista
  }
}

function tareasInicioHtml() {
  const ayuda = typeof ayudaHtml === 'function'
    ? ayudaHtml('inicio', dashEs2026() ? AYUDA_INICIO_2026 : 'Arriba, cómo va el trabajo: verde es lo que ya está en bodega, amarillo lo que está en costura y gris lo que falta empezar. «Detalle» lo abre por prenda y por talla. Los cuatro botones son los pasos del trabajo: toque el que va a anotar. «Urge» son las tallas con más piezas sin empezar. «Listo» son las escuelas a las que ya se les puede empacar algo; el número es cuántas piezas. «Más» abre el resto de pantallas. Con la casita de arriba se vuelve aquí.')
    : '';
  return `
    <section class="card tareas-card" id="dash-tareas" data-modo="${dashEs2026() ? '2026' : 'antes'}" aria-label="Pasos del trabajo">
      ${ayuda}
      <div class="tareas-grid" style="--pasos:${tareasDeHoy().length}">
        ${tareasDeHoy().map(t => `
        <button type="button" class="tarea-btn paso-${t.n}" data-tarea="${t.id}" onclick="tareaIr('${t.id}')">
          ${dashEs2026() ? '' : `<span class="paso-n" aria-hidden="true">${t.n}</span>`}
          <span class="tarea-ico" aria-hidden="true">${ico(t.ico)}</span>
          <span class="tarea-tit">${t.tit}</span>
          <span class="tarea-sub solo-asistencia" id="tarea-sub-${t.id}">${t.sub}</span>
        </button>`).join('')}
      </div>
    </section>`;
}

// ── «Hoy sigue»: el tendido que toca y lo que está en costura ─────────
// Dos renglones arriba de los botones; se llenan aparte para no frenar Inicio.
let _hoySigue = { t: 0, corte: '', bulto: '', bultoCorto: '' };
async function cargarHoySigue() {
  const pintar = () => {
    // 26-dic: en 2026 el botón Coser dice solo los bultos. Las piezas de los bultos (todas las
    // que traen) no son las «en costura» de «Cómo vamos» (las que hacen falta para el pedido):
    // dos números distintos en la misma pantalla confundían. Las piezas siguen en la pantalla de Coser.
    tareaSubtitulo('corte', _hoySigue.corte); tareaSubtitulo('bulto', dashEs2026() ? (_hoySigue.bultoCorto || _hoySigue.bulto) : _hoySigue.bulto);
    const m = document.getElementById('mas-sub-corte');   // «Más» → Corte: «Sigue Plan A · faltan 5»
    if (m) m.textContent = _hoySigue.corte || '';
  };
  if (_hoySigue.t && Date.now() - _hoySigue.t < 60000) { pintar(); return; }
  try {
    const [pend, bultos] = await Promise.all([
      supaFetch('vw_trazos_sin_tendido', 'GET', null, '?select=id,codigo_corte,orden&limit=50').catch(() => null),
      supaFetch('vw_produccion_estado', 'GET', null, '?select=fecha_corte,estado_manual,cantidad_original&limit=2000').catch(() => null),
    ]);
    // null = la consulta falló: se dice, no se muestra como «no hay nada».
    const falloCorte = pend === null, falloBulto = bultos === null;
    const pendOk = pend || [];
    let txtCorte = falloCorte ? 'No se pudo cargar · toque para ver' : 'No hay tendidos pendientes';
    let txtBulto = falloBulto ? 'No se pudo cargar · toque para ver' : 'No hay bultos en costura';
    let txtBultoCorto = '';
    if (pendOk.length) {
      pendOk.sort(ordenPlanes);
      txtCorte = `Sigue ${pendOk[0].codigo_corte} · ${pendOk.length === 1 ? 'es el último' : 'faltan ' + pendOk.length}`;
    }
    const desde = typeof CORTES_DESDE === 'string' ? CORTES_DESDE : '';
    const enCostura = (bultos || []).filter(b => b.estado_manual !== 'terminado' && (!b.fecha_corte || String(b.fecha_corte) >= desde));
    if (enCostura.length) {
      const pz = enCostura.reduce((s, b) => s + (Number(b.cantidad_original) || 0), 0);
      txtBulto = `${dashNum(enCostura.length)} bultos en costura · ${dashNum(pz)} piezas`;
      txtBultoCorto = `${dashNum(enCostura.length)} ${enCostura.length === 1 ? 'bulto' : 'bultos'} en costura`;
    }
    // Si algo falló no se guarda en memoria: la próxima vez se vuelve a intentar.
    _hoySigue = { t: (falloCorte || falloBulto) ? 0 : Date.now(), corte: txtCorte, bulto: txtBulto, bultoCorto: txtBultoCorto };
    pintar();
    // Para «Urge»: en qué corte pendiente sale cada talla
    // trazosFallo: no se pudo consultar. Así no se afirma «no sale en ningún corte» cuando en realidad no se sabe.
    dashboardCache.trazosFallo = falloCorte;
    if (pendOk.length) {
      const tz = await supaFetch('trazo', 'GET', null,
        `?id=in.(${pendOk.map(x => x.id).join(',')})&select=id,codigo_corte,capas,tallas_tendido`).catch(() => { dashboardCache.trazosFallo = true; return []; });
      tz.sort((a, b) => String(a.codigo_corte || '').localeCompare(String(b.codigo_corte || ''), 'es', { numeric: true }));
      dashboardCache.trazosPend = tz;
    } else dashboardCache.trazosPend = [];
    urgePintar();
  } catch (_) { /* sin estos textos Inicio sigue sirviendo */ }
}

// Los 4 pasos de Inicio abren su pantalla en «modo paso»: solo lo de ese
// paso, sin los sub-menús (css body.modo-paso). Por «Todo lo demás» se
// entra a la pantalla completa.
function tareaIr(id) {
  if (id === 'escanear') { if (typeof abrirEscanerQR === 'function') abrirEscanerQR(); return; }   // se queda en Inicio
  _tareaIr(id);
  if (TAREAS_INICIO.some(t => t.id === id) || TAREAS_2026.some(t => t.id === id) || ['bodega', 'contar', 'movimientos', 'materiales'].includes(id)) document.body.classList.add('modo-paso');
}
function _tareaIr(id) {
  const ir = typeof abrirPestana === 'function' ? abrirPestana : (t) => switchTab(t);
  switch (id) {
    case 'corte':        // Corte → ▶ Sigue (tendidos que faltan, con «Tender este»)
      ir('corte');
      if (typeof switchSubCorte === 'function') switchSubCorte('sigue');
      return;
    case 'bulto':        // Producción → bultos sin terminar (✓ Terminar → bodega)
    case 'avance':       // Producción → todos los bultos (con 📐 Plan al lado)
      if (typeof produccionFiltro !== 'undefined') produccionFiltro = id === 'bulto' ? 'pendientes' : 'todos';
      window._prodHintSub = 'dashboard';
      ir('produccion');
      return;
    case 'entrada':      // Bodega → 📥 entrada de piezas
      ir('bodega');
      if (typeof abrirEntradaManual === 'function') abrirEntradaManual();
      return;
    case 'contar':       // Bodega → 🔢 conteo
      if (typeof bodegaCache !== 'undefined') bodegaCache.vistaActual = 'stock';
      ir('bodega');
      if (typeof abrirConteoModal === 'function') abrirConteoModal();
      return;
    case 'bodega':       // v3.125: se entra desde Empaque (lo que hay y movimientos)
    case 'movimientos':
    case 'materiales':
      if (typeof bodegaCache !== 'undefined') bodegaCache.vistaActual = id === 'bodega' ? 'stock' : id;
      ir('bodega');
      return;
    case 'etiquetas':    // 2026: empacar = imprimir la etiqueta de bolsa
      ir('etiquetas');
      return;
    case 'empacar':      // Empaque por cantidad, desde la lista de escuelas
      window._emqHintEscuela = null;
      if (typeof emqState !== 'undefined') { emqState.escuelaId = null; emqState.paso = 1; }
      ir('empaque');
      return;
    case 'entregar':     // Bodega → 🚚 entregar lo empacado de una escuela
      ir('bodega');
      if (typeof abrirEntregaModal === 'function') abrirEntregaModal();
      return;
    case 'especiales':   // Registro (temporada activa) → 📏 Especiales
      if (typeof registroCache !== 'undefined') registroCache.temporadaActual = null;
      window._regHintVista = 'especiales';
      ir('registro');
      return;
  }
}

// ══════════════════════════════════════════════════════════════════════
// TEMPORADA POR CANTIDADES (2026 en adelante)
// pedido = lo que pidió cada escuela por prenda y talla (P12, C16, FCE10…)
// escuela_acaparado = lo empacado para la escuela y todavía no entregado
//   (cantidad_acaparada − cantidad_consumida), con la clave de BODEGA
//   (P1181, C17, B12…). Se pasa a la talla 2026 con talla_equivalencia,
//   igual que vw_bodega_equivalente / vw_plan_produccion.
// Lo usa Inicio.
// ══════════════════════════════════════════════════════════════════════

function dashEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function dashNum(n) {
  return (Number(n) || 0).toLocaleString('es-SV');
}

// Temporadas (tabla chica): la activa manda.
async function temporadasLista() {
  return cachedFetch('temporadas-lista',
    () => supaFetch('temporada', 'GET', null, '?select=id,codigo,nombre,anio,estado&order=anio.desc'),
    { ttl: 300_000, group: 'temporada' });
}
function temporadaActivaDe(lista) {
  return (lista || []).find(t => t.estado === 'activa') || (lista || [])[0] || null;
}

// Nombre corto de cada empresa (código de la tabla proveedor → botón).
const EMPRESA_CORTA = { IMIS: 'IMIS', NELSON: 'JAV', AMERICA: 'AME' };
// Empresa elegida en Inicio (null = todas). Se recuerda por aparato.
let _dashEmpresa = null;
try { _dashEmpresa = localStorage.getItem('dash-empresa') || null; } catch (e) { /* sin almacenamiento */ }
function dashElegirEmpresa(emp) {
  _dashEmpresa = emp || null;
  try { emp ? localStorage.setItem('dash-empresa', emp) : localStorage.removeItem('dash-empresa'); } catch (e) { /* nada */ }
  _avEscAbierta = null;
  renderDashboard();
}
// escuela_id → empresa, sacado de los contratos del pedido.
function dashEmpresaPorEscuela(pedidoTemp) {
  const porContrato = new Map((pedidoTemp?.contratos || []).map(c => [c.id, c.empresa]));
  const m = new Map();
  for (const p of pedidoTemp?.pedido || []) {
    const emp = porContrato.get(p.contrato_id);
    if (emp && !m.has(p.escuela_id)) m.set(p.escuela_id, emp);
  }
  return m;
}

// Pedido de una temporada = el de todos sus contratos.
async function pedidoDeTemporada(temporadaId) {
  return cachedFetch('pedido-temp-' + temporadaId, async () => {
    const contratos = await supaFetch('contrato', 'GET', null,
      `?temporada_id=eq.${temporadaId}&select=id,codigo,proveedor_id`);
    if (!contratos || contratos.length === 0) return { contratos: [], pedido: [] };
    // Empresa de cada contrato (IMIS, JAV, AME). Si falla, el filtro no sale.
    const provs = await supaFetch('proveedor', 'GET', null, '?select=id,codigo').catch(() => []);
    const provCod = new Map((provs || []).map(p => [p.id, p.codigo]));
    for (const c of contratos) {
      const cod = provCod.get(c.proveedor_id);
      c.empresa = cod ? (EMPRESA_CORTA[cod] || cod) : null;
    }
    const pedido = await supaFetchAll('pedido',
      `?contrato_id=in.(${contratos.map(c => c.id).join(',')})` +
      '&select=escuela_id,contrato_id,nivel,cod_prenda,nombre_prenda,talla_key,cantidad_solicitada,cantidad_entregada');
    return { contratos, pedido };
  }, { ttl: 60_000, group: 'pedido' });
}

async function acaparadoTodo() {
  return cachedFetch('acaparado-todo',
    () => supaFetchAll('escuela_acaparado', '?select=escuela_id,cod_prenda,nombre_prenda,talla_key,cantidad_acaparada,cantidad_consumida'),
    { ttl: 30_000, group: 'pool' });
}

async function tallaEquivalencias() {
  return cachedFetch('talla-equivalencia',
    () => supaFetch('talla_equivalencia', 'GET', null, '?select=cod_prenda,talla_vieja,talla_2026,largo_2026_cm'),
    { ttl: 600_000, group: 'tallas' });
}

// Código de prenda (C, P, FCE…) aunque la fila solo traiga el nombre.
function codDePrenda(cod, nombre) {
  if (cod) return cod;
  const n = String(nombre || '').toUpperCase();
  for (const [c, nom] of Object.entries(typeof _PRENDA_CANON_MAP !== 'undefined' ? _PRENDA_CANON_MAP : {})) {
    if (nom === n) return c;
  }
  return n || null;
}

// Talla 2026 de una clave de PEDIDO: P12 → T12 (igual que vw_plan_produccion).
function tallaPedido2026(cod, talla_key) {
  return 'T' + String(talla_key || '').slice(String(cod || '').length);
}

// Talla 2026 de una clave de BODEGA, igual que vw_bodega_equivalente:
// talla vieja de 1 o 2 dígitos + largo opcional (P1181 → vieja 11 → T12;
// C17 → T18). Si la prenda no está en talla_equivalencia y la clave ya
// es la del pedido (B12, S6, P12), se toma tal cual. Si no, null.
function tallaBodega2026(cod, talla_key, equivIdx) {
  const resto = String(talla_key || '').slice(String(cod || '').length);
  for (const n of [1, 2]) {
    const vieja = resto.slice(0, n);
    const largo = resto.slice(n);
    if (vieja.length !== n) continue;
    const e = equivIdx.get(cod + '|' + vieja);
    if (!e) continue;
    if (/^[1-9]\d{1,2}$/.test(largo) || (largo === '' && e.largo_2026_cm == null)) return e.talla_2026;
  }
  return /^(\d{1,2}|\dX)$/i.test(resto) ? 'T' + resto.toUpperCase() : null;
}

// Una línea por escuela × prenda × talla 2026:
//   sol = pedido · ent = entregado · emp = empacado sin entregar
//   pend = falta empacar (sol − ent − emp)
function avancePedidoTemporada(pedido, acaparado, equiv) {
  const lineas = new Map();
  for (const p of pedido || []) {
    const talla = tallaPedido2026(p.cod_prenda, p.talla_key);
    const cod = codPedido2026(p.cod_prenda);   // 2026: lo pedido como blusa es camisa
    const k = p.escuela_id + '|' + cod + '|' + talla;
    let o = lineas.get(k);
    if (!o) {
      o = { escuela_id: p.escuela_id, cod, talla, sol: 0, ent: 0, emp: 0, pend: 0 };
      lineas.set(k, o);
    }
    o.sol += Number(p.cantidad_solicitada) || 0;
    o.ent += Number(p.cantidad_entregada) || 0;
  }
  const equivIdx = new Map((equiv || []).map(e => [e.cod_prenda + '|' + e.talla_vieja, e]));
  const empacado = new Map();
  for (const a of acaparado || []) {
    const disp = Math.max(0, (Number(a.cantidad_acaparada) || 0) - (Number(a.cantidad_consumida) || 0));
    if (disp <= 0) continue;
    const cod = codDePrenda(a.cod_prenda, a.nombre_prenda);
    const talla = cod ? tallaBodega2026(cod, a.talla_key, equivIdx) : null;
    if (!talla) continue;
    const k = a.escuela_id + '|' + cod + '|' + talla;
    empacado.set(k, (empacado.get(k) || 0) + disp);
  }
  for (const [k, o] of lineas) {
    const resta = Math.max(0, o.sol - o.ent);
    o.emp = Math.min(empacado.get(k) || 0, resta);
    o.pend = resta - o.emp;
  }
  return [...lineas.values()];
}

// Nombre y orden de prendas: los mismos del plan de producción.
function dashPrendaNombre(cod) {
  if (typeof PLAN_PRENDAS !== 'undefined' && PLAN_PRENDAS[cod]) return PLAN_PRENDAS[cod];
  return typeof prendaCanon === 'function' ? prendaCanon(cod) : cod;
}
function dashOrdenPrenda(cod) {
  const orden = typeof PLAN_PRENDAS !== 'undefined' ? Object.keys(PLAN_PRENDAS) : [];
  const i = orden.indexOf(cod);
  return i < 0 ? orden.length : i;
}
function dashOrdenTalla(a, b) {
  return String(a).localeCompare(String(b), 'es', { numeric: true });
}

// ══════════════════════════════════════════════════════════════════════
// CARGA
// ══════════════════════════════════════════════════════════════════════

// Promise.allSettled (no Promise.all): si una query falla, las otras
// siguen — el dashboard se renderiza con KPIs parciales en vez de
// bloquearse. Cada KPI obtiene su valor o un vacío como fallback.
async function _dashCorrer(tareas, data, fallidos) {
  const results = await Promise.allSettled(tareas.map(([, fn]) => fn()));
  tareas.forEach(([key], i) => {
    const r = results[i];
    if (r.status === 'fulfilled') {
      data[key] = r.value;
    } else {
      data[key] = key === 'produccionHoy' ? { bultos: 0, piezas: 0 }
        : key === 'pedidoTemp' ? { contratos: [], pedido: [] } : [];
      fallidos.push(key);
      console.warn('[dashboard]', key, 'falló:', r.reason && r.reason.message || r.reason);
    }
  });
}

async function cargarDashboardHoy() {
  const sub = document.getElementById('dashboard-sub-contenido');
  if (!sub) return;
  sub.innerHTML = '<div class="text-muted" style="padding:20px;text-align:center">Cargando...</div>';

  try {
    // Para pronóstico: SALIDA_EMPAQUE de los últimos 14 días por escuela
    const desde14 = new Date(Date.now() - 14*24*60*60*1000).toISOString().slice(0,10);
    const data = {};
    const fallidos = [];

    // 1) Lo que no depende de la temporada
    await _dashCorrer([
      ['temporadas',  () => supaFetch('vw_temporada_resumen', 'GET', null, '?order=anio.desc&limit=5')],
      ['stock', () => cachedFetch('dashboard-stock',
        () => supaFetchAll('vw_bodega_stock', '?select=cod_prenda,nombre_prenda,talla_key,stock_actual,reservado_empaque'),
        { ttl: 30_000, group: 'bodega' })],
      ['produccionHoy', () => cargarProduccionHoy()],
      ['escuelas', () => cachedFetch('dashboard-escuelas',
        () => supaFetchAll('escuela', '?activa=eq.true&select=id,alias,nombre,codigo_cde&order=alias'),
        { ttl: 300_000, group: 'escuelas' })],
      ['empaquesRec', () => supaFetchAll('bodega_movimiento',
        `?tipo=eq.SALIDA_EMPAQUE&fecha=gte.${desde14}&select=escuela_id,cantidad,fecha`)],
    ], data, fallidos);

    // Sin señal no se sabe ni qué temporada es: no se dice «No hay temporadas» ni se borra lo que ya se veía.
    if (fallidos.includes('temporadas')) {
      const hayAntes = !!(dashboardCache.resumen && dashboardCache.resumen.tempSel);
      const aviso = `<div class="card" style="padding:16px;text-align:center;margin-bottom:10px">
        <div style="font-size:17px;font-weight:700">No se pudo cargar</div>
        <div style="font-size:14px;color:#6B7280;margin:4px 0 10px">Revise la señal.${hayAntes ? ' Abajo se ve lo último que se cargó.' : ''}</div>
        <button type="button" class="btn btn-primary" style="min-height:46px" onclick="initDashboard()">Volver a intentar</button></div>`;
      if (hayAntes) { dashboardCache.fallidos = []; renderDashboard(); }
      else sub.innerHTML = '';
      const cv = document.getElementById('dash-como-vamos');
      if (cv) { if (hayAntes) cv.insertAdjacentHTML('afterbegin', aviso); else cv.innerHTML = aviso; }
      return;
    }

    // 2) Lo de la temporada elegida (por defecto, la activa)
    const temps = data.temporadas || [];
    const activa = temps.find(t => t.estado === 'activa') || temps[0] || null;
    const sel = temps.find(t => t.id === dashboardCache.temporadaSel) || activa;
    dashboardCache.temporadaActiva = activa;
    data.tempActiva = activa;
    data.tempSel = sel;
    data.modo = !sel ? 'vacio' : (Number(sel.num_pedidos) > 0 ? 'pedido' : 'alumnos');
    // Esconder (o mostrar) en toda la app lo que solo sirve con alumnos
    if (typeof tiFijarTemporada === 'function') tiFijarTemporada(activa, sel);

    if (data.modo === 'pedido') {
      const tareas = [
        ['pedidoTemp', () => pedidoDeTemporada(sel.id)],
        ['acap', () => acaparadoTodo()],
        ['equiv', () => tallaEquivalencias()],
      ];
      // 2026: no se empaca por escuela; la lista de escuelas pendientes no se usa
      if (!dashEs2026()) tareas.push(['topEscuelas', () => supaFetch('vw_pedido_escuela', 'GET', null,
        `?temporada_id=eq.${sel.id}&piezas_pendientes=gt.0&order=piezas_pendientes.desc&limit=5`)]);
      // Tela que entregó el MINED (rollos de bodega), para «Cómo vamos».
      if (sel === activa) {
        tareas.push(['tela', () => cachedFetch('dashboard-tela',
          () => supaFetchAll('tela_rollo', '?select=escuela_id,color,yardas,yardas_disponibles,fecha_retiro'),
          { ttl: 60_000, group: 'tela' })]);
        // Tendidos hechos (lo que se gastó en cada uno).
        tareas.push(['tendidos', () => cachedFetch('dashboard-tendidos', async () => {
          const [ts, rs] = await Promise.all([
            supaFetchAll('tendido', '?select=id,fecha,letra_corte,codigo_corte,prendas&order=fecha'),
            supaFetchAll('tendido_rollo', '?select=tendido_id,yardas_rollo,yardas_sobrantes,lienzos_salidos'),
          ]);
          const m = new Map((ts || []).map(t => [t.id, { ...t, yd: 0, telas: 0 }]));
          for (const x of rs || []) {
            const t = m.get(x.tendido_id);
            if (!t) continue;
            t.yd += Math.max(0, (Number(x.yardas_rollo) || 0) - (Number(x.yardas_sobrantes) || 0));
            t.telas += Number(x.lienzos_salidos) || 0;
          }
          return [...m.values()];
        }, { ttl: 60_000, group: 'tela' })]);
      }
      // vw_plan_produccion es el plan de la temporada en curso
      if (sel === activa) {
        // v3.70: + empacado (etiquetas impresas), en_bodega, bodega_libre y
        // sin_entrada. Si la base todavía no los tiene, se piden los de antes.
        const colPlan = '?select=cod_prenda,nombre_prenda,talla_2026,pedido,falta_hacer,en_proceso,falta_iniciar,contado,fuera';
        tareas.push(['plan', () => supaFetch('vw_plan_produccion', 'GET', null, colPlan + ',empacado,en_bodega,bodega_libre,sin_entrada')
          .catch(() => supaFetch('vw_plan_produccion', 'GET', null, colPlan))]);
        // 2026: tallas por proveedor (lo pedido a cada uno y sus bolsas con etiqueta)
        if (dashEs2026()) {
          tareas.push(['etqCuenta', () => supaFetch('vw_etiqueta_bolsa_cuenta', 'GET', null,
            `?temporada_id=eq.${sel.id}&select=proveedor_id,prenda,color,talla,activo,orden,piezas,bolsas,impresas,sin_empacar,entregadas&limit=1000`)]);
          // v3.119: tope de tela por proveedor y talla (la simulación). Si la base no lo da, sin topes.
          tareas.push(['etqTopes', () => supaFetch('etiqueta_bolsa_tope', 'GET', null,
            `?temporada_id=eq.${sel.id}&activo=eq.true&select=*&limit=1000`).catch(() => [])]);
          tareas.push(['etqPrendas', () => cachedFetch('dash-etq-prendas',
            () => supaFetch('etiqueta_bolsa_prenda', 'GET', null, '?select=prenda,color,cod_prenda'),
            { ttl: 600_000, group: 'etiquetas' })]);
          // Tallas especiales: cuántos alumnos tiene cada proveedor, cuántos sin talla
          // y a cuántos les falta salir (sin su etiqueta impresa)
          tareas.push(['esp', () => supaFetch('talla_especial', 'GET', null,
            `?temporada_id=eq.${sel.id}&estado=neq.excluido&select=empresa,talla,etiqueta_impresa_en&limit=1000`)]);
          tareas.push(['proveedores', () => cachedFetch('dash-proveedores',
            () => supaFetch('proveedor', 'GET', null, '?activo=eq.true&select=id,codigo,nombre'),
            { ttl: 600_000, group: 'proveedor' })]);
        }
        // Cuadro del plazo: avance de cada bulto (por tiempo), trabajo anotado por día y fechas
        tareas.push(['avance', () => supaFetch('vw_bulto_avance', 'GET', null,
          '?select=cod_prenda,talla_key_salida,cantidad,fraccion,estado_manual,fecha_terminado&limit=5000')]);
        tareas.push(['avanceDia', () => supaFetch('vw_avance_diario', 'GET', null,
          '?select=fecha,cod_prenda,prendas_equiv&order=fecha.desc&limit=600')]);
        tareas.push(['plazoCfg', () => supaFetch('plan_produccion_config', 'GET', null,
          '?clave=in.(fecha_inicio,fecha_entrega)&select=clave,valor')]);
        // Tiempos por operación: cada prenda pesa según sus minutos de costura
        tareas.push(['plazoOps', () => supaFetch('produccion_operacion', 'GET', null,
          '?or=(activo.eq.true,detalle.eq.true)&select=id,cod_prenda,activo,detalle,paso_id,tiempo_estandar_min&limit=2000')]);
        // Lo que entra a bodega ya planchado (hoja de plancha). Sin bulto: cuenta como terminado.
        // Con bulto: solo suma en «Hoy van» y en el ritmo (el avance ya lo cuenta el bulto). v3.101
        tareas.push(['planchado', () => supaFetch('bodega_movimiento', 'GET', null,
          '?tipo=eq.ENTRADA_PRODUCCION&anulado=eq.false&select=cod_prenda,cantidad,fecha,produccion_bulto_id&limit=10000')]);
      }
      await _dashCorrer(tareas, data, fallidos);
    } else if (data.modo === 'alumnos') {
      // Temporadas con alumnos (2025): solo los alumnos de ESA temporada
      await _dashCorrer([
        ['alumnos', () => cachedFetch('dashboard-alumnos-' + sel.id,
          () => supaFetchAll('alumno', `?activo=eq.true&temporada_id=eq.${sel.id}&select=escuela_id,estado_top,estado_bottom,talla_top_key,talla_bottom_key`),
          { ttl: 60_000, group: 'alumnos' })],
        ['pool', () => acaparadoTodo()],
      ], data, fallidos);
    }

    dashboardCache.resumen = data;
    dashboardCache.fallidos = fallidos;
    renderDashboard();
  } catch(e) {
    sub.innerHTML = `<div class="alert alert-error">Error: ${dashEsc(e.message)}</div>`;
  }
}

async function cargarProduccionHoy() {
  const hoy = hoyLocal();
  try {
    // Hoy y los 6 días anteriores (para «Cómo vamos»)
    const d = new Date(); d.setDate(d.getDate() - 6);
    const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const bultos = await supaFetch('produccion_bulto', 'GET', null,
      `?fecha_terminado=gte.${desde}&estado=eq.terminado&select=fecha_terminado,cantidad_final&limit=2000`);
    const deHoy = bultos.filter(b => b.fecha_terminado === hoy);
    const suma = arr => arr.reduce((s,b) => s + (b.cantidad_final || 0), 0);
    return { bultos: deHoy.length, piezas: suma(deHoy), bultos7: bultos.length, piezas7: suma(bultos) };
  } catch(e) {
    return { bultos: 0, piezas: 0, bultos7: 0, piezas7: 0 };
  }
}

// ══════════════════════════════════════════════════════════════════════
// RENDER
// ══════════════════════════════════════════════════════════════════════

const DASH_NARANJA = '#C2660A';

function _dashKpi(titulo, valor, sub, color) {
  return `
      <div class="card" style="padding:12px;text-align:center">
        <div style="font-size:11px;color:#666">${titulo}</div>
        <div style="font-size:24px;font-weight:700;color:${color};margin-top:4px">${valor}</div>
        <div style="font-size:10px;color:#888">${sub}</div>
      </div>`;
}

function _dashBanner(temp, esActiva, datos, pct, nota) {
  if (!temp) return '<div class="alert alert-info">No hay temporadas. Cargue una primero.</div>';
  return `
      <div class="card" style="padding:14px;margin-bottom:10px;background:linear-gradient(135deg,#0065CC,#004999);color:white">
        <div style="font-size:11px;opacity:0.8">${esActiva ? 'TEMPORADA ACTIVA' : 'TEMPORADA ANTERIOR'}</div>
        <div style="font-size:22px;font-weight:700;margin-top:4px">${dashEsc(temp.nombre)}</div>
        ${nota ? `<div style="font-size:11px;opacity:0.85;margin-top:2px">${nota}</div>` : ''}
        <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:10px;font-size:13px">
          ${datos.map(d => `<div>${d}</div>`).join('')}
        </div>
        ${pct == null ? '' : `
        <div style="background:rgba(255,255,255,0.2);height:8px;border-radius:4px;margin-top:8px;overflow:hidden">
          <div style="background:white;height:100%;width:${Math.min(100, pct)}%"></div>
        </div>`}
      </div>`;
}

function _dashSelectorTemporada(temps, selId) {
  if (!temps || temps.length < 2) return '';
  return `
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;font-size:12px">
      <span style="color:#666">Ver:</span>
      ${temps.map(t => `
        <button class="btn btn-sm ${t.id === selId ? 'btn-primary' : 'btn-ghost'}" onclick="dashElegirTemporada('${t.id}')">
          ${dashEsc(t.codigo || t.anio)}${t.estado === 'activa' ? ' · activa' : ''}
        </button>`).join('')}
    </div>`;
}

// 26-dic: elegir otra temporada va en «Más» (en Inicio 2026 casi no se usaba). Viendo una
// temporada de antes, el «Ver:» sigue también al pie de Inicio, como estaba.
function _masTemporadasPintar(temps, selId) {
  const el = document.getElementById('mas-temporadas');
  if (!el) return;
  el.innerHTML = (!temps || temps.length < 2) ? '' : `
    <div class="mas-temp" role="group" aria-label="Ver temporada">
      <span>Ver temporada</span>
      ${temps.map(t => `<button type="button" class="btn ${t.id === selId ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${t.id === selId}" onclick="masElegirTemporada('${t.id}')">${dashEsc(t.codigo || t.anio)}${t.estado === 'activa' ? ' · activa' : ''}</button>`).join('')}
    </div>`;
}
// Elegir temporada desde «Más»: se va a Inicio, que se carga con la elegida.
function masElegirTemporada(id) {
  dashboardCache.temporadaSel = id;
  irInicio();
}

function renderDashboard() {
  const cont = document.getElementById('dashboard-sub-contenido');
  if (!cont) return;
  dashboardCache.cv2026 = false;
  // Los pasos cambian con la temporada (2026: Escanear · Coser · Empacar)
  const tareasEl = document.getElementById('dash-tareas');
  if (tareasEl && tareasEl.dataset.modo !== (dashEs2026() ? '2026' : 'antes')) tareasEl.outerHTML = tareasInicioHtml();
  _inicioOrden();
  cargarHoySigue();

  const r = dashboardCache.resumen;
  const sel = r.tempSel || null;
  const esActiva = !!sel && sel === r.tempActiva;

  // Stock (todas las tallas; la tabla muestra las 10 con más)
  const stock = (r.stock || [])
    .filter(s => !(r.modo === 'pedido' && bodegaNoSeEntrega(s.cod_prenda || s.nombre_prenda)))   // blusas viejas: no se entregan
    .sort((a, b) => (Number(b.stock_actual) || 0) - (Number(a.stock_actual) || 0));
  const stockTotal = stock.reduce((s,x) => s + Math.max(0, Number(x.stock_actual) || 0), 0);
  const stockReservado = stock.reduce((s,x) => s + (Number(x.reservado_empaque) || 0), 0);
  const stockTop = stock.filter(s => (Number(s.stock_actual) || 0) > 0).slice(0, 10);

  const kpiHoy = _dashKpi('Producido hoy', dashNum(r.produccionHoy?.piezas), `${r.produccionHoy?.bultos || 0} bulto(s)`, 'var(--azul)');
  const kpiStock = _dashKpi('Stock en bodega', dashNum(stockTotal), `${dashNum(stockReservado)} reservadas`, 'var(--verde)');

  let banner, kpis, cuerpo;
  let comoVamos = '';          // tarjeta de arriba (solo temporada por pedido)
  let verStock = true;         // «Stock top 10»: en 2026 se ve en Bodega
  if (r.modo === 'pedido') {
    const todas = avancePedidoTemporada(r.pedidoTemp?.pedido, r.acap, r.equiv);
    // Filtro por empresa: solo lo pedido, empacado y entregado de sus escuelas.
    const empEsc = dashEmpresaPorEscuela(r.pedidoTemp);
    dashboardCache.empresas = [...new Set(empEsc.values())].sort();
    if (_dashEmpresa && !dashboardCache.empresas.includes(_dashEmpresa)) _dashEmpresa = null;
    dashboardCache.empEsc = empEsc;
    // 2026 (v3.70): Inicio es del taller entero; lo de cada proveedor va en
    // «Tallas por proveedor». El filtro por empresa queda para lo de antes.
    const modo2026 = esActiva && dashEs2026();
    dashboardCache.cv2026 = modo2026;
    const lineas = (_dashEmpresa && !modo2026) ? todas.filter(l => empEsc.get(l.escuela_id) === _dashEmpresa) : todas;
    dashboardCache.cvLineas = lineas;
    const tot = lineas.reduce((t, l) => {
      t.sol += l.sol; t.ent += l.ent; t.emp += l.emp; t.pend += l.pend; return t;
    }, { sol: 0, ent: 0, emp: 0, pend: 0 });
    const nEsc = new Set(lineas.map(l => l.escuela_id)).size;
    const pctEnt = tot.sol > 0 ? Math.round(100 * tot.ent / tot.sol) : 0;
    const codigos = [...new Set((r.pedidoTemp?.contratos || []).map(c => c.codigo).filter(Boolean))];
    banner = _dashBanner(sel, esActiva, [
      `<strong>${dashNum(nEsc)}</strong> escuelas`,
      `<strong>${dashNum(tot.sol)}</strong> piezas pedidas`,
      `<strong>${pctEnt}%</strong> entregado`,
    ], pctEnt, codigos.length ? `Contrato ${codigos.map(dashEsc).join(', ')}` : '');
    // Pantalla única: sin cartel ni cuadritos; todo eso va dentro de «Cómo vamos».
    dashboardCache.cvTot = tot;
    dashboardCache.cvAvance = r.avance;
    // El cuadro del plazo se guarda para volver a pintarlo al abrir Detalle o Tela.
    dashboardCache.cvPlazo = (_dashEmpresa || modo2026) ? '' : _renderPlazo(r.plan, r.avance, r.avanceDia, r.plazoCfg, new Date(), r.planchado, r.plazoOps);
    comoVamos = modo2026
      ? (_renderComoVamos2026() || `<div class="card" style="padding:12px;margin-bottom:10px">No se pudo cargar «Cómo vamos». <button type="button" class="btn btn-ghost btn-sm" style="min-height:40px" onclick="initDashboard()">${ico('recargar')} Volver a cargar</button></div>`)
      : (dashboardCache.cvPlazo
      + (_renderComoVamos(r.plan, r.produccionHoy, tot))
      || `<div class="card" style="padding:12px;margin-bottom:10px">${dashEsc(sel?.nombre || '')}: ${dashNum(tot.sol)} piezas pedidas · ${dashNum(tot.emp)} empacadas · ${dashNum(tot.ent)} entregadas</div>`);
    banner = ''; kpis = ''; verStock = false;
    if (modo2026) {
      // Urge va dentro de «Para revisar»; empaque y entrega por escuela, escondidos.
      _pasosSubtitulos2026();
      cuerpo = '';
    } else {
    // Si el pedido o lo empacado no cargó, no se dice «todo está empacado».
    const falloPedido = (dashboardCache.fallidos || []).some(k => k === 'pedidoTemp' || k === 'acap' || k === 'equiv');
    tareaSubtitulo('empacar', falloPedido ? 'No se pudo cargar · toque recargar' : tot.pend > 0 ? `Faltan ${dashNum(tot.pend)} piezas por empacar` : 'Todo está empacado');
    tareaSubtitulo('entregar', falloPedido ? 'No se pudo cargar · toque recargar' : tot.emp > 0 ? `${dashNum(tot.emp)} piezas empacadas por entregar` : 'Todavía no hay nada empacado');
    cuerpo = _renderQueUrge(r.plan)
      + '<div id="dash-listo-empacar"></div>'
      + _renderEmpaquePorPrenda(lineas)
      // («Escuelas con más por entregar» repetía «Avance por escuela»: quitada)
      + _renderAvancePedido(r, lineas);
    }
  } else {
    // Temporada con alumnos (2025) o sin datos
    const alumnos = r.alumnos || [];
    const totalAlumnos = alumnos.length;
    const completos = alumnos.filter(a => a.estado_top === 'empacado' && a.estado_bottom === 'empacado').length;
    const parciales = alumnos.filter(a =>
      (a.estado_top === 'empacado' && a.estado_bottom !== 'empacado') ||
      (a.estado_bottom === 'empacado' && a.estado_top !== 'empacado')
    ).length;
    const entregados = alumnos.filter(a => a.estado_top === 'entregado' && a.estado_bottom === 'entregado').length;
    const nEsc = new Set(alumnos.map(a => a.escuela_id)).size;
    banner = _dashBanner(sel, esActiva, [
      `<strong>${dashNum(nEsc)}</strong> escuelas`,
      `<strong>${dashNum(totalAlumnos)}</strong> alumnos`,
    ], null, '');
    kpis = kpiHoy + kpiStock
      + _dashKpi('Alumnos cargados', dashNum(totalAlumnos), `${dashNum(entregados)} entregados`, '#333')
      + _dashKpi('Empaque', dashNum(completos), `+${dashNum(parciales)} parciales`, DASH_NARANJA);
    cuerpo = _renderAvancePorEscuela(r);
  }

  const avisoFallidos = (dashboardCache.fallidos || []).length
    ? `<div class="alert alert-warn" style="font-size:12px;margin-bottom:10px">⚠ No se pudo cargar todo: algunos números pueden salir en 0. Revise la señal y toque 🔄 Refrescar.</div>`
    : '';

  const cv = document.getElementById('dash-como-vamos');
  if (cv) cv.innerHTML = comoVamos;
  // Inicio corto: el aviso de «no cargó todo» va arriba (no al pie) y «Que salga de
  // producción» es un bloque aparte, debajo de «Cómo vamos».
  const av = document.getElementById('dash-aviso');
  if (av) av.innerHTML = !dashboardCache.cv2026 || !avisoFallidos ? ''
    : `<div class="alert alert-warn" style="font-size:12px;margin-bottom:10px">⚠ No se pudo cargar todo: algunos números pueden salir en 0. Revise la señal. <button type="button" class="btn btn-ghost btn-sm" style="min-height:40px;margin-top:6px" onclick="initDashboard()">${ico('recargar')} Volver a cargar</button></div>`;
  _focoPintar();
  // 2026: «Tallas por proveedor» y «Para revisar» (vacíos en otras temporadas)
  _tallasPintar();
  _revisarPintar();
  if (r.modo === 'pedido' && esActiva && !dashboardCache.cv2026) setTimeout(cargarListoEmpacar, 0);   // se llena aparte, sin frenar Inicio

  cont.innerHTML = `
    ${dashboardCache.cv2026 ? '' : avisoFallidos}
    <!-- Fila 1: Temporada (solo temporadas con alumnos) -->
    ${banner}

    <!-- Fila 2: 4 KPIs -->
    ${kpis ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:10px">
      ${kpis}
    </div>` : ''}

    ${cuerpo}

    <!-- Stock top -->
    ${verStock && stockTop.length > 0 ? `
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:10px">
        <div style="background:#F5F7FA;padding:8px 12px;font-weight:600"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> Stock disponible (top 10)</div>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#FAFAFA">
              <th style="padding:6px 8px;text-align:left">Prenda</th>
              <th style="padding:6px 8px;text-align:left">Talla</th>
              <th style="padding:6px 8px;text-align:right">Stock</th>
              <th style="padding:6px 8px;text-align:right">Reservado</th>
            </tr>
          </thead>
          <tbody>
            ${stockTop.map(s => `
              <tr style="border-top:1px solid #EEE">
                <td style="padding:4px 8px">${dashEsc(prendaBonita(s.nombre_prenda || s.cod_prenda))}</td>
                <td style="padding:4px 8px;font-family:monospace;font-weight:600">${dashEsc(s.talla_key)}</td>
                <td style="padding:4px 8px;text-align:right;color:var(--azul);font-weight:700">${dashNum(s.stock_actual)}</td>
                <td style="padding:4px 8px;text-align:right;color:#888">${dashNum(s.reservado_empaque)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    ` : ''}

    <!-- (Los accesos rápidos de antes quedaron arriba, en «¿Qué vas a hacer hoy?») -->
    ${dashboardCache.cv2026 ? '' : `${_dashSelectorTemporada(r.temporadas, sel?.id)}
    <div style="text-align:center;margin:10px 0">
      <button class="btn btn-ghost btn-sm" onclick="initDashboard()">${ico('recargar')} Refrescar</button>
    </div>`}
  `;
  _masTemporadasPintar(r.temporadas, sel?.id);
}

// ─── Producción de la temporada (vw_plan_produccion, por prenda) ─────
function dashVerPlan() {
  window._prodHintSub = 'plan';
  if (typeof abrirPestana === 'function') abrirPestana('produccion');
  else if (typeof switchTab === 'function') switchTab('produccion');
  // Por si initProduccion no corrió (pestaña ya abierta o sin el atajo)
  if (window._prodHintSub && typeof switchSubProd === 'function') { window._prodHintSub = null; switchSubProd('plan'); }
}

// «Cómo vamos»: por prenda, una barra con lo que ya está en bodega, lo que
// está en costura y lo que falta empezar. Las tres partes suman el pedido.
const CV_VERDE = '#2E9E5B', CV_AMBAR = '#F0A531', CV_GRIS = '#E3E8EF';
const CV_MORADO = '#6B3FA0';   // lo entregado (mismo color que el paso «Entregar»)
// 2026: si la fila trae «fuera» (lo empacado), va en morado aparte del verde.
function _cvBarra(o, alto) {
  const pct = v => o.pedido > 0 ? (100 * v / o.pedido) : 0;
  const seg = (v, color) => v > 0 ? `<div style="width:${pct(v).toFixed(2)}%;background:${color}"></div>` : '';
  const conEmp = o.fuera != null;
  return `<div style="display:flex;height:${alto}px;border-radius:${alto / 2}px;overflow:hidden;background:${CV_GRIS}">${conEmp ? seg(o.fuera, CV_MORADO) : ''}${seg(conEmp ? o.listo - o.fuera : o.listo, CV_VERDE)}${seg(o.costura, CV_AMBAR)}</div>`;
}
function _cvLeyenda(o) {
  const punto = c => `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin-right:4px"></span>`;
  const parte = (c, n, txt) => n <= 0 ? '' : `<span style="white-space:nowrap;margin-right:10px">${punto(c)}<strong>${dashNum(n)}</strong> ${txt}</span>`;
  const conEmp = o.fuera != null;
  return (conEmp ? parte(CV_MORADO, o.fuera, 'empacadas') : '') + parte(CV_VERDE, conEmp ? o.listo - o.fuera : o.listo, 'en bodega') + parte(CV_AMBAR, o.costura, 'en costura') + parte('#B4BCC8', o.sin, 'sin empezar');
}
// Prendas abiertas (se ve su tabla por talla). Tocar la prenda abre o cierra.
const _cvAbiertas = new Set();
// El desglose por prenda arranca cerrado: arriba queda solo el total y,
// enseguida, los 4 pasos. cvToggle() sin código abre o cierra el desglose.
let _cvPorPrenda = false;
function cvToggle(cod) {
  if (!cod) _cvPorPrenda = !_cvPorPrenda;
  else if (_cvAbiertas.has(cod)) _cvAbiertas.delete(cod); else _cvAbiertas.add(cod);
  _cvRepintar();
}
// Vuelve a pintar «Cómo vamos»: el de 2026 o el de antes.
function _cvRepintar() {
  const r = dashboardCache.resumen || {};
  const cv = document.getElementById('dash-como-vamos');
  if (!cv) return;
  cv.innerHTML = dashboardCache.cv2026
    ? _renderComoVamos2026()
    : (dashboardCache.cvPlazo || '') + _renderComoVamos(r.plan, r.produccionHoy, dashboardCache.cvTot);
}
// Nombre corto de escuela para tablas angostas (sin «Centro Escolar», etc.).
function dashEscuelaCorta(e) {
  const n = String((e && (e.alias || e.nombre)) || '¿?');
  return n.replace(/^(centro escolar|complejo educativo|instituto nacional|c\.\s*e\.|ce)\s+/i, '').trim() || n;
}
// Una prenda abierta: sus escuelas en filas y sus tallas en columnas.
// Sale de las líneas del pedido (ya filtradas por empresa si hay una).
function _cvTablaEscuelas(cod, lineas) {
  const escMap = new Map(((dashboardCache.resumen || {}).escuelas || []).map(e => [e.id, e]));
  const tallas = new Set(), porEsc = new Map(), totT = new Map();
  for (const l of lineas || []) {
    if (l.cod !== cod || !(l.sol > 0)) continue;
    tallas.add(l.talla);
    let o = porEsc.get(l.escuela_id);
    if (!o) { o = { id: l.escuela_id, total: 0, t: new Map() }; porEsc.set(l.escuela_id, o); }
    o.t.set(l.talla, (o.t.get(l.talla) || 0) + l.sol);
    o.total += l.sol;
    totT.set(l.talla, (totT.get(l.talla) || 0) + l.sol);
  }
  if (!porEsc.size) return '';
  const ts = [...tallas].sort(dashOrdenTalla);
  const filas = [...porEsc.values()].sort((a, b) => b.total - a.total);
  const td = 'padding:5px 6px;text-align:right;white-space:nowrap';
  const totGen = filas.reduce((s, o) => s + o.total, 0);
  return `
          <div style="overflow-x:auto;margin-top:8px">
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#FAFBFC;border-radius:8px;overflow:hidden">
            <thead><tr style="font-size:11px;color:#555">
              <th style="padding:6px;text-align:left">Escuela</th>
              ${ts.map(t => `<th style="${td}">${dashEsc(t)}</th>`).join('')}
              ${ts.length > 1 ? `<th style="${td}">Total</th>` : ''}
            </tr></thead>
            <tbody>${filas.map(o => `
              <tr style="border-top:1px solid #ECEFF3">
                <td style="padding:5px 6px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${dashEsc((escMap.get(o.id) || {}).nombre || '')}">${dashEsc(dashEscuelaCorta(escMap.get(o.id)))}</td>
                ${ts.map(t => `<td style="${td}">${o.t.get(t) ? dashNum(o.t.get(t)) : '<span style="color:#C3CAD3">—</span>'}</td>`).join('')}
                ${ts.length > 1 ? `<td style="${td};font-weight:700">${dashNum(o.total)}</td>` : ''}
              </tr>`).join('')}
              <tr style="border-top:2px solid #DDE3EA;font-weight:700">
                <td style="padding:5px 6px">Total</td>
                ${ts.map(t => `<td style="${td}">${dashNum(totT.get(t))}</td>`).join('')}
                ${ts.length > 1 ? `<td style="${td}">${dashNum(totGen)}</td>` : ''}
              </tr>
            </tbody>
          </table>
          </div>`;
}
// Botones Todas · IMIS · JAV · AME (solo si hay más de una empresa).
function _cvFiltroEmpresa() {
  const emps = dashboardCache.empresas || [];
  if (emps.length < 2) return '';
  const b = (val, txt) => `<button type="button" class="btn btn-sm ${(_dashEmpresa || null) === val ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${(_dashEmpresa || null) === val}" onclick="dashElegirEmpresa(${val ? `'${val}'` : 'null'})">${txt}</button>`;
  return `<div class="cv-empresas" style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px 0">${b(null, 'Todas')}${emps.map(e => b(e, dashEsc(e))).join('')}</div>`;
}
// «Cómo vamos» de UNA empresa: lo pedido por sus escuelas, lo empacado y lo
// entregado. Lo de producción (bodega, costura) es del taller entero y se
// muestra aparte, gris, para saber si hay con qué empacar.
function _renderComoVamosEmpresa(plan, lineas) {
  const planIdx = new Map((plan || []).map(f => [f.cod_prenda + '|' + f.talla_2026, f]));
  const porPrenda = new Map();
  const tot = { pedido: 0, emp: 0, ent: 0, pend: 0 };
  for (const l of lineas) {
    let o = porPrenda.get(l.cod);
    if (!o) { o = { cod: l.cod, pedido: 0, emp: 0, ent: 0, pend: 0, tallas: new Map() }; porPrenda.set(l.cod, o); }
    let t = o.tallas.get(l.talla);
    if (!t) { t = { talla: l.talla, pedido: 0, emp: 0, ent: 0, pend: 0 }; o.tallas.set(l.talla, t); }
    for (const [c, v] of [['pedido', l.sol], ['emp', l.emp], ['ent', l.ent], ['pend', l.pend]]) { t[c] += v; o[c] += v; tot[c] += v; }
  }
  const filas = [...porPrenda.values()].sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod));
  const pct = o => o.pedido > 0 ? Math.floor(100 * (o.emp + o.ent) / o.pedido) : 0;
  const barra = (o, alto) => {
    const w = v => o.pedido > 0 ? (100 * v / o.pedido).toFixed(2) : 0;
    return `<div style="display:flex;height:${alto}px;border-radius:${alto / 2}px;overflow:hidden;background:${CV_GRIS}">${o.ent > 0 ? `<div style="width:${w(o.ent)}%;background:${CV_MORADO}"></div>` : ''}${o.emp > 0 ? `<div style="width:${w(o.emp)}%;background:${CV_VERDE}"></div>` : ''}</div>`;
  };
  // Lo que hay en bodega (todo el taller) de las tallas de esta prenda.
  const bodega = o => {
    const ts = [...o.tallas.keys()].sort(dashOrdenTalla).map(t => {
      const f = planIdx.get(o.cod + '|' + t);
      return [t, f ? Math.max(0, (Number(f.pedido) || 0) - (Number(f.falta_hacer) || 0)) : 0];
    });
    return `<div style="font-size:11px;color:#8A94A3;margin-top:6px">En bodega del taller (para las 3): ${ts.map(([t, n]) => `${dashEsc(t)} <strong>${dashNum(n)}</strong>`).join(' · ')}</div>`;
  };
  return `
      <div class="card tj">
        <div class="tj-cab">
          <span class="tj-ico tj-verde">${ico('avance')}</span>
          <h2>Cómo vamos · ${dashEsc(_dashEmpresa)}</h2>
          <button type="button" class="tj-accion redondo" onclick="initDashboard()" title="Volver a cargar los números" aria-label="Volver a cargar los números">${ico('recargar')}</button>
        </div>
        ${_cvFiltroEmpresa()}
        <div class="cv">
          <div class="cv-top">
            <div class="cv-pct">${pct(tot)}<small>%</small><span>empacado o entregado</span></div>
            <div class="cv-total"><strong>${dashNum(tot.pedido)}</strong>piezas<span class="solo-asistencia"> pedidas a ${dashEsc(_dashEmpresa)}</span></div>
          </div>
          ${barra(tot, 14)}
          <div class="cv-nums">
            <div style="--p:${CV_VERDE}"><b>${dashNum(tot.emp)}</b><small>Empacado</small></div>
            <div style="--p:${CV_MORADO}"><b>${dashNum(tot.ent)}</b><small>Entregado</small></div>
            <div style="--p:#B9C2CD"><b>${dashNum(tot.pend)}</b><small>Falta</small></div>
          </div>
        </div>
        <div class="solo-asistencia" style="padding:0 12px 6px;font-size:12px;color:#666">Toque una prenda para ver sus escuelas. Lo que se corta y se cose es del taller entero: la bodega sirve para todas las empresas.</div>
        <button type="button" class="cv-ver${_cvPorPrenda ? ' abierta' : ''}" aria-expanded="${_cvPorPrenda}" onclick="cvToggle()">
          <span>Detalle<span class="solo-asistencia" style="font-weight:400"> por prenda y talla</span></span>${ico('ir')}
        </button>
        ${!_cvPorPrenda ? '' : filas.map(o => `
        <div class="cv-prenda" role="button" tabindex="0" aria-expanded="${_cvAbiertas.has(o.cod)}" onclick="cvToggle('${o.cod}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();cvToggle('${o.cod}')}" style="padding:9px 12px;border-bottom:1px solid #F0F0F0;cursor:pointer">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px">
            <span style="font-weight:600;font-size:14px"><span class="fl-flecha${_cvAbiertas.has(o.cod) ? ' abierta' : ''}">${ico('ir')}</span>${dashEsc(dashPrendaNombre(o.cod))}</span>
            <span style="white-space:nowrap"><strong style="font-size:18px">${dashNum(o.pedido)}</strong> <small style="color:#888">piezas</small></span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px">${[...o.tallas.values()].sort((a, b) => dashOrdenTalla(a.talla, b.talla)).map(t => `
            <span style="display:inline-flex;align-items:baseline;gap:5px;padding:3px 9px;border:1px solid #DDE3EA;border-radius:8px;background:#F7F9FB;font-size:12px"><span style="color:#667">${dashEsc(t.talla)}</span><strong style="font-size:14px">${dashNum(t.pedido)}</strong>${t.emp + t.ent > 0 ? `<small style="color:${CV_VERDE}">· ${dashNum(t.emp + t.ent)} listas</small>` : ''}</span>`).join('')}
          </div>
          ${barra(o, 6)}
          ${_cvAbiertas.has(o.cod) ? _cvTablaEscuelas(o.cod, lineas) + bodega(o) : ''}
        </div>`).join('')}
        ${_cvTela()}
      </div>`;
}
// ─── Tela entregada por el MINED (rollos de `tela_rollo`) ────────────
// Un renglón al pie de «Cómo vamos»: yardas entregadas. Al tocarlo: por
// color (entregada y lo que queda en rollo) y por escuela. Respeta la
// empresa elegida (la escuela del rollo dice de qué empresa es).
const TELA_COLORES = [['AZUL', 'Azul', '#1F4E79'], ['BLANCA', 'Blanca', '#FFFFFF'], ['BEIGE', 'Beige', '#D4C59E'], ['CELESTE', 'Celeste', '#8EC5E8']];
let _cvTelaAbierta = false;
function cvTelaToggle() {
  _cvTelaAbierta = !_cvTelaAbierta;
  _cvRepintar();
}
function _cvTela() {
  const r = dashboardCache.resumen || {};
  const empEsc = dashboardCache.empEsc || new Map();
  // 2026: Inicio es del taller entero; por proveedor y por escuela está en Contratos → Tela.
  const emp2026 = !!dashboardCache.cv2026;
  const emp = emp2026 ? null : _dashEmpresa;
  const rollos = (r.tela || []).filter(x => !emp || empEsc.get(x.escuela_id) === emp);
  if (!rollos.length) return '';
  const cero = () => ({ ent: 0, queda: 0 });
  const tot = cero(), porColor = new Map(), porEsc = new Map();
  for (const x of rollos) {
    const col = String(x.color || '').toUpperCase(), ent = Number(x.yardas) || 0, queda = Number(x.yardas_disponibles) || 0;
    tot.ent += ent; tot.queda += queda;
    if (!porColor.has(col)) porColor.set(col, cero());
    porColor.get(col).ent += ent; porColor.get(col).queda += queda;
    let e = porEsc.get(x.escuela_id);
    if (!e) { e = { id: x.escuela_id, ent: 0, c: new Map() }; porEsc.set(x.escuela_id, e); }
    e.ent += ent; e.c.set(col, (e.c.get(col) || 0) + ent);
  }
  const yd = n => dashNum(Math.round(n));
  const boton = `
        <button type="button" class="cv-ver${_cvTelaAbierta ? ' abierta' : ''}" aria-expanded="${_cvTelaAbierta}" onclick="cvTelaToggle()">
          <span>Tela <strong style="color:var(--tinta,#222)">${yd(tot.ent)} yd</strong> <span style="font-weight:400;color:#667">· gastada ${yd(tot.ent - tot.queda)}</span><span class="solo-asistencia" style="font-weight:400"> · lo que dio el MINED y lo que ya se tendió</span></span>${ico('ir')}
        </button>`;
  if (!_cvTelaAbierta) return boton;
  const colores = TELA_COLORES.filter(([k]) => porColor.has(k));
  const punto = hex => `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${hex};border:1px solid #B9C2CD;margin-right:5px"></span>`;
  const escMap = new Map((r.escuelas || []).map(e => [e.id, e]));
  const filas = [...porEsc.values()].sort((a, b) => b.ent - a.ent);
  const td = 'padding:5px 4px;text-align:right;white-space:nowrap';
  // Tendidos hechos desde que se retiró la tela (son del taller entero).
  const desde = rollos.reduce((m, x) => x.fecha_retiro && (!m || x.fecha_retiro < m) ? x.fecha_retiro : m, null);
  const tend = (r.tendidos || []).filter(t => desde && t.fecha >= desde && t.yd > 0);
  const totTend = tend.reduce((s, t) => s + t.yd, 0);
  const tendidosHtml = !tend.length ? '' : `
          <div style="font-size:11px;color:#667;font-weight:600;margin-top:10px">Gastada por tendido${emp ? ' (todo el taller)' : ''}</div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#FAFBFC;border-radius:8px;overflow:hidden;margin-top:4px">
            <tbody>${tend.map(t => `
              <tr style="border-top:1px solid #ECEFF3">
                <td style="padding:5px 6px">${dashEsc(t.codigo_corte || t.letra_corte || t.fecha)}</td>
                <td style="${td};color:#778">${dashNum(t.telas)} telas</td>
                <td style="${td};font-weight:700">${yd(t.yd)} yd</td>
              </tr>`).join('')}
              <tr style="border-top:2px solid #DDE3EA;font-weight:700">
                <td style="padding:5px 6px" colspan="2">Total</td>
                <td style="${td}">${yd(totTend)} yd</td>
              </tr>
            </tbody>
          </table>`;
  return boton + `
        <div style="padding:10px 12px 12px">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px">${colores.map(([k, nom, hex]) => `
            <div style="background:#F6F8FB;border-radius:12px;padding:9px 10px">
              <small style="display:block;font-size:11.5px;color:#556">${punto(hex)}${nom}</small>
              <b style="display:block;font-size:18px">${yd(porColor.get(k).ent)} <small style="font-size:11px;font-weight:400;color:#778">yd</small></b>
              <small style="display:block;font-size:11px;color:#778">gastada <strong style="color:#B7791F">${yd(porColor.get(k).ent - porColor.get(k).queda)}</strong> · quedan ${yd(porColor.get(k).queda)}</small>
            </div>`).join('')}
          </div>
          <div style="font-size:12px;color:#556;margin-top:8px">Entregada <strong>${yd(tot.ent)}</strong> · gastada <strong style="color:#B7791F">${yd(tot.ent - tot.queda)}</strong> · quedan <strong>${yd(tot.queda)}</strong> yd</div>
          ${tendidosHtml}
          ${emp2026 ? `<button type="button" class="cv-a-contratos" onclick="contratosIr('tela')">Por proveedor y por escuela: Contratos › Tela</button>` : ''}
          <div class="oculto-2026" style="font-size:11px;color:#667;font-weight:600;margin-top:10px">Entregada por escuela</div>
          <div class="oculto-2026" style="overflow-x:auto;margin-top:8px">
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#FAFBFC;border-radius:8px;overflow:hidden">
            <thead><tr style="font-size:11px;color:#555">
              <th style="padding:6px;text-align:left">Escuela</th>
              ${colores.map(([, nom]) => `<th style="${td}">${nom}</th>`).join('')}
              <th style="${td}">Total</th>
            </tr></thead>
            <tbody>${filas.map(e => `
              <tr style="border-top:1px solid #ECEFF3">
                <td style="padding:5px 6px;max-width:104px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${dashEsc((escMap.get(e.id) || {}).nombre || '')}">${dashEsc(dashEscuelaCorta(escMap.get(e.id)))}${!_dashEmpresa && empEsc.get(e.id) ? ` <small style="color:#8A94A3">${dashEsc(empEsc.get(e.id))}</small>` : ''}</td>
                ${colores.map(([k]) => `<td style="${td}">${e.c.get(k) ? yd(e.c.get(k)) : '<span style="color:#C3CAD3">—</span>'}</td>`).join('')}
                <td style="${td};font-weight:700">${yd(e.ent)}</td>
              </tr>`).join('')}
              <tr style="border-top:2px solid #DDE3EA;font-weight:700">
                <td style="padding:5px 6px">Total</td>
                ${colores.map(([k]) => `<td style="${td}">${yd(porColor.get(k).ent)}</td>`).join('')}
                <td style="${td}">${yd(tot.ent)}</td>
              </tr>
            </tbody>
          </table>
          </div>
        </div>`;
}
// ─── Cuenta de tela por lista (v3.75) · se muestra en Contratos › Tela ──
// APARTE de lo real (rollos y tendidos): es una cuenta en papel. Tela
// entregada a cada lista (contrato_escuela) contra la tela que ya llevan
// gastada las prendas hechas o cortadas, al gasto por prenda de la solicitud
// de tela. Primero gasta lo empacado de cada lista; después lo demás ya
// cortado, a lista 1, luego lista 2 y luego «después», donde quepa.
// No toca rollos, tendidos ni bodega.
const CTELA_LISTAS = [['JAV', 'Lista 1'], ['AME', 'Lista 2'], ['IMIS', 'Después']];
const CTELA_COLOR = { CC: 'CELESTE', C: 'BLANCA', B: 'BLANCA', FB: 'BEIGE', PB: 'BEIGE', P: 'AZUL', F: 'AZUL', S: 'AZUL', FCE: 'AZUL' };
const CTELA_ORDEN = ['P', 'F', 'S', 'FCE', 'C', 'PB', 'FB', 'CC'];
const CTELA_GASTO = (() => {
  const cam = { 6: .75, 8: 1, 10: 1, 12: 1.25, 14: 1.25, 16: 1.5, 20: 1.5 }, fal = { 8: 1, 10: 1, 12: 1, 14: 1.25, 16: 1.5, 20: 1.75 },
    pan = { 8: 1, 10: 1.25, 12: 1.5, 14: 1.5, 16: 1.5, 20: 1.75 };
  return { C: cam, CC: cam, B: { ...cam, 16: 1.25 }, F: fal, FB: fal, P: pan, PB: pan, S: { 6: .75, 8: .75, 10: 1 }, FCE: { 6: .6, 8: .6, 10: .6 } };
})();
// r = { pedido, empEsc, telaPapel, plan, etqCuenta, etqPrendas, proveedores }
function _cvTelaCuentaCalc(r) {
  r = r || {};
  const empEsc = r.empEsc || new Map(), pedido = r.pedido || [];
  if (!pedido.length || !(r.telaPapel || []).length || !(r.plan || []).length) return null;
  const L = CTELA_LISTAS.map(l => l[0]), nL = L.length;
  // Tela entregada a cada lista, por color
  const ent = L.map(() => ({ AZUL: 0, BLANCA: 0, BEIGE: 0, CELESTE: 0 }));
  for (const x of r.telaPapel) {
    const i = L.indexOf(empEsc.get(x.escuela_id));
    if (i < 0) continue;
    ent[i].CELESTE += Number(x.tela_celeste_yd) || 0; ent[i].BLANCA += Number(x.tela_blanca_yd) || 0;
    ent[i].AZUL += Number(x.tela_azul_yd) || 0; ent[i].BEIGE += Number(x.tela_beige_yd) || 0;
  }
  // Pedido y gasto de cada lista por prenda y talla (la blusa va con la camisa)
  const ped = new Map();   // 'C|16' → [{n, yd} por lista]
  for (const p of pedido) {
    const i = L.indexOf(empEsc.get(p.escuela_id)), cod = p.cod_prenda, t = Number(String(p.talla_key || '').slice(String(cod || '').length));
    const g = (CTELA_GASTO[cod] || {})[t], n = Number(p.cantidad_solicitada) || 0;
    if (i < 0 || !g || !n) continue;
    const k = (cod === 'B' ? 'C' : cod) + '|' + t;
    if (!ped.has(k)) ped.set(k, L.map(() => ({ n: 0, yd: 0, a: 0 })));
    ped.get(k)[i].n += n; ped.get(k)[i].yd += n * g;
  }
  const queda = ent.map(e => ({ ...e })), gast = L.map(() => ({ AZUL: 0, BLANCA: 0, BEIGE: 0, CELESTE: 0 })), fuera = L.map(() => ({ AZUL: 0, BLANCA: 0, BEIGE: 0, CELESTE: 0 }));
  const poner = (k, i, cant, forzar) => {   // asigna a la lista i lo que quepa en su tela; devuelve lo que no entró
    const o = ped.get(k)[i], col = CTELA_COLOR[k.split('|')[0]];
    if (!o.n) return cant;
    const u = o.yd / o.n;
    const n = Math.max(0, Math.min(cant, o.n - o.a, Math.floor((queda[i][col] + 0.5) / u + 1e-6)));
    o.a += n; queda[i][col] -= n * u; gast[i][col] += n * u; cant -= n;
    if (forzar && cant > 0) { const m = Math.min(cant, o.n - o.a); o.a += m; fuera[i][col] += m * u; cant -= m; }
    return cant;
  };
  // 1) lo empacado de cada lista (etiquetas impresas × 2)
  const codProv = new Map((r.proveedores || []).map(p => [p.id, EMPRESA_CORTA[p.codigo] || p.codigo]));
  const codPrenda = new Map();
  for (const x of r.etqPrendas || []) if (!codPrenda.has(x.prenda + '|' + x.color)) codPrenda.set(x.prenda + '|' + x.color, x.cod_prenda);
  const empK = new Map();
  for (const f of r.etqCuenta || []) {
    const i = L.indexOf(codProv.get(f.proveedor_id)), cod = codPrenda.get(f.prenda + '|' + f.color);
    const k = cod + '|' + Number(String(f.talla).slice(1)), e = _tpEmp(f);
    if (i < 0 || !cod || !e || !ped.has(k)) continue;
    poner(k, i, Math.min(e, ped.get(k)[i].n), true);
    empK.set(k, (empK.get(k) || 0) + e);
  }
  // 2) lo demás que ya está cortado o hecho: a la lista donde quepa
  const hecho = new Map((r.plan || []).map(f => [f.cod_prenda + '|' + Number(String(f.talla_2026).slice(1)), Math.max(0, (Number(f.pedido) || 0) - (Number(f.falta_iniciar) || 0))]));
  const claves = [...ped.keys()].sort((a, b) => {
    const [pa, ta] = a.split('|'), [pb, tb] = b.split('|');
    return CTELA_ORDEN.indexOf(pa) - CTELA_ORDEN.indexOf(pb) || ta - tb;
  });
  for (const k of claves) {
    let cort = Math.max(0, (hecho.get(k) || 0) - (empK.get(k) || 0));
    for (let i = 0; i < nL && cort > 0; i++) cort = poner(k, i, cort, false);
    for (let i = 0; i < nL && cort > 0; i++) {   // ya cortado que no cabe en la tela de ninguna lista
      const o = ped.get(k)[i], m = Math.min(cort, o.n - o.a);
      if (m > 0) { o.a += m; fuera[i][CTELA_COLOR[k.split('|')[0]]] += m * (o.yd / o.n); cort -= m; }
    }
  }
  return { ent, gast, fuera };
}
function _cvTallas(o) {
  const td = 'padding:5px 6px;text-align:right';
  const filas = o.tallas.slice().sort((a, b) => dashOrdenTalla(a.talla, b.talla));
  const conEmp = o.fuera != null;   // 2026: lo empacado (etiqueta impresa) aparte
  return `
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px;background:#FAFBFC;border-radius:8px;overflow:hidden">
            <thead><tr style="font-size:11px;color:#555">
              <th style="padding:6px;text-align:left">Talla</th>
              <th style="${td}">Pedido</th>
              ${conEmp ? `<th style="${td};color:${CV_MORADO}">Empac.</th>` : ''}
              <th style="${td};color:${CV_VERDE}">En bodega</th>
              <th style="${td};color:#B7791F">En costura</th>
              <th style="${td}">Sin empezar</th>
            </tr></thead>
            <tbody>${filas.map(t => `
              <tr style="border-top:1px solid #ECEFF3">
                <td style="padding:5px 6px;font-weight:700">${dashEsc(t.talla)}</td>
                <td style="${td}">${dashNum(t.pedido)}</td>
                ${conEmp ? `<td style="${td}">${dashNum(t.fuera)}</td>` : ''}
                <td style="${td}">${dashNum(conEmp ? t.listo - t.fuera : t.listo)}</td>
                <td style="${td}">${t.costura > 0
                  ? `<a href="#" onclick="event.stopPropagation();cvVerBultos('${o.cod}','${dashEsc(t.talla)}');return false" title="Ver los bultos de esta talla" style="color:#B7791F;font-weight:700;text-decoration:underline">${dashNum(t.costura)}</a>`
                  : dashNum(t.costura)}</td>
                <td style="${td};font-weight:${t.sin > 0 ? 700 : 400}">${dashNum(t.sin)}</td>
              </tr>`).join('')}</tbody>
          </table>`;
}
// Tocar el número «En costura» de una talla abre la lista de bultos de
// «Terminar» (Producción) ya filtrada por esa prenda y esa talla.
function cvVerBultos(cod, talla) {
  window._prodHintTalla = { cod, talla };
  window._prodHintSub = 'dashboard';
  (typeof abrirPestana === 'function' ? abrirPestana : switchTab)('produccion');
  document.body.classList.add('modo-paso');
}
// ─── Plazo: días que faltan y cómo deberíamos ir ─────────────────────
// «Llevamos» = prendas equivalentes: cada operación anotada en un bulto suma
// según su tiempo, aunque la prenda no esté terminada. Días de trabajo: lunes a sábado.
function _plazoFecha(v) {
  const s = String(Math.round(Number(v) || 0));
  return s.length === 8 ? new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) : null;
}
function _plazoDias(a, b) {
  let n = 0;
  const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  while (d <= b) { if (d.getDay() !== 0) n++; d.setDate(d.getDate() + 1); }
  return n;
}
function _plazoIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// Minutos de trabajo de cada prenda (suma de sus pasos; un paso vale lo que suman sus operaciones de detalle).
function _plazoMinutos(ops) {
  const m = {};
  const lista = ops || [];
  for (const p of lista.filter(o => o.activo)) {
    const det = lista.filter(d => d.detalle && d.paso_id === p.id);
    const peso = det.length ? det.reduce((t, d) => t + (Number(d.tiempo_estandar_min) || 0), 0) : (Number(p.tiempo_estandar_min) || 0);
    m[p.cod_prenda] = (m[p.cod_prenda] || 0) + peso;
  }
  for (const k of Object.keys(m)) if (!(m[k] > 0)) delete m[k];
  return m;
}
function _plazoCalculo(plan, avance, diario, cfg, ahora, planchado, ops) {
  const c = {};
  (cfg || []).forEach(x => { c[x.clave] = _plazoFecha(x.valor); });
  if (!c.fecha_inicio || !c.fecha_entrega || !plan || !plan.length) return null;
  const inicioIso = _plazoIso(c.fecha_inicio);
  // Cada prenda pesa según su tiempo. Si una no tiene tiempos, se le pone el promedio de las que sí.
  const min = _plazoMinutos(ops);
  const conocidos = Object.values(min);
  const porTiempo = conocidos.length > 0;
  const prom = porTiempo ? conocidos.reduce((t, v) => t + v, 0) / conocidos.length : 1;
  const mp = cod => porTiempo ? (min[cod] || prom) : 1;
  const porPrenda = new Map();
  const de = cod => { let o = porPrenda.get(cod); if (!o) { o = { cod, falta: 0, listas: 0, enProceso: 0, min: mp(cod), sinTiempo: porTiempo && !min[cod] }; porPrenda.set(cod, o); } return o; };
  for (const f of plan) de(f.cod_prenda).falta += Number(f.falta_hacer) || 0;
  for (const b of (avance || [])) {
    const cant = Number(b.cantidad) || 0;
    if (b.estado_manual === 'terminado') { if ((b.fecha_terminado || '') >= inicioIso) de(b.cod_prenda).listas += cant; }
    else de(b.cod_prenda).enProceso += cant * (Number(b.fraccion) || 0);
  }
  // Planchado que entró a bodega sin bulto (por talla): terminado dentro del plazo.
  const plancha = (planchado || []).filter(x => (x.fecha || '') >= inicioIso)
    .map(x => ({ fecha: x.fecha, cod: x.cod_prenda === 'B' ? 'C' : x.cod_prenda, cant: Number(x.cantidad) || 0, bulto: !!x.produccion_bulto_id }));
  const plan2 = plancha.filter(x => !x.bulto);
  for (const x of plan2) de(x.cod).listas += x.cant;
  const filas = [...porPrenda.values()].filter(o => o.falta > 0 || o.listas > 0 || o.enProceso > 0);
  const suma = f => filas.reduce((t, o) => t + f(o), 0);
  const falta = suma(o => o.falta), listas = suma(o => o.listas), enProceso = suma(o => o.enProceso);
  const objetivo = falta + listas;           // prendas que había que hacer en el plazo
  // Lo mismo, en minutos de trabajo
  const objetivoMin = suma(o => (o.falta + o.listas) * o.min);
  const llevamosMin = suma(o => (o.listas + o.enProceso) * o.min);
  const listasMin = suma(o => o.listas * o.min);
  // Hoy cuenta como día de trabajo hasta las 5 p. m.
  const desde = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + (ahora.getHours() >= 17 ? 1 : 0));
  const quedan = _plazoDias(desde, c.fecha_entrega);
  const total = _plazoDias(c.fecha_inicio, c.fecha_entrega);
  const deberiamosMin = total > 0 ? objetivoMin * (total - quedan) / total : 0;
  const hoyIso = _plazoIso(ahora);
  const h7Iso = _plazoIso(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 6));
  // «Hoy van» y ritmo: todo lo que entró a bodega ese día, con bulto o sin bulto (v3.101)
  const eq = (diario || []).map(x => ({ fecha: x.fecha, cod: x.cod_prenda, cant: Number(x.prendas_equiv) || 0 })).concat(plancha);
  const hoyVan = eq.filter(x => x.fecha === hoyIso).reduce((t, x) => t + x.cant, 0);
  // Ritmo: lo de los últimos 7 días, entre sus 6 días de trabajo
  const sem = eq.filter(x => x.fecha >= h7Iso && x.fecha <= hoyIso);
  const ritmo = sem.reduce((t, x) => t + x.cant, 0) / 6;
  const ritmoMin = sem.reduce((t, x) => t + x.cant * mp(x.cod), 0) / 6;
  const restaMin = Math.max(0, objetivoMin - llevamosMin);
  let termina = null;
  if (ritmoMin > 0) {
    let n = Math.ceil(restaMin / ritmoMin);
    if (n <= 3000) {
      termina = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() - 1);
      while (n > 0) { termina.setDate(termina.getDate() + 1); if (termina.getDay() !== 0) n--; }
    }
  }
  const pc = v => objetivoMin > 0 ? 100 * v / objetivoMin : 0;
  const porDia = total > 0 ? objetivoMin / total : 0;      // trabajo que tocaba por día
  return { entrega: c.fecha_entrega, quedan, total, objetivo, listas, enProceso, porTiempo,
    pctDeberiamos: pc(deberiamosMin), pctLlevamos: pc(llevamosMin), pctListas: pc(listasMin),
    atrasoDias: porDia > 0 ? (deberiamosMin - llevamosMin) / porDia : 0,
    metaMin: quedan > 0 ? restaMin / quedan : restaMin, hoyVan, ritmo, ritmoMin, termina, filas };
}
function _renderPlazo(plan, avance, diario, cfg, ahora, planchado, ops) {
  const x = _plazoPartes(plan, avance, diario, cfg, ahora, planchado, ops);
  return x ? `
    <div class="card" style="padding:12px;margin-bottom:10px">${x.cab}${x.cuerpo}
    </div>` : '';
}
// El cuadro del plazo en dos partes: cab (entrega y días que faltan) y cuerpo
// (deberíamos / llevamos / atraso, meta, ritmo y «Por prenda»). En 2026 las
// dos van dentro de «Cómo vamos».
function _plazoPartes(plan, avance, diario, cfg, ahora, planchado, ops) {
  const p = _plazoCalculo(plan, avance, diario, cfg, ahora, planchado, ops);
  if (!p) return null;
  const n = v => dashNum(Math.round(v));
  const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const fecha = d => `${d.getDate()} de ${meses[d.getMonth()]}`;
  const lim = v => Math.max(0, Math.min(100, v));
  const pct = v => (v > 0 && v < 10 ? (Math.round(v * 10) / 10).toLocaleString('es-SV') : String(Math.round(v))) + ' %';
  const atrasado = p.atrasoDias > 0.5;
  const tarde = p.termina && p.termina > p.entrega;
  const caja = (t, v, color) => `<div style="flex:1;min-width:0;text-align:center"><div style="font-size:12px;color:#6B7280">${t}</div><div style="font-size:24px;font-weight:700;color:${color}">${v}</div></div>`;
  // Un mismo trabajo, dicho en prendas de cada tipo (pantalón, falda, camisa)
  const ej = ['P', 'F', 'C'].map(cod => p.filas.find(o => o.cod === cod)).filter(Boolean);
  const enPrendas = m => p.porTiempo && ej.length
    ? ej.map(o => `${n(m / o.min)} de ${dashEsc(dashPrendaNombre(o.cod)).toLowerCase()}`).join(', o ') : '';
  const horas = m => `${n(m / 60)} horas de costura`;
  const metaTxt = p.porTiempo
    ? `Meta de cada día: <strong>${horas(p.metaMin)}</strong><div style="font-size:12px;color:#6B7280">Es como hacer ${enPrendas(p.metaMin)}.</div>`
    : `Meta de cada día: <strong>${n(p.metaMin)} prendas</strong>`;
  const ritmoTxt = p.ritmoMin > 0
    ? `Ritmo de la semana: <strong>${n(p.ritmo)} prendas por día</strong>${p.porTiempo ? ` (${horas(p.ritmoMin)})` : ''}. ` + (p.termina
        ? `A ese ritmo se termina el <strong style="color:${tarde ? '#B91C1C' : '#166534'}">${fecha(p.termina)}${p.termina.getFullYear() !== p.entrega.getFullYear() ? ' de ' + p.termina.getFullYear() : ''}</strong>.`
        : 'A ese ritmo no se termina.')
    : 'Ritmo de la semana: todavía no hay trabajo anotado.';
  const sinT = p.filas.some(o => o.sinTiempo);
  const cab = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap">
        <strong style="font-size:16px">Entrega: ${fecha(p.entrega)}</strong>
        <span style="font-size:15px;font-weight:700;color:${p.quedan <= 6 ? '#B91C1C' : '#111'}">Faltan ${p.quedan} días de trabajo</span>
      </div>`;
  const cuerpo = `
      <div style="display:flex;gap:6px;margin-top:10px">
        ${caja('Deberíamos llevar', pct(p.pctDeberiamos), '#111')}
        ${caja('Llevamos', pct(p.pctLlevamos), '#2563EB')}
        ${caja(atrasado ? 'Atraso' : 'Adelanto', n(Math.abs(p.atrasoDias)) + ' días', atrasado ? '#B91C1C' : '#166534')}
      </div>
      <div style="position:relative;height:14px;background:#E5E7EB;border-radius:7px;margin-top:10px">
        <div style="position:absolute;left:0;top:0;bottom:0;width:${lim(p.pctLlevamos)}%;background:#2563EB;border-radius:7px"></div>
        <div style="position:absolute;left:0;top:0;bottom:0;width:${lim(p.pctListas)}%;background:#16A34A;border-radius:7px"></div>
        <div title="Deberíamos ir aquí" style="position:absolute;top:-4px;bottom:-4px;left:${lim(p.pctDeberiamos)}%;width:3px;background:#111"></div>
      </div>
      <div style="font-size:11px;color:#6B7280;margin-top:4px">De ${n(p.objetivo)} prendas por hacer · <span style="color:#16A34A">■</span> listas ${n(p.listas)} · <span style="color:#2563EB">■</span> avance en bultos ${n(p.enProceso)} · <span style="color:#111">▌</span> donde deberíamos ir</div>
      <div style="margin-top:10px;padding-top:8px;border-top:1px solid #E5E7EB;font-size:14px">
        ${metaTxt}
        <div style="margin-top:4px">Hoy van: <strong>${n(p.hoyVan)} prendas</strong></div>
        <div style="margin-top:4px">${ritmoTxt}</div>
      </div>
      <details style="margin-top:8px">
        <summary style="cursor:pointer;font-size:13px;color:#374151">Por prenda</summary>
        <table style="width:100%;font-size:13px;margin-top:6px;border-collapse:collapse">
          <tr style="color:#6B7280;text-align:right"><th style="text-align:left;font-weight:400">Prenda</th>${p.porTiempo ? '<th style="font-weight:400">Min c/u</th>' : ''}<th style="font-weight:400">Falta hacer</th><th style="font-weight:400">Listas</th><th style="font-weight:400">En bultos</th></tr>
          ${p.filas.sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod)).map(o => `<tr style="text-align:right;border-top:1px solid #F3F4F6"><td style="text-align:left;padding:4px 0">${dashEsc(dashPrendaNombre(o.cod))}</td>${p.porTiempo ? `<td>${(Math.round(o.min * 10) / 10).toLocaleString('es-SV')}${o.sinTiempo ? '*' : ''}</td>` : ''}<td>${n(o.falta)}</td><td>${n(o.listas)}</td><td>${n(o.enProceso)}</td></tr>`).join('')}
        </table>
        <div style="font-size:11px;color:#6B7280;margin-top:6px">${p.porTiempo ? 'Los porcentajes, el atraso y la fecha se calculan por tiempo de costura: cada prenda pesa según sus minutos (un pantalón pesa más que una camisa). ' : ''}«En bultos» son prendas equivalentes: cada operación anotada suma según su tiempo, aunque la prenda no esté terminada.${sinT ? ' * Sin tiempos cargados: se usó el promedio.' : ''}</div>
      </details>`;
  return { cab, cuerpo };
}

function _renderComoVamos(plan, prod, totEmp) {
  if (_dashEmpresa) return _renderComoVamosEmpresa(plan, dashboardCache.cvLineas || []);
  if (!plan || plan.length === 0) return '';
  const porPrenda = new Map();
  const tot = { pedido: 0, listo: 0, costura: 0, sin: 0 };
  let fuera = 0;   // de lo listo, lo que ya salió de bodega: empacado o entregado
  for (const f of plan) {
    fuera += Number(f.fuera) || 0;
    let o = porPrenda.get(f.cod_prenda);
    if (!o) { o = { cod: f.cod_prenda, pedido: 0, listo: 0, costura: 0, sin: 0, tallas: [] }; porPrenda.set(f.cod_prenda, o); }
    const pedido = Number(f.pedido) || 0, falta = Number(f.falta_hacer) || 0;
    const v = {
      pedido,
      listo: Math.max(0, pedido - falta),                       // ya en bodega y sirve
      costura: Math.min(Number(f.en_proceso) || 0, falta),      // cortado o cosiéndose (sin pasarse de lo que falta)
      sin: Number(f.falta_iniciar) || 0,                        // ni cortado
    };
    for (const c of Object.keys(tot)) { o[c] += v[c]; tot[c] += v[c]; }
    o.tallas.push({ talla: f.talla_2026, ...v });
  }
  const filas = [...porPrenda.values()].sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod));
  const pctListo = o => o.pedido > 0 ? Math.floor(100 * o.listo / o.pedido) : 0;
  // Lo que va en proceso, contado como prendas terminadas (cada bulto vale según su avance),
  // sin pasarse de lo que le falta a cada prenda.
  const eqPrenda = new Map();
  for (const b of (dashboardCache.cvAvance || [])) {
    if (b.estado_manual === 'terminado') continue;
    eqPrenda.set(b.cod_prenda, (eqPrenda.get(b.cod_prenda) || 0) + (Number(b.cantidad) || 0) * (Number(b.fraccion) || 0));
  }
  let enProcEq = 0;
  for (const o of filas) enProcEq += Math.min(eqPrenda.get(o.cod) || 0, Math.max(0, o.pedido - o.listo));
  const pctConProceso = tot.pedido > 0 ? Math.floor(100 * (tot.listo + enProcEq) / tot.pedido) : 0;
  const p = prod || {};
  return `
      <div class="card tj">
        <div class="tj-cab">
          <span class="tj-ico tj-verde">${ico('avance')}</span>
          <h2>Cómo vamos</h2>
          <button type="button" class="tj-accion redondo" onclick="initDashboard()" title="Volver a cargar los números" aria-label="Volver a cargar los números">${ico('recargar')}</button>
        </div>
        ${_cvFiltroEmpresa()}
        <div class="cv">
          <div class="cv-top">
            <div class="cv-pct">${pctListo(tot)}<small>%</small><span>${fuera > 0 ? 'listas' : 'en bodega'}</span></div>
            <div class="cv-total"><strong>${dashNum(tot.pedido)}</strong>piezas<span class="solo-asistencia"> pedidas en la temporada</span></div>
          </div>
          ${enProcEq >= 1 ? `<div style="font-size:14px;margin:2px 0 8px">Con lo que va en proceso: <strong style="color:#2563EB">${pctConProceso} %</strong> <span style="font-size:12px;color:#6B7280">(los bultos a medias valen como ${dashNum(Math.round(enProcEq))} prendas terminadas)</span></div>` : ''}
          ${_cvBarra(tot, 14)}
          <div class="cv-nums">
            <div style="--p:${CV_VERDE}"><b>${dashNum(tot.listo)}</b><small>${fuera > 0 ? 'Listas' : 'En bodega'}</small></div>
            <div style="--p:${CV_AMBAR}"><b>${dashNum(tot.costura)}</b><small>En costura</small></div>
            <div style="--p:#B9C2CD"><b>${dashNum(tot.sin)}</b><small>Sin empezar</small></div>
          </div>
          ${fuera > 0 ? `<div style="font-size:12px;color:#556;margin-top:6px">De las listas, <strong>${dashNum(fuera)}</strong> ya están empacadas o entregadas y <strong>${dashNum(Math.max(0, tot.listo - fuera))}</strong> siguen en bodega.</div>` : ''}
        </div>
        <button type="button" class="cv-ver${_cvPorPrenda ? ' abierta' : ''}" aria-expanded="${_cvPorPrenda}" onclick="cvToggle()">
          <span>Detalle<span class="solo-asistencia" style="font-weight:400"> por prenda y talla (toque una prenda para ver sus tallas)</span></span>${ico('ir')}
        </button>
        ${!_cvPorPrenda ? '' : `
        <div style="padding:8px 12px;border-bottom:1px solid #F0F0F0;font-size:12px;color:#555">
          Hoy <strong>${dashNum(p.piezas)}</strong> · 7 días <strong>${dashNum(p.piezas7)}</strong>${totEmp ? ` · Empacado <strong>${dashNum(totEmp.emp)}</strong> · Entregado <strong>${dashNum(totEmp.ent)}</strong>` : ''}
        </div>` + filas.map(o => `
        <div class="cv-prenda" role="button" tabindex="0" aria-expanded="${_cvAbiertas.has(o.cod)}" onclick="cvToggle('${o.cod}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();cvToggle('${o.cod}')}" style="padding:9px 12px;border-bottom:1px solid #F0F0F0;cursor:pointer">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:4px">
            <span style="font-weight:600;font-size:13px"><span class="fl-flecha${_cvAbiertas.has(o.cod) ? ' abierta' : ''}">${ico('ir')}</span>${dashEsc(dashPrendaNombre(o.cod))} <span style="font-weight:400;color:#888;font-size:11px">· ${dashNum(o.pedido)} pedidas</span></span>
            <span style="font-size:12px;font-weight:700;color:${o.listo > 0 ? CV_VERDE : '#999'}">${pctListo(o)}%</span>
          </div>
          ${_cvBarra(o, 10)}
          <div style="font-size:11px;color:#444;margin-top:4px;line-height:1.7">${_cvLeyenda(o)}</div>
          ${_cvAbiertas.has(o.cod) ? _cvTallas(o) + _cvTablaEscuelas(o.cod, dashboardCache.cvLineas) : ''}
        </div>`).join('')}
        ${_cvTela()}
      </div>`;
}

// ══════════════════════════════════════════════════════════════════════
// TEMPORADA 2026 (v3.70) · «lo que manda es la orden de pedido» (Javier, 3/4-dic)
// · Lo empacado sale de las etiquetas de bolsa impresas (2 prendas por bolsa):
//   vw_plan_produccion.fuera ya lo cuenta.
// · Inicio es del taller entero: cómo vamos, tallas por proveedor, para
//   revisar y los 4 pasos. Las escuelas quedan solo en Contratos.
// ══════════════════════════════════════════════════════════════════════

// Por prenda y talla: listas (empacadas + en bodega), lo empacado aparte, en
// costura y sin empezar. listo + costura + sin = pedido.
function _cv2026Datos(plan) {
  const porPrenda = new Map();
  const tot = { pedido: 0, listo: 0, fuera: 0, costura: 0, sin: 0 };
  for (const f of plan || []) {
    let o = porPrenda.get(f.cod_prenda);
    if (!o) { o = { cod: f.cod_prenda, pedido: 0, listo: 0, fuera: 0, costura: 0, sin: 0, tallas: [] }; porPrenda.set(f.cod_prenda, o); }
    const pedido = Number(f.pedido) || 0, falta = Number(f.falta_hacer) || 0;
    const listo = Math.max(0, pedido - falta);
    const v = {
      pedido, listo,
      fuera: Math.min(Number(f.fuera) || 0, listo),         // empacado (etiqueta impresa)
      costura: Math.min(Number(f.en_proceso) || 0, falta),  // cortado o cosiéndose
      sin: Number(f.falta_iniciar) || 0,                    // ni cortado
    };
    for (const c of Object.keys(tot)) { o[c] += v[c]; tot[c] += v[c]; }
    o.tallas.push({ talla: f.talla_2026, ...v });
  }
  const filas = [...porPrenda.values()].sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod));
  return { filas, tot };
}

// ─── INICIO CORTO (26-dic): cada bloque es un título que se abre con un toque ──────
// Lo que se deja abierto queda abierto en ese aparato. Claves: cv (Cómo vamos) · foco (Que
// salga de producción) · esp (Tallas especiales) · tallas (Tallas por proveedor) · rev (Para revisar).
const _iniAbiertas = new Set();
try { (localStorage.getItem('ini-abiertas') || '').split(',').filter(Boolean).forEach(k => _iniAbiertas.add(k)); } catch (e) { /* sin almacenamiento */ }
function iniAbierta(k) { return _iniAbiertas.has(k); }
function iniSec(k) {
  if (!_iniAbiertas.delete(k)) _iniAbiertas.add(k);
  lsGuardar('ini-abiertas', [..._iniAbiertas].join(',') || null);
  if (k === 'cv') _cvRepintar();
  else if (k === 'foco') _focoPintar();
  else if (k === 'rev') _revisarPintar();
  else _tallasPintar();
}
// Cabecera de un bloque: el título es el botón. `resumen` se ve solo cerrado; `extra`, solo
// abierto; `fijo`, siempre (el botón de volver a cargar).
function iniCab(k, icono, color, titulo, resumen, extra, fijo) {
  const ab = iniAbierta(k);
  return `
        <div class="tj-cab">
          <h2 class="sec-h"><button type="button" class="sec-ab" aria-expanded="${ab}" onclick="iniSec('${k}')">
            <span class="tj-ico tj-${color}">${ico(icono)}</span><span class="sec-t">${titulo}</span>${!ab && resumen ? `<span class="sec-res">${resumen}</span>` : ''}<span class="fl-flecha${ab ? ' abierta' : ''}">${ico('ir')}</span>
          </button></h2>
          ${ab ? (extra || '') : ''}${fijo || ''}
        </div>`;
}

function _renderComoVamos2026() {
  const r = dashboardCache.resumen || {};
  if (!r.plan || !r.plan.length) return '';
  const conT = _planConTope(r), sobra = [..._sobreTope(r).values()].reduce((t, x) => t + x, 0);
  const plan = _cvTope ? conT : r.plan;
  const { filas, tot } = _cv2026Datos(plan);
  const pct = o => o.pedido > 0 ? Math.floor(100 * o.listo / o.pedido) : 0;
  const pz = _plazoPartes(plan, r.avance, r.avanceDia, r.plazoCfg, new Date(), r.planchado, r.plazoOps);
  const p = r.produccionHoy || {};
  const detalle = !_cvPorPrenda ? '' : `
        <div style="padding:8px 12px;border-bottom:1px solid #F0F0F0;font-size:12px;color:#555">
          Terminado hoy <strong>${dashNum(p.piezas)}</strong> · en 7 días <strong>${dashNum(p.piezas7)}</strong>
        </div>` + filas.map(o => `
        <div class="cv-prenda" role="button" tabindex="0" aria-expanded="${_cvAbiertas.has(o.cod)}" onclick="cvToggle('${o.cod}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();cvToggle('${o.cod}')}" style="padding:9px 12px;border-bottom:1px solid #F0F0F0;cursor:pointer">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:4px">
            <span style="font-weight:600;font-size:13px"><span class="fl-flecha${_cvAbiertas.has(o.cod) ? ' abierta' : ''}">${ico('ir')}</span>${dashEsc(dashPrendaNombre(o.cod))} <span style="font-weight:400;color:#888;font-size:11px">· ${dashNum(o.pedido)} pedidas</span></span>
            <span style="font-size:12px;font-weight:700;color:${o.listo > 0 ? CV_VERDE : '#999'}">${pct(o)}%</span>
          </div>
          ${_cvBarra(o, 10)}
          <div style="font-size:11px;color:#444;margin-top:4px;line-height:1.7">${_cvLeyenda(o)}</div>
          ${_cvAbiertas.has(o.cod) ? _cvTallas(o) : ''}
        </div>`).join('') + _cvTela();
  const ab = iniAbierta('cv');
  const numeros = `<div class="cv-nums cv-nums-4">
            <div style="--p:${CV_MORADO}"><b>${dashNum(tot.fuera)}</b><small>Empacadas</small></div>
            <div style="--p:${CV_VERDE}"><b>${dashNum(tot.listo - tot.fuera)}</b><small>En bodega</small></div>
            <div style="--p:${CV_AMBAR}"><b>${dashNum(tot.costura)}</b><small>En costura</small></div>
            <div style="--p:#B9C2CD"><b>${dashNum(tot.sin)}</b><small>Sin empezar</small></div>
          </div>`;
  const cab = iniCab('cv', 'avance', 'verde', `Cómo vamos${ab ? '<span class="cv-quien"> · taller entero</span>' : ''}`,
    `${pct(tot)} %<small> listas</small>`, '',
    `<button type="button" class="tj-accion redondo" onclick="initDashboard()" title="Volver a cargar los números" aria-label="Volver a cargar los números">${ico('recargar')}</button>`);
  // Cerrado (así arranca): el porcentaje en el título, la barra y los 4 números.
  if (!ab) return `
      <div class="card tj">
        ${cab}
        <div class="cv cv-corto">
          ${_cvBarra(tot, 14)}
          ${numeros}
          <div class="cv-nota">${dashNum(tot.pedido)} ${_cvTope && sobra > 0 ? 'piezas con el tope de tela' : 'piezas de la orden de pedido'}</div>
        </div>
      </div>`;
  return `
      <div class="card tj">
        ${cab}
        ${pz ? `<div class="cv-plazo-cab">${pz.cab}</div>` : ''}
        ${sobra > 0 ? `<div class="cv-tope" role="group" aria-label="Totales con tope o sin tope de tela">
          ${[[true, 'Con tope', conT], [false, 'Sin tope', r.plan]].map(([si, txt, pl]) => { const t = _cv2026Datos(pl).tot; return `<button type="button" class="${_cvTope === si ? 'sel' : ''}" aria-pressed="${_cvTope === si}" onclick="cvTopeVer(${si})"><b>${txt} · ${pct(t)} %</b><small>${dashNum(t.pedido - t.listo)} por hacer</small></button>`; }).join('')}
        </div>` : ''}
        <div class="cv">
          <div class="cv-top">
            <div class="cv-pct">${pct(tot)}<small>%</small><span>listas</span></div>
            <div class="cv-total"><strong>${dashNum(tot.pedido)}</strong>${_cvTope && sobra > 0 ? 'piezas con el tope' : 'piezas de la orden de pedido'}</div>
          </div>
          ${_cvTope && sobra > 0 ? `<div class="cv-nota" style="margin:0 0 6px">Pedido ${dashNum(tot.pedido + sobra)} − ${dashNum(sobra)} que no alcanzan con la tela</div>${_entregaParcialHtml()}` : ''}
          <div class="cv-nota">Listas = empacadas + en bodega · los 3 proveedores juntos</div>
          ${_cvBarra(tot, 14)}
          ${numeros}
        </div>
        ${pz ? `<div class="cv-plazo">${pz.cuerpo}</div>` : ''}
        <button type="button" class="cv-ver${_cvPorPrenda ? ' abierta' : ''}" aria-expanded="${_cvPorPrenda}" onclick="cvToggle()">
          <span>Detalle por prenda, talla y tela</span>${ico('ir')}
        </button>
        ${detalle}
      </div>`;
}

// ─── «Que salga de producción» (v3.122, Javier 22-dic) ───────────────
// Javier: «una cosa es que me mande a cortar y otra lo que preocupa que salga de
// producción». Lo principal es lo que ya está en costura: primero lo más avanzado, y lo
// de Javier y América pesa más. Empacar (ya en bodega) y cortar (sin empezar, primero lo
// que más horas de costura lleva) van aparte, cerrados: se abren al tocarlos.
// Solo cuenta lo que se puede entregar: hasta el tope de tela de cada proveedor
// (21-dic: la departamental recibe parcial). Lo que pasa del tope se dice aparte.
const _focoAbierto = new Set();   // 'emp' | 'cor'
let _focoTodas = false;
function focoVerToggle() { _focoTodas = !_focoTodas; _focoPintar(); }
function focoAbrir(k) { if (!_focoAbierto.delete(k)) _focoAbierto.add(k); _focoPintar(); }
function _focoPintar() {
  const el = document.getElementById('dash-foco');   // 26-dic: bloque aparte (antes iba dentro de «Cómo vamos»)
  if (el) el.innerHTML = dashboardCache.cv2026 ? _focoHtml() : '';
}
// v3.123 (Javier, 22-dic): «estos totales con tope y sin tope». Con tope, a cada talla se le
// quita lo que su proveedor no puede entregar porque no le alcanza la tela (lo que ya empacó
// de más no se quita). Cambia toda la tarjeta: porcentaje, cuadros, lista, atraso y detalle.
let _cvTope = true;
try { _cvTope = localStorage.getItem('cv-tope') !== '0'; } catch (e) { /* sin almacenamiento */ }
function cvTopeVer(si) {
  _cvTope = !!si;
  try { localStorage.setItem('cv-tope', si ? '1' : '0'); } catch (e) { /* nada */ }
  // Javier, 22-dic: «el tope lo debe respetar toda la app»: un solo botón manda en todas las pantallas.
  if (dashboardCache.cv2026) { _cvRepintar(); _focoPintar(); _tallasPintar(); _revisarPintar(); }
  if (typeof planPintar === 'function') planPintar();
}
// Escuelas que reciben parcial: el faltante de tela de cada tope se le carga a una (escuela_id).
function _entregaParcial() {
  const r = dashboardCache.resumen || {}, out = new Map();
  const cta = new Map((r.etqCuenta || []).map(f => [f.proveedor_id + '|' + _tpClave(f), Number(f.piezas) || 0]));
  for (const t of r.etqTopes || []) {
    if (!t.escuela_id) continue;
    const no = Math.max(0, (cta.get(t.proveedor_id + '|' + _tpClave(t)) || 0) - Number(t.tope_prendas));
    if (!no) continue;
    if (!out.has(t.escuela_id)) out.set(t.escuela_id, { id: t.escuela_id, prov: t.proveedor_id, no: 0, pide: 0 });
    out.get(t.escuela_id).no += no;
  }
  for (const p of r.pedidoTemp?.pedido || []) if (out.has(p.escuela_id)) out.get(p.escuela_id).pide += Number(p.cantidad_solicitada) || 0;
  const nom = new Map((r.escuelas || []).map(e => [e.id, dashEscuelaCorta(e)]));
  return [...out.values()].filter(o => o.pide > 0).map(o => ({ ...o, nombre: nom.get(o.id) || 'Escuela', hasta: Math.max(0, o.pide - o.no) }));
}
function _entregaParcialHtml(provIds, escIds) {
  const l = _entregaParcial().filter(o => (!provIds || provIds.includes(o.prov)) && (!escIds || escIds.includes(o.id)));
  return !l.length ? '' : `<div class="cv-parcial"><strong>Reciben parcial, hasta donde alcanza la tela</strong>${l.map(o => `<span>${dashEsc(o.nombre)}<b>${dashNum(o.hasta)} de ${dashNum(o.pide)}</b></span>`).join('')}</div>`;
}
// El plan que se enseña: con el tope puesto o el pedido completo.
function _planVista(r) { return _cvTope ? _planConTope(r) : (r.plan || []); }
// 'C|T16' → piezas del pedido que pasan del tope de tela y no están empacadas
function _sobreTope(r) {
  const mapa = new Map((r.etqPrendas || []).map(m => [m.prenda + '|' + m.color, m.cod_prenda === 'B' ? 'C' : m.cod_prenda]));
  const topes = new Map((r.etqTopes || []).map(t => [t.proveedor_id + '|' + _tpClave(t), Number(t.tope_prendas)]));
  const out = new Map();
  for (const f of r.etqCuenta || []) {
    const cod = mapa.get(f.prenda + '|' + f.color), tp = topes.get(f.proveedor_id + '|' + _tpClave(f));
    if (!cod || tp == null) continue;
    const x = (Number(f.piezas) || 0) - Math.max(tp, _tpEmp(f), Number(f.entregadas) || 0);
    if (x > 0) out.set(cod + '|' + f.talla, (out.get(cod + '|' + f.talla) || 0) + x);
  }
  return out;
}
// El plan con lo que pasa del tope fuera: primero de lo que falta cortar, después de costura.
function _planConTope(r) {
  const sobre = _sobreTope(r);
  return (r.plan || []).map(f => {
    const x = sobre.get(f.cod_prenda + '|' + f.talla_2026) || 0;
    if (!x) return f;
    const falta = Math.max(0, (Number(f.falta_hacer) || 0) - x);
    const o = { ...f, pedido: (Number(f.pedido) || 0) - x, falta_hacer: falta, falta_iniciar: Math.max(0, falta - (Number(f.en_proceso) || 0)) };
    if (f.de_bodega != null) o.de_bodega = Math.max(0, o.pedido - (Number(f.fuera) || 0) - falta);
    return o;
  });
}
// v3.123 (Javier, 22-dic): el orden es Javier (si le falta algo) → América → IMIS, y en IMIS
// de la escuela más pequeña a la más grande. Cada grupo dice qué sacar de producción, qué
// falta cortar y qué falta empacar, hasta donde alcanza la tela (si el tope está puesto).
function _focoGrupos() {
  const r = dashboardCache.resumen || {};
  const mapa = new Map((r.etqPrendas || []).map(m => [m.prenda + '|' + m.color, m.cod_prenda === 'B' ? 'C' : m.cod_prenda]));
  const rep = _tpReparto(), min = _plazoMinutos(r.plazoOps), conMin = Object.values(min);
  const prom = conMin.length ? conMin.reduce((a, b) => a + b, 0) / conMin.length : 1;
  // Qué parte del trabajo llevan los bultos abiertos de cada prenda y talla.
  const bultos = new Map();
  for (const b of r.avance || []) {
    if (b.estado_manual === 'terminado') continue;
    const m = /^(FCE|FB|PB|CC|C|B|P|F|S)(\d{1,2})$/.exec(String(b.talla_key_salida || ''));
    if (!m) continue;
    const k = (m[1] === 'B' ? 'C' : m[1]) + '|T' + m[2], o = bultos.get(k) || { n: 0, hecho: 0 };
    o.n += Number(b.cantidad) || 0; o.hecho += (Number(b.cantidad) || 0) * (Number(b.fraccion) || 0);
    bultos.set(k, o);
  }
  const parcial = new Set(_cvTope ? _entregaParcial().map(o => o.id) : []);
  const out = [];
  for (const cp of TP_ORDEN_REPARTO) {
    const prov = (r.proveedores || []).find(p => p.codigo === cp);
    if (!prov) continue;
    const suyas = (r.etqCuenta || []).filter(f => f.proveedor_id === prov.id && (Number(f.piezas) || 0) > 0);
    if (!suyas.length) continue;
    // Destinos en orden: el proveedor entero, o en IMIS cada escuela (la parcial, de última).
    let dest = [{ nombre: TP_NOMBRE[cp] || cp, filas: null }];
    if (cp === 'IMIS') {
      const esc = _tpEscuelas(prov.id).map(e => {
        const filas = new Map(_tpFilasEscuela(prov.id, [e.id]).map(f => [_tpClave(f), f]));
        return { id: e.id, nombre: `IMIS · ${e.nombre}`, filas, pide: [...filas.values()].reduce((t, f) => t + f.piezas, 0) };
      }).sort((x, y) => (parcial.has(x.id) - parcial.has(y.id)) || x.pide - y.pide);
      if (esc.length) dest = esc;
    }
    for (const d of dest) Object.assign(d, { emp: [], prod: [], cor: [], nEmp: 0, nProd: 0, nCor: 0 });
    for (const f of suyas) {
      const cod = mapa.get(f.prenda + '|' + f.color), rp = rep.get(prov.id + '|' + _tpClave(f));
      if (!cod || !rp) continue;
      // Lo hecho cubre primero a la primera escuela del orden; después bodega, costura y corte.
      const hay = { ya: Math.max(_tpEmp(f), Number(f.entregadas) || 0), emp: Math.max(0, rp.falta - rp.prod - rp.corte), prod: rp.prod, cor: rp.corte };
      const bu = bultos.get(cod + '|' + f.talla);
      dest.forEach((d, i) => {
        let cabe = !d.filas ? Infinity : i === dest.length - 1 ? Infinity : (d.filas.get(_tpClave(f)) || {}).piezas || 0;
        for (const k of ['ya', 'emp', 'prod', 'cor']) {
          const q = Math.min(cabe, hay[k]); hay[k] -= q; cabe -= q;
          if (k === 'ya' || q <= 0) continue;
          d[k].push({ cod, talla: f.talla, n: q, av: bu && bu.n > 0 ? bu.hecho / bu.n : 0, horas: q * (min[cod] || prom) / 60 });
          d['n' + k[0].toUpperCase() + k.slice(1)] += q;
        }
      });
    }
    for (const d of dest) {
      d.prod.sort((x, y) => y.av - x.av || y.n - x.n);
      d.cor.sort((x, y) => y.horas - x.horas);
      d.emp.sort((x, y) => y.n - x.n);
      d.total = d.nEmp + d.nProd + d.nCor;
      out.push(d);
    }
  }
  return out;
}
function _focoHtml() {
  const r = dashboardCache.resumen || {};
  if (!(r.etqCuenta || []).length || !(r.plan || []).length) return '';
  // La misma lista de siempre, en el orden de Javier: cada renglón dice de quién es.
  const g = _focoGrupos(), junta = k => g.flatMap(x => x[k].map(y => ({ ...y, de: x.nombre })));
  const d = { terminar: junta('prod'), cortar: junta('cor'), empacar: junta('emp') };
  if (!d.empacar.length && !d.terminar.length && !d.cortar.length) return '';
  const suma = l => l.reduce((t, x) => t + x.n, 0);
  const nom = x => `${dashEsc(dashPrendaNombre(x.cod))} ${dashEsc(x.talla)}`;
  const fila = (x, porque, accion, n) => `
            <button type="button" class="foco-fila" onclick="${accion}">
              <i>${n || ''}</i><span><b>${nom(x)}</b><small>${porque}</small></span><strong>${dashNum(x.n)}</strong>${ico('ir')}
            </button>`;
  const cortes = x => {
    const c = _urgeCortes(x.cod, x.talla).map(t => t.codigo);
    return c.length ? `sale en ${dashEsc(c.join(' y '))}` : dashboardCache.trazosFallo ? 'no se pudo ver en qué corte sale' : 'no sale en ningún corte pendiente';
  };
  const N = 5;
  const aparte = (k, tit, nota, lista, porque, accion) => !lista.length ? '' : `
          <div class="foco-aparte">
            <button type="button" class="foco-ab" aria-expanded="${_focoAbierto.has(k)}" onclick="focoAbrir('${k}')">
              <span><b>${tit}</b><small>${nota}</small></span><strong>${dashNum(suma(lista))}</strong><span class="fl-flecha${_focoAbierto.has(k) ? ' abierta' : ''}">${ico('ir')}</span>
            </button>
            ${_focoAbierto.has(k) ? lista.map(x => fila(x, porque(x), accion(x))).join('') : ''}
          </div>`;
  const prod = !d.terminar.length ? '' : `
          <div class="foco-tit"><span><small>Primero Javier y América; después IMIS, de la escuela pequeña a la grande</small></span><strong>${dashNum(suma(d.terminar))}</strong></div>
          ${(_focoTodas ? d.terminar : d.terminar.slice(0, N)).map((x, i) => fila(x,
            `${dashEsc(x.de)} · ` + (x.av > 0 ? `va ${Math.round(100 * x.av)} %` : 'sin avance anotado'),
            `cvVerBultos('${dashEsc(x.cod)}','${dashEsc(x.talla)}')`, i + 1)).join('')}
          ${d.terminar.length > N ? `<button type="button" class="foco-mas" aria-expanded="${_focoTodas}" onclick="focoVerToggle()">${_focoTodas ? 'Ver solo lo primero' : `Ver los ${d.terminar.length} renglones`}</button>` : ''}`;
  const ab = iniAbierta('foco');
  return `
      <div class="card tj foco-card${ab ? '' : ' sec-cerrada'}">
        ${iniCab('foco', 'hilo', 'ambar', 'Que salga de producción', d.terminar.length ? dashNum(suma(d.terminar)) : '')}
        ${!ab ? '' : `<div class="foco">
          ${prod}
          ${aparte('emp', 'Ya salió, falta empacar', 'En bodega, sin etiqueta', d.empacar, x => dashEsc(x.de), () => "tareaIr('etiquetas')")}
          ${aparte('cor', 'Falta cortar', 'En el orden en que conviene cortar', d.cortar, x => `${dashEsc(x.de)} · ${dashNum(Math.round(x.horas))} horas de costura · ${cortes(x)}`, () => 'dashVerPlan()')}
        </div>`}
      </div>`;
}

// Texto vivo del paso 4 (los 1 y 2 los pone cargarHoySigue; el 3 es fijo).
function _pasosSubtitulos2026() {
  const r = dashboardCache.resumen || {};
  const imp = (r.etqCuenta || []).reduce((s, f) => s + (Number(f.impresas) || 0), 0);
  if (imp > 0) tareaSubtitulo('etiquetas', `${dashNum(imp)} ${imp === 1 ? 'bolsa impresa' : 'bolsas impresas'}`);
}

// ─── Tallas por proveedor («lo que más buscan Imelda y Nelson», 4-dic) ─
// De vw_etiqueta_bolsa_cuenta: lo pedido a cada proveedor por prenda y talla
// y sus bolsas con etiqueta (2 prendas c/u). El proveedor elegido se recuerda
// en el aparato con la misma clave de Etiquetas de bolsa ('etq-empresa').
const TP_NOMBRE = { AMERICA: 'América', IMIS: 'IMIS', NELSON: 'Javier' };
const TP_ORDEN = ['AMERICA', 'IMIS', 'NELSON'];
let _tpAbierta = null;   // 'PRENDA|COLOR|TALLA' abierta debajo de la tabla
// v3.92 (Javier, 18-dic): lo ya entregado completo a la escuela se quita de la tabla;
// queda un renglón «Entregado» para volver a verlo.
let _tpVerEntregado = false;
function _tpEntregada(f) { const pz = Number(f.piezas) || 0; return pz > 0 && (Number(f.entregadas) || 0) >= pz; }
function tpVerEntregado() { _tpVerEntregado = !_tpVerEntregado; _tpAbierta = null; _tallasPintar(); }
function _tpOrden(cod) { const i = TP_ORDEN.indexOf(cod); return i < 0 ? 99 : i; }
function _tpClave(f) { return `${f.prenda}|${f.color}|${f.talla}`; }
// Empacado = bolsas con etiqueta, menos las que se imprimieron y todavía no se empacan (igual que el plan).
function _tpEmp(f) { return f.emp != null ? f.emp : Math.min(Math.max(0, (Number(f.impresas) || 0) - (Number(f.sin_empacar) || 0)) * 2, Number(f.piezas) || 0); }
function _tpNombre(prenda, color) {
  const p = String(prenda || '').toUpperCase();
  if (p === 'FALDA C/ ELÁSTICO') return 'Falda c/ elást.';
  return p.charAt(0) + p.slice(1).toLowerCase() + ' ' + String(color || '').toLowerCase();
}
function _tpProvs() {
  const r = dashboardCache.resumen || {};
  const con = new Set((r.etqCuenta || []).map(f => f.proveedor_id));
  return (r.proveedores || []).filter(p => con.has(p.id)).sort((a, b) => _tpOrden(a.codigo) - _tpOrden(b.codigo));
}
function _tpSel(provs) {
  const g = lsLeer('etq-empresa');
  return (provs.find(p => p.id === g) || provs.find(p => p.codigo === 'NELSON') || provs[0] || {}).id || null;
}
// El proveedor elegido vale para Inicio, Contratos y Etiquetas de bolsa
// (si Etiquetas no está a media impresión).
function provRecordar(id) {
  lsGuardar('etq-empresa', id);
  if (typeof etq !== 'undefined' && !etq.ocupado && !etq.recien && !etq.avisando && etq.emp !== id) {
    Object.assign(etq, { emp: id, sel: null, hist: [], reponer: null, n: null, busca: '', tipo: null, abierta: null });
  }
}
// v3.119 (Javier, 21-dic): «permitir elegir entre proveedores»: se marcan uno, varios o
// «Todos» y la tabla suma. Con uno solo, vale también para Etiquetas (como antes).
let _tpVarios = [];
try { _tpVarios = JSON.parse(localStorage.getItem('tp-provs') || '[]') || []; } catch (e) { _tpVarios = []; }
function _tpSelVarios(provs) {
  const ok = _tpVarios.filter(id => provs.some(p => p.id === id));
  return ok.length ? provs.filter(p => ok.includes(p.id)).map(p => p.id) : [_tpSel(provs)].filter(Boolean);
}
function _tpGuardarVarios(ids) {
  _tpVarios = ids;
  try { localStorage.setItem('tp-provs', JSON.stringify(ids)); } catch (e) { /* nada */ }
  if (ids.length === 1) provRecordar(ids[0]);
  _tpAbierta = null;
  _tallasPintar();
}
function tpElegir(id) {
  const provs = _tpProvs(), ahora = _tpSelVarios(provs);
  const ids = ahora.includes(id) ? ahora.filter(x => x !== id) : [...ahora, id];
  _tpGuardarVarios(ids.length ? ids : [id]);
}
function tpTodos() {
  const provs = _tpProvs(), ahora = _tpSelVarios(provs);
  _tpGuardarVarios(ahora.length === provs.length ? [_tpSel(provs)] : provs.map(p => p.id));
}
// v3.119: lo de producción y corte por fila. vw_plan_produccion lo da por prenda y talla del
// taller entero; se reparte entre los proveedores en el orden en que se empaca (Javier,
// América, IMIS — v3.77): primero lo libre en bodega, después lo que está en costura; lo
// que queda es lo que falta cortar. Con escuelas, la parte del proveedor va en proporción
// a lo que les falta (≈).
const TP_ORDEN_REPARTO = ['NELSON', 'AMERICA', 'IMIS'];
function _tpReparto() {
  const r = dashboardCache.resumen || {};
  const provs = r.proveedores || [];
  const ord = id => { const p = provs.find(x => x.id === id); const i = p ? TP_ORDEN_REPARTO.indexOf(p.codigo) : -1; return i < 0 ? 9 : i; };
  const mapa = new Map((r.etqPrendas || []).map(m => [m.prenda + '|' + m.color, m.cod_prenda === 'B' ? 'C' : m.cod_prenda]));
  const plan = new Map(_planVista(r).map(f => [f.cod_prenda + '|' + f.talla_2026, f]));
  const topes = new Map((_cvTope ? r.etqTopes || [] : []).map(t => [t.proveedor_id + '|' + _tpClave(t), Number(t.tope_prendas)]));
  const pools = new Map(), out = new Map();
  const filas = (r.etqCuenta || []).filter(f => (Number(f.piezas) || 0) > 0)
    .sort((a, b) => ord(a.proveedor_id) - ord(b.proveedor_id) || (Number(a.orden) || 0) - (Number(b.orden) || 0));
  for (const f of filas) {
    const cod = mapa.get(f.prenda + '|' + f.color), k = cod + '|' + f.talla, pf = plan.get(k);
    if (!cod || !pf) continue;
    if (!pools.has(k)) {
      const falta = Number(pf.falta_hacer) || 0;
      pools.set(k, { b: Math.max(Number(pf.bodega_libre) || 0, 0), p: Math.min(Number(pf.en_proceso) || 0, falta) });
    }
    const pool = pools.get(k);
    const pz = Number(f.piezas) || 0, tp = topes.get(f.proveedor_id + '|' + _tpClave(f));
    const falta = Math.max(0, Math.min(pz, tp == null ? pz : tp) - Math.max(_tpEmp(f), Number(f.entregadas) || 0));
    const b = Math.min(pool.b, falta); pool.b -= b;
    const p = Math.min(pool.p, falta - b); pool.p -= p;
    out.set(f.proveedor_id + '|' + _tpClave(f), { falta, prod: p, corte: falta - b - p });
  }
  return out;
}
// v3.105 (Javier, 21-dic): filtro por escuela, chico, en la cabecera de la tarjeta.
// v3.106: 2 o más escuelas a la vez. Sale del pedido de la temporada (ya cargado
// para Inicio). Las bolsas con etiqueta no son por escuela, pero mientras nadie haya
// recibido esa prenda y talla, lo empacado del proveedor alcanza a cualquiera de SUS
// escuelas (las de su lista en el plan): si cubre lo de las elegidas, sale el ✓ verde.
let _tpEscuelasSel = [];
try { _tpEscuelasSel = JSON.parse(localStorage.getItem('tp-escuelas') || '[]') || []; } catch (e) { _tpEscuelasSel = []; }
function _tpGuardarEsc() {
  try { _tpEscuelasSel.length ? localStorage.setItem('tp-escuelas', JSON.stringify(_tpEscuelasSel)) : localStorage.removeItem('tp-escuelas'); } catch (e) { /* nada */ }
  _tpAbierta = null;
  _escRepintar();
}
// v3.107: la misma selección vale en Inicio y en Etiquetas de bolsa; el menú se abre donde se tocó.
let _escMenuEn = null;   // 'tp' | 'etq' | null
function _escRepintar() {
  _tallasPintar();
  if (typeof etqRender === 'function' && document.getElementById('etq-contenido') && typeof etq !== 'undefined' && !etq.sel) etqRender();
}
function tpEscMarcar(id, si) {
  _tpEscuelasSel = _tpEscuelasSel.filter(x => x !== id);
  if (si) _tpEscuelasSel.push(id);
  _tpGuardarEsc();
}
function tpEscTodas() { _tpEscuelasSel = []; _escMenuEn = null; _tpGuardarEsc(); }
function escFiltroMenu(lugar) { _escMenuEn = _escMenuEn === lugar ? null : lugar; _escRepintar(); }
// Botón chico + menú con casillas. `escs` = escuelas del proveedor.
function escFiltroHtml(lugar, escs, clase) {
  if (!escs.length) return '';
  const eleg = escs.filter(e => _tpEscuelasSel.includes(e.id));
  const txt = !eleg.length ? 'Todas las escuelas' : eleg.length === 1 ? eleg[0].nombre : `${eleg.length} escuelas`;
  const abierto = _escMenuEn === lugar;
  return `
          <div class="tp-esc-w ${clase || ''}">
            <button type="button" class="tp-esc${eleg.length ? ' sel' : ''}" aria-expanded="${abierto}" onclick="escFiltroMenu('${lugar}')">${dashEsc(txt)} ▾</button>
            ${abierto ? `<div class="tp-esc-menu" role="group" aria-label="Escuelas">
              <button type="button" class="tp-esc-todas" onclick="tpEscTodas()">Todas las escuelas</button>
              ${escs.map(e => `<label><input type="checkbox"${_tpEscuelasSel.includes(e.id) ? ' checked' : ''} onchange="tpEscMarcar('${e.id}', this.checked)"> ${dashEsc(e.nombre)}</label>`).join('')}
              <button type="button" class="tp-esc-listo" onclick="escFiltroMenu('${lugar}')">Listo</button>
            </div>` : ''}
          </div>`;
}
// Renglones del pedido de las escuelas elegidas con ese proveedor, con la forma de vw_etiqueta_bolsa_cuenta.
function _tpFilasEscuela(provId, escIds, d) {
  const quiero = new Set(escIds);
  const r = d || dashboardCache.resumen || {};
  const contr = new Set((r.pedidoTemp?.contratos || []).filter(c => c.proveedor_id === provId).map(c => c.id));
  const mapa = new Map((r.etqPrendas || []).map(m => [m.cod_prenda, m]));
  const base = new Map((r.etqCuenta || []).filter(f => f.proveedor_id === provId).map(f => [_tpClave(f), f]));
  const out = new Map();
  for (const p of r.pedidoTemp?.pedido || []) {
    if (!quiero.has(p.escuela_id) || !contr.has(p.contrato_id)) continue;
    const m = mapa.get(p.cod_prenda);
    if (!m) continue;
    const talla = 'T' + String(p.talla_key || '').slice(String(p.cod_prenda || '').length);
    const k = `${m.prenda}|${m.color}|${talla}`;
    let o = out.get(k);
    if (!o) {
      const b = base.get(k) || {};
      o = { proveedor_id: provId, prenda: m.prenda, color: m.color, talla, activo: b.activo, orden: b.orden, piezas: 0, entregadas: 0, impresas: 0, bolsas: 0 };
      out.set(k, o);
    }
    o.piezas += Number(p.cantidad_solicitada) || 0;
    o.porEsc = o.porEsc || {};
    o.porEsc[p.escuela_id] = (o.porEsc[p.escuela_id] || 0) + (Number(p.cantidad_solicitada) || 0);
    o.entregadas += Number(p.cantidad_entregada) || 0;
  }
  // Bolsas de cada escuela por aparte (de 2; el impar lleva la suya), sin pasar de las del proveedor.
  return [...out.values()].filter(f => f.piezas > 0).map(({ porEsc, ...f }) => ({ ...f, bolsas: Math.min(Object.values(porEsc || {}).reduce((t, n) => t + Math.ceil(n / 2), 0), Number((base.get(_tpClave(f)) || {}).bolsas) || Infinity) }));
}
// Escuelas que tienen pedido con ese proveedor.
function _tpEscuelas(provId, d) {
  const r = d || dashboardCache.resumen || {};
  const contr = new Set((r.pedidoTemp?.contratos || []).filter(c => c.proveedor_id === provId).map(c => c.id));
  const ids = new Set((r.pedidoTemp?.pedido || []).filter(p => contr.has(p.contrato_id) && (Number(p.cantidad_solicitada) || 0) > 0).map(p => p.escuela_id));
  const escMap = new Map((r.escuelas || []).map(e => [e.id, e]));
  // v3.108 (Javier, 21-dic): que se distinga el Complejo Educativo del Instituto
  // (Thomas Jefferson hay dos). Centro Escolar, que son casi todas, va sin marca.
  const marca = e => { const n = String((e && e.nombre) || '').toLowerCase();
    return /^complejo educativo/.test(n) ? 'CoEd ' : /^instituto/.test(n) ? 'Instituto ' : ''; };
  return [...ids].map(id => { const e = escMap.get(id); return { id, nombre: marca(e) + dashEscuelaCorta(e).replace(/^instituto( nacional)?\s+/i, '') }; })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
// ─── v3.109 (Javier, 21-dic): «Hoja para Imelda» desde la tarjeta ───
// Formato fijo de su Consolidado (el que funcionó el 19-dic): prenda · T · Falta ·
// Hay y OBS en blanco · Total. Una cara, blanco y negro, sin escuelas ni notas.
// Sale de lo filtrado (proveedor y escuelas). Falta = pedido − empacado
// (con escuelas: − entregado − lo empacado que les alcanza).
let _tpParaHoja = null;
// v3.109: la tabla de la tarjeta también se ve «como Imelda» (una fila por talla). Se recuerda por aparato.
let _tpVista = 'cuadro';
try { _tpVista = localStorage.getItem('tp-vista') || 'cuadro'; } catch (e) { /* sin almacenamiento */ }
function tpCambiarVista() {
  _tpVista = _tpVista === 'imelda' ? 'cuadro' : 'imelda';
  try { localStorage.setItem('tp-vista', _tpVista); } catch (e) { /* nada */ }
  _tallasPintar();
}
function _tpHojaHtml() {
  const h = _tpParaHoja || { prov: '', filas: [], falta: () => 0 };
  const grupos = new Map();
  for (const f of h.filas) {
    const n = h.falta(f);
    if (n <= 0) continue;
    const k = f.prenda + '|' + f.color;
    if (!grupos.has(k)) grupos.set(k, { nom: _tpNombre(f.prenda, f.color), orden: Number(f.orden) || 0, color: f.color, t: [] });
    grupos.get(k).t.push({ talla: String(f.talla).replace(/^T/, ''), n, prod: f.prod || 0, corte: f.corte || 0 });
  }
  const lista = [...grupos.values()].sort((a, b) => (a.orden - b.orden) || String(a.color).localeCompare(String(b.color)));
  // v3.119: + Prod. y Corte (en blanco si es 0, para que ella anote).
  const v = n => (n > 0 ? dashNum(n) : '');
  let total = 0, tProd = 0, tCorte = 0, filas = '';
  for (const g of lista) {
    g.t.sort((a, b) => (parseInt(a.talla, 10) || 0) - (parseInt(b.talla, 10) || 0));
    g.t.forEach((t, i) => {
      total += t.n; tProd += t.prod; tCorte += t.corte;
      filas += `<tr class="${i ? 'x' : 'n'}">${i ? '' : `<td rowspan="${g.t.length}" class="p">${dashEsc(g.nom)}</td>`}<td class="t">${dashEsc(t.talla)}</td><td class="q">${dashNum(t.n)}</td><td class="m">${v(t.prod)}</td><td class="m">${v(t.corte)}</td><td></td><td></td></tr>`;
    });
  }
  const hoy = new Date();
  const fecha = `${String(hoy.getDate()).padStart(2, '0')}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${hoy.getFullYear()}`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Consolidado ${dashEsc(h.prov)} ${fecha}</title><style>
@page{size:letter;margin:11mm}body{font-family:Arial;margin:0}h1{font:bold 24px 'Times New Roman';text-align:center;margin:0 0 8px}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1.5px solid #000;height:30px;padding:0 6px;text-align:center}
tr.n td{border-top:3px solid #000}th{font-size:16px}.p{font-size:20px;font-weight:bold;text-align:left}.t,.q{font-size:22px;font-weight:bold}.m{font-size:18px}
.f td{border-top:3px solid #000;font-size:22px;font-weight:bold}.f td:first-child{text-align:left}tr{page-break-inside:avoid}
</style></head><body>
<h1>Consolidado ${dashEsc(h.prov)} — ${fecha}</h1>
${total ? `<table><colgroup><col style="width:21%"><col style="width:9%"><col style="width:11%"><col style="width:11%"><col style="width:11%"><col style="width:14%"><col></colgroup>
<tr><th></th><th>T</th><th>Falta</th><th>Prod.</th><th>Corte</th><th>Hay</th><th>OBS</th></tr>${filas}
<tr class="f"><td colspan="2">Total</td><td>${dashNum(total)}</td><td>${v(tProd)}</td><td>${v(tCorte)}</td><td></td><td></td></tr></table>` : '<p style="font-size:20px;text-align:center">No falta nada.</p>'}
</body></html>`;
}
// v3.122 (Javier, 22-dic): el tope de tela se prende y se apaga con un botón. Prendido, cada
// talla con tope dice por proveedor: tope, cuánto lleva empacado y si YA se pasó (o cuánto puede
// todavía). Es siempre del proveedor entero, aunque haya escuelas marcadas.
// v3.123: es el mismo botón de «Cómo vamos» (_cvTope) y además recorta Falta, Prod. y Corte.
function tpTopeToggle() { cvTopeVer(!_cvTope); }
function _tpPasado(f) { return (f.topes || []).reduce((t, x) => t + Math.max(0, x.emp - x.tope), 0); }
function _tpTopeTexto(x) {
  const mas = x.tope - x.emp;
  return `<span class="tp-tope-l${mas < 0 ? ' pasa' : ''}">${dashEsc(x.quien)}: tope ${dashNum(x.tope)} de ${dashNum(x.pz)} · lleva ${dashNum(x.emp)} · <b>${mas < 0 ? `se pasó ${dashNum(-mas)}` : mas === 0 ? 'llegó al tope' : `puede ${dashNum(mas)} más`}</b></span>`;
}
function _tpTopeResumen(filas, provIds, escIds) {
  const con = filas.filter(f => (f.topes || []).length);
  const pas = con.filter(f => _tpPasado(f) > 0);
  const tot = pas.reduce((t, f) => t + _tpPasado(f), 0);
  return `<div class="tp-tope-res${tot ? ' pasa' : ''}">
          <strong>${tot ? `Ya se pasó del tope: ${dashNum(tot)} prendas` : 'Nadie se ha pasado del tope'}</strong>
          ${pas.map(f => `<span>${dashEsc(f.topes.filter(x => x.emp > x.tope).map(x => x.quien).join(' y '))} · ${dashEsc(_tpNombre(f.prenda, f.color))} ${dashEsc(f.talla)}: <b>${dashNum(_tpPasado(f))}</b></span>`).join('')}
          <small>Tope = lo que alcanza con la tela entregada a cada proveedor. «Lleva» = empacadas.</small>
        </div>${_entregaParcialHtml(provIds, escIds)}`;
}
// La misma tabla, como la hoja de Imelda: prenda · T · Pedido · Emp. · Falta · Prod. · Corte.
function _tpTablaImelda(lista, emp, libre) {
  const v = n => (n > 0 ? dashNum(n) : '');
  const filas = lista.map(g => {
    const ts = [...g.t.values()].sort((a, b) => dashOrdenTalla(a.talla, b.talla));
    const conTope = f => _cvTope && (f.topes || []).length > 0;
    const alto = ts.length + ts.filter(conTope).length;   // cada talla con tope lleva un renglón más
    return ts.map((f, i) => {
      const k = _tpClave(f), pz = Number(f.piezas) || 0, ent = Number(f.entregadas) || 0;
      const e = emp(f), ya = _tpEntregada(f);
      const falta = ya ? 0 : _tpParaHoja.falta(f);
      const ok = !ya && libre(f) && falta === 0 && !f.corta;
      const alTope = !ya && falta === 0 && f.corta > 0;
      const resto = `<td class="tp-im-n">${dashNum(pz)}</td><td class="tp-im-n tp-im-e">${ya ? '' : e > 0 ? dashNum(e) : ''}</td>
        <td class="tp-im-n tp-im-f${ok ? ' ok' : ''}">${ya ? `<small>entreg.</small>` : ok ? '✓' : alTope ? '<small>al tope</small>' : dashNum(falta)}${!ya && ent > 0 ? `<small>${dashNum(ent)} entreg.</small>` : ''}</td>
        <td class="tp-im-n tp-im-p">${ya || ok ? '' : v(f.prod)}</td><td class="tp-im-n tp-im-c">${ya || ok ? '' : v(f.corte)}</td>`;
      return `<tr class="${i ? '' : 'tp-im-ini'}${_tpAbierta === k ? ' sel' : ''}${ok ? ' ok' : ''}">${i ? '' : `<th scope="rowgroup" rowspan="${alto}">${dashEsc(_tpNombre(g.prenda, g.color))}</th>`}
        <td class="tp-c${_tpAbierta === k ? ' sel' : ''}"><button type="button" onclick="tpToggle('${dashEsc(k)}')" aria-label="${dashEsc(_tpNombre(f.prenda, f.color))} ${dashEsc(f.talla)}: pedido ${pz}, falta ${falta}"><b>${dashEsc(String(f.talla).replace(/^T/, ''))}</b></button></td>${resto}</tr>${conTope(f) ? `<tr class="tp-tope-fila"><td colspan="6">${f.topes.map(_tpTopeTexto).join('')}</td></tr>` : ''}`;
    }).join('');
  }).join('');
  return `<table class="tp-tabla tp-im">
            <thead><tr><th scope="col">Prenda</th><th scope="col">T</th><th scope="col">Pedido</th><th scope="col">Emp.</th><th scope="col">Falta</th><th scope="col" title="En costura">Prod.</th><th scope="col" title="Falta cortar">Corte</th></tr></thead>
            <tbody>${filas}</tbody>
          </table>`;
}
function tpHojaImelda() {
  const w = window.open('', '_blank');
  if (!w) { showToast('El navegador bloqueó la ventana de impresión: permita ventanas emergentes para esta página', 'warn', 8000); return; }
  w.document.open(); w.document.write(_tpHojaHtml()); w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch (_) { /* se imprime a mano */ } }, 600);
}
// ─── v3.151 (Javier, 29-dic): «Hoja completa»: el Consolidado con más información ───
// Lo mismo que la hoja corta, más: falta por proveedor, lo que hay en bodega sin bolsa, lo que
// está en producción, lo que falta cortar y lo que sobra. Siempre con el tope de tela de cada
// proveedor. Sale de los proveedores marcados arriba (sin escuelas). Hoja acostada, una cara.
function _tpHojaCompletaHtml() {
  const r = dashboardCache.resumen || {};
  const h = _tpParaHoja || {};
  const provs = h.provs || [];
  const mapa = new Map((r.etqPrendas || []).map(m => [m.prenda + '|' + m.color, m.cod_prenda === 'B' ? 'C' : m.cod_prenda]));
  const plan = new Map((r.plan || []).map(f => [f.cod_prenda + '|' + f.talla_2026, f]));
  const topes = new Map();
  for (const t of (r.etqTopes || [])) { const k = t.proveedor_id + '|' + _tpClave(t); topes.set(k, (topes.get(k) || 0) + Number(t.tope_prendas)); }
  const filasDe = new Map();
  provs.forEach((p, i) => {
    for (const f of (r.etqCuenta || [])) {
      if (f.proveedor_id !== p.id || !((Number(f.piezas) || 0) > 0)) continue;
      const k = _tpClave(f), pz = Number(f.piezas) || 0, tp = topes.get(p.id + '|' + k);
      const falta = Math.max(0, Math.min(pz, tp == null ? pz : tp) - Math.max(_tpEmp(f), Number(f.entregadas) || 0));
      let o = filasDe.get(k);
      if (!o) { o = { prenda: f.prenda, color: f.color, talla: f.talla, orden: Number(f.orden) || 0, por: provs.map(() => 0) }; filasDe.set(k, o); }
      o.por[i] += falta;
    }
  });
  const grupos = new Map();
  for (const o of filasDe.values()) {
    const pf = plan.get(mapa.get(o.prenda + '|' + o.color) + '|' + o.talla) || {};
    o.falta = o.por.reduce((a, b) => a + b, 0);
    o.bod = Math.max(Number(pf.bodega_libre) || 0, 0); o.prod = Number(pf.en_proceso) || 0;
    if (o.falta <= 0 && o.prod <= 0) continue;
    o.corte = Math.max(o.falta - o.bod - o.prod, 0); o.sobra = Math.max(o.bod + o.prod - o.falta, 0);
    const k = o.prenda + '|' + o.color;
    if (!grupos.has(k)) grupos.set(k, { nom: _tpNombre(o.prenda, o.color), orden: o.orden, color: o.color, t: [] });
    grupos.get(k).t.push(o);
  }
  const lista = [...grupos.values()].sort((a, b) => (a.orden - b.orden) || String(a.color).localeCompare(String(b.color)));
  const v = n => (n > 0 ? dashNum(n) : '');
  const tot = { por: provs.map(() => 0), falta: 0, bod: 0, prod: 0, corte: 0, sobra: 0 };
  let filas = '';
  for (const g of lista) {
    g.t.sort((a, b) => dashOrdenTalla(a.talla, b.talla));
    g.t.forEach((o, i) => {
      o.por.forEach((n, j) => { tot.por[j] += n; });
      tot.falta += o.falta; tot.bod += o.bod; tot.prod += o.prod; tot.corte += o.corte; tot.sobra += o.sobra;
      filas += `<tr class="${i ? 'x' : 'n'}">${i ? '' : `<td rowspan="${g.t.length}" class="p">${dashEsc(g.nom)}</td>`}<td class="t">${dashEsc(String(o.talla).replace(/^T/, ''))}</td>${provs.length > 1 ? o.por.map(n => `<td class="m">${v(n)}</td>`).join('') : ''}<td class="q">${v(o.falta)}</td><td class="m">${v(o.bod)}</td><td class="q">${v(o.prod)}</td><td class="m">${v(o.corte)}</td><td class="m">${v(o.sobra)}</td><td></td><td></td></tr>`;
    });
  }
  const hoy = new Date();
  const fecha = `${String(hoy.getDate()).padStart(2, '0')}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${hoy.getFullYear()}`;
  const nProv = provs.length > 1 ? provs.length : 0;
  const titulo = provs.map(p => p.nom).join(' e ');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Consolidado completo ${dashEsc(titulo)} ${fecha}</title><style>
@page{size:letter landscape;margin:10mm}body{font-family:Arial;margin:0}h1{font:bold 22px 'Times New Roman';text-align:center;margin:0 0 8px}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1.5px solid #000;height:27px;padding:0 4px;text-align:center}
tr.n td{border-top:3px solid #000}th{font-size:13px}.p{font-size:16px;font-weight:bold;text-align:left}.t,.q{font-size:19px;font-weight:bold}.m{font-size:16px}
.f td{border-top:3px solid #000;font-size:16px;font-weight:bold}.f td:first-child{text-align:left}tr{page-break-inside:avoid}
</style></head><body>
<h1>Consolidado ${dashEsc(titulo)} — ${fecha}</h1>
${filas ? `<table><colgroup><col style="width:13%"><col style="width:4%">${provs.length > 1 ? provs.map(() => '<col style="width:6%">').join('') : ''}<col style="width:7%"><col style="width:6%"><col style="width:7%"><col style="width:6%"><col style="width:6%"><col style="width:12%"><col></colgroup>
<tr><th rowspan="2"></th><th rowspan="2">T</th><th colspan="${nProv + 1}">Falta</th><th rowspan="2">Bod.</th><th rowspan="2">En prod.</th><th rowspan="2">Falta cortar</th><th rowspan="2">Sobra (quitar)</th><th rowspan="2">Hay</th><th rowspan="2">OBS</th></tr>
<tr>${provs.length > 1 ? provs.map(p => `<th>${dashEsc(p.nom)}</th>`).join('') : ''}<th>Total</th></tr>${filas}
<tr class="f"><td colspan="2">Total</td>${provs.length > 1 ? tot.por.map(n => `<td>${v(n)}</td>`).join('') : ''}<td>${v(tot.falta)}</td><td>${v(tot.bod)}</td><td>${v(tot.prod)}</td><td>${v(tot.corte)}</td><td>${v(tot.sobra)}</td><td></td><td></td></tr></table>` : '<p style="font-size:20px;text-align:center">No falta nada.</p>'}
</body></html>`;
}
function tpHojaCompleta() {
  const w = window.open('', '_blank');
  if (!w) { showToast('El navegador bloqueó la ventana de impresión: permita ventanas emergentes para esta página', 'warn', 8000); return; }
  w.document.open(); w.document.write(_tpHojaCompletaHtml()); w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch (_) { /* se imprime a mano */ } }, 600);
}
function tpToggle(k) { _tpAbierta = _tpAbierta === k ? null : k; _tallasPintar(); }
function tpCerrar() { _tpAbierta = null; _tallasPintar(); }
// Abre Etiquetas de bolsa en esa prenda y talla del proveedor.
function tpIrEtiquetas(provId, clave) {
  lsGuardar('etq-empresa', provId);
  window._etqHint = { emp: provId, clave };
  abrirPestana('etiquetas');
  document.body.classList.add('modo-paso');
}
function _tallasPintar() {
  const el = document.getElementById('dash-tallas');
  if (el) el.innerHTML = dashboardCache.cv2026 ? _renderEspecialesInicio() + _renderTallasProveedor() : '';
}
function _renderTallasProveedor() {
  const r = dashboardCache.resumen || {};
  const provs = _tpProvs();
  if (!provs.length) return '';
  // v3.119: uno, varios o todos los proveedores; la tabla suma.
  const selIds = _tpSelVarios(provs);
  const elegidosP = provs.filter(p => selIds.includes(p.id));
  const uno = elegidosP.length === 1;
  const prov = uno ? elegidosP[0] : { id: null, codigo: null, nombre: elegidosP.map(p => TP_NOMBRE[p.codigo] || p.nombre).join(' + ') };
  const sel = uno ? prov.id : null;
  const nomP = p => TP_NOMBRE[p.codigo] || p.nombre || p.codigo;
  // Escuelas: las de los proveedores elegidos.
  const escMap = new Map();
  elegidosP.forEach(p => _tpEscuelas(p.id).forEach(e => escMap.set(e.id, e)));
  const escs = [...escMap.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const elegidas = escs.filter(e => _tpEscuelasSel.includes(e.id));   // las guardadas pueden ser de otro proveedor
  const esc = elegidas.length ? { nombre: elegidas.length === 1 ? elegidas[0].nombre : `${elegidas.length} escuelas`, ids: elegidas.map(e => e.id) } : null;
  // Topes de tela (simulación) por proveedor + prenda + color + talla.
  const topes = new Map((r.etqTopes || []).map(t => [t.proveedor_id + '|' + t.prenda + '|' + t.color + '|' + t.talla, Number(t.tope_prendas)]));
  const reparto = _tpReparto();
  // Filas de cada proveedor (con su emp, su tope y su parte de producción y corte) y luego la suma.
  const suma = new Map(), sumaProv = new Map();
  for (const p of elegidosP) {
    const delP = (r.etqCuenta || []).filter(f => f.proveedor_id === p.id && (Number(f.piezas) || 0) > 0);
    const provDe = new Map(delP.map(f => [_tpClave(f), f]));
    const filasP = esc ? _tpFilasEscuela(p.id, esc.ids) : delP;
    for (const f of filasP) {
      const k = _tpClave(f), b = provDe.get(k), pz = Number(f.piezas) || 0;
      const libre = esc ? (!!b && !(Number(b.entregadas) > 0)) : true;
      const emp = esc ? (libre && b ? Math.min(_tpEmp(b), pz) : 0) : _tpEmp(f);
      const rp = reparto.get(p.id + '|' + k);
      const faltaF = Math.max(0, pz - (esc ? (Number(f.entregadas) || 0) + emp : emp));
      const faltaT = rp && _cvTope ? Math.min(faltaF, rp.falta) : faltaF;   // hasta el tope del proveedor
      const parte = !rp ? 0 : esc ? (rp.falta > 0 ? faltaT / rp.falta : 0) : 1;
      const tp = topes.get(p.id + '|' + k);
      let o = suma.get(k);
      if (!o) { o = { prenda: f.prenda, color: f.color, talla: f.talla, orden: f.orden, activo: f.activo, piezas: 0, entregadas: 0, impresas: 0, bolsas: 0, emp: 0, falta: 0, corta: 0, prod: 0, corte: 0, libre: true, topes: [] }; suma.set(k, o); }
      o.piezas += pz; o.entregadas += Number(f.entregadas) || 0; o.impresas += Number(f.impresas) || 0; o.bolsas += Number(f.bolsas) || 0;
      o.falta += faltaT; o.corta += faltaF - faltaT;   // corta = lo que el tope deja fuera
      o.emp += emp; o.libre = o.libre && libre; o.activo = o.activo || f.activo;
      o.prod += rp ? Math.round(rp.prod * parte) : 0;
      o.corte += rp ? Math.round(rp.corte * parte) : 0;
      if (tp != null) {
        const pzP = b ? Number(b.piezas) || 0 : pz, empP = _tpEmp(b || f);
        if (tp < pzP || empP > tp) o.topes.push({ quien: nomP(p), tope: tp, pz: pzP, emp: empP });
      }
      if (uno) sumaProv.set(k, b || f);
    }
  }
  const todas = [...suma.values()];
  const yaEntregadas = todas.filter(_tpEntregada);
  const totEnt = yaEntregadas.reduce((s, f) => s + (Number(f.piezas) || 0), 0);
  const filas = _tpVerEntregado ? todas : todas.filter(f => !_tpEntregada(f));
  const tallas = [...new Set(filas.map(f => f.talla))].sort(dashOrdenTalla);
  const grupos = new Map();
  for (const f of filas) {
    const k = f.prenda + '|' + f.color;
    let g = grupos.get(k);
    if (!g) { g = { prenda: f.prenda, color: f.color, orden: Number(f.orden) || 0, t: new Map() }; grupos.set(k, g); }
    g.t.set(f.talla, f);
  }
  const lista = [...grupos.values()].sort((a, b) => (a.orden - b.orden) || String(a.color).localeCompare(String(b.color)));
  const totP = filas.reduce((s, f) => s + (Number(f.piezas) || 0) - f.corta, 0);   // con tope: hasta donde alcanza
  const totE = filas.reduce((s, f) => s + f.emp, 0);
  const pct = totP > 0 ? Math.floor(100 * totE / totP) : 0;
  const todosSel = elegidosP.length === provs.length && provs.length > 1;
  const chips = (provs.length > 1 ? `<button type="button" class="tp-chip${todosSel ? ' sel' : ''}" aria-pressed="${todosSel}" onclick="tpTodos()">Todos</button>` : '')
    + provs.map(p => `<button type="button" class="tp-chip${selIds.includes(p.id) && !todosSel ? ' sel' : ''}" aria-pressed="${selIds.includes(p.id)}" onclick="tpElegir('${p.id}')">${dashEsc(nomP(p))}</button>`).join('');
  const celda = (g, t) => {
    const f = g.t.get(t);
    if (!f) return '<td class="tp-v">·</td>';
    const k = _tpClave(f), pz = Number(f.piezas) || 0, e = f.emp;
    const pasa = _cvTope && _tpPasado(f) > 0 ? ' pasa' : '';
    if (_tpEntregada(f)) return `<td class="tp-c ent${_tpAbierta === k ? ' sel' : ''}"><button type="button" onclick="tpToggle('${dashEsc(k)}')" aria-label="${dashEsc(_tpNombre(f.prenda, f.color))} ${dashEsc(t)}: ${pz} entregadas"><b>${dashNum(pz)}</b><small>entreg.</small></button></td>`;
    const lleno = f.libre && e >= pz;
    const pie = lleno ? '<small>✓</small>' : esc && f.entregadas > 0 ? `<small>${dashNum(f.entregadas)} entreg.</small>` : e > 0 ? `<small>${dashNum(e)} emp.</small>` : '';
    return `<td class="tp-c${lleno ? ' ok' : ''}${pasa}${_tpAbierta === k ? ' sel' : ''}"><button type="button" onclick="tpToggle('${dashEsc(k)}')" aria-label="${dashEsc(_tpNombre(f.prenda, f.color))} ${dashEsc(t)}: pedido ${pz}${lleno ? ', completo' : e ? ', ' + e + ' empacadas' : ''}${pasa ? ', ya se pasó del tope de tela' : ''}"><b>${dashNum(pz)}</b>${pie}</button></td>`;
  };
  const abiertaF = _tpAbierta ? filas.find(f => _tpClave(f) === _tpAbierta) : null;
  // Con escuela (un proveedor): el detalle es el del proveedor entero (las bolsas no son por escuela).
  const abierta = !abiertaF ? null : (uno && esc ? (sumaProv.get(_tpAbierta) || abiertaF) : abiertaF);
  const selEsc = escFiltroHtml('tp', escs);
  _tpParaHoja = { prov: prov.codigo ? nomP(prov) : prov.nombre, provs: elegidosP.map(p => ({ id: p.id, nom: nomP(p) })), filas: todas.filter(f => !_tpEntregada(f)),
    falta: f => f.falta };
  const totEntEsc = filas.reduce((s, f) => s + (Number(f.entregadas) || 0), 0);
  const total = esc
    ? `<strong>${elegidas.map(e => dashEsc(e.nombre)).join(' + ')}: ${dashNum(totE)} de ${dashNum(totP)} cubiertas con lo empacado</strong>${totEntEsc ? ` · ${dashNum(totEntEsc)} entregadas` : ''}`
    : `<strong>${dashNum(totE)} de ${dashNum(totP)} empacadas (${pct} %)</strong>${_tpVerEntregado || !totEnt ? '' : ' de lo que falta entregar'}${uno ? ' · cada teléfono recuerda el último proveedor' : ` · ${dashEsc(prov.nombre)}`}`;
  const hayTope = filas.some(f => f.topes.length);
  const ab = iniAbierta('tallas');
  const cab = iniCab('tallas', 'etiqueta', 'azul', 'Tallas por proveedor',
    `<small>${dashEsc(uno ? nomP(prov) : todosSel ? 'Todos' : elegidosP.length + ' proveedores')}</small>`, selEsc);
  if (!ab) return `
      <div class="card tj tp-card sec-cerrada">${cab}
      </div>`;
  return `
      <div class="card tj tp-card">
        ${cab}
        <div class="tp-chips" role="group" aria-label="Proveedor">${chips}</div>
        <div class="tp-total">${total}</div>
        ${totEnt ? `<button type="button" class="tp-entregado" aria-expanded="${_tpVerEntregado}" onclick="tpVerEntregado()"><span>✔ Entregado: <strong>${dashNum(totEnt)}</strong> prendas · ${yaEntregadas.length} ${yaEntregadas.length === 1 ? 'talla' : 'tallas'}</span><em>${_tpVerEntregado ? 'Ocultar' : 'Ver'}</em></button>` : ''}
        ${hayTope ? `<div class="tp-chips"><button type="button" class="tp-chip tp-tope-btn${_cvTope ? ' sel' : ''}" aria-pressed="${_cvTope}" onclick="tpTopeToggle()">Tope de tela: ${_cvTope ? 'sí' : 'no'}</button></div>${_cvTope ? _tpTopeResumen(filas, selIds, esc && esc.ids) : ''}` : ''}
        ${filas.length ? '' : `<div class="tp-nota">Todo lo de ${esc ? (elegidas.length > 1 ? 'estas escuelas' : 'esta escuela') : uno ? 'este proveedor' : 'estos proveedores'} ya se entregó.</div>`}
        <div class="tp-scroll">
          ${_tpVista === 'imelda' ? _tpTablaImelda(lista, f => f.emp, f => f.libre) : `<table class="tp-tabla">
            <thead><tr><th scope="col">Prenda</th>${tallas.map(t => `<th scope="col">${dashEsc(t)}</th>`).join('')}</tr></thead>
            <tbody>${lista.map(g => `<tr><th scope="row">${dashEsc(_tpNombre(g.prenda, g.color))}</th>${tallas.map(t => celda(g, t)).join('')}</tr>`).join('')}</tbody>
          </table>`}
        </div>
        ${abierta ? _tpDetalleHtml(abierta, prov, esc && uno && abiertaF ? { nombre: esc.nombre, f: abiertaF } : null) : ''}
        <div class="tp-botones">
          <button type="button" class="btn btn-ghost" onclick="tpCambiarVista()">${ico(_tpVista === 'imelda' ? 'lista' : 'hoja')} ${_tpVista === 'imelda' ? 'Ver en cuadro' : 'Ver como Imelda'}</button>
          <button type="button" class="btn btn-ghost" onclick="tpHojaImelda()">${ico('imprimir')} Hoja para Imelda</button>
          <button type="button" class="btn btn-ghost" onclick="tpHojaCompleta()">${ico('imprimir')} Hoja completa</button>
        </div>
        <div class="tp-nota">Número grande = pedido · morado = empacadas · verde = completo${esc ? ' (con lo empacado del proveedor, si nadie ha recibido esa talla)' : ''}.${_tpVista === 'imelda' ? ` Prod. = en costura · Corte = falta cortar (del taller entero, repartido por proveedor${esc ? '; con escuelas ≈' : ''}).` : ''} Toque una talla: cuánto hay en bodega y en qué corte sale.</div>
      </div>`;
}
// Una talla abierta: lo del proveedor y lo del taller entero (bodega, costura, cortes).
function _tpDetalleHtml(f, prov, deEsc) {
  const r = dashboardCache.resumen || {};
  const m = (r.etqPrendas || []).find(x => x.prenda === f.prenda && x.color === f.color);
  const cod = m ? (m.cod_prenda === 'B' ? 'C' : m.cod_prenda) : null;
  const pf = cod ? _planVista(r).find(x => x.cod_prenda === cod && x.talla_2026 === f.talla) : null;
  const pz = Number(f.piezas) || 0, e = _tpEmp(f);
  const faltanB = Math.max(0, (Number(f.bolsas) || 0) - (Number(f.impresas) || 0));
  const quien = TP_NOMBRE[prov.codigo] || prov.nombre || '';
  const estado = _tpEntregada(f) ? ' · ✔ entregado a la escuela' : !f.activo ? ' · todavía no lleva etiqueta' : faltanB > 0 ? ` · faltan ${dashNum(faltanB)} ${faltanB === 1 ? 'bolsa' : 'bolsas'}` : ' · ✓ completo';
  let taller = '';
  if (pf) {
    const pedido = Number(pf.pedido) || 0, falta = Number(pf.falta_hacer) || 0, fuera = Number(pf.fuera) || 0;
    const libre = pf.bodega_libre != null ? (Number(pf.bodega_libre) || 0) : Math.max(0, pedido - falta - fuera);
    const costura = Math.min(Number(pf.en_proceso) || 0, falta), sin = Number(pf.falta_iniciar) || 0;
    const sinEnt = Number(pf.sin_entrada) || 0;
    const cortes = (sin > 0 || costura > 0) ? _urgeCortes(cod, f.talla) : [];
    taller = `
          <div class="tp-det-tit">Taller entero (los 3 proveedores)</div>
          <div class="tp-nums">
            <div><strong>${dashNum(pedido)}</strong><small>Pedido</small></div>
            <div><strong style="color:${CV_MORADO}">${dashNum(fuera)}</strong><small>Empacadas</small></div>
            <div><strong style="color:${CV_VERDE}">${dashNum(libre)}</strong><small>En bodega sin etiqueta</small></div>
            <div><strong style="color:#B7791F">${dashNum(costura)}</strong><small>En costura</small></div>
            <div><strong style="color:${DASH_NARANJA}">${dashNum(sin)}</strong><small>Sin empezar</small></div>
          </div>
          ${sinEnt > 0 ? `<div class="tp-alerta">⚠ ${dashNum(sinEnt)} con etiqueta sin entrada a bodega</div>` : ''}
          ${cortes.map(c => `
          <div class="urge-corte">
            <span><strong>${dashEsc(c.codigo)}</strong><small>${c.porTela} por tela${c.capas ? ` · ${dashNum(c.capas)} telas` : ''}</small></span>
            <button type="button" class="btn btn-primary" onclick="urgeTender('${c.id}')">${ico('tijera')} Tender</button>
          </div>`).join('')}
          ${!cortes.length && sin > 0 ? `<div class="tp-nota">${dashboardCache.trazosFallo ? 'No se pudo ver en qué corte sale (sin señal).' : 'No sale en ningún corte pendiente del plan.'}</div>` : ''}`;
  }
  return `
        <div class="tp-det">
          <div class="tp-det-cab"><strong>${dashEsc(_tpNombre(f.prenda, f.color))} ${dashEsc(f.talla)}</strong><button type="button" class="tj-accion" onclick="tpCerrar()">Cerrar</button></div>
          ${deEsc ? `<div class="tp-det-prov">${dashEsc(deEsc.nombre)}: <strong>${dashNum(deEsc.f.piezas)}</strong> prendas = <strong>${dashNum(deEsc.f.bolsas)} ${deEsc.f.bolsas === 1 ? 'bolsa' : 'bolsas'}</strong>${deEsc.f.libre && deEsc.f.emp > 0 ? (deEsc.f.emp >= deEsc.f.piezas ? ' · ✓ ya están empacadas' : ` · ${dashNum(deEsc.f.emp)} prendas empacadas`) : ''}${deEsc.f.entregadas ? ` · entregadas <strong>${dashNum(deEsc.f.entregadas)}</strong>` : ''}</div>` : ''}
          <div class="tp-det-prov">${dashEsc(quien)}${deEsc ? ' (todas sus escuelas)' : ''}: pedido <strong>${dashNum(pz)}</strong> · empacadas <strong>${dashNum(e)}</strong>${estado}</div>
          ${taller}
          ${f.activo && prov.id ? `<button type="button" class="btn btn-ghost tp-ir-etq" onclick="tpIrEtiquetas('${prov.id}','${dashEsc(_tpClave(f))}')">${ico('etiqueta')} Etiquetas de esta talla</button>` : ''}
        </div>`;
}

// ─── Tallas especiales en Inicio (Javier, 4-dic: «a la mano», «más visible») ─
// Tarjeta propia: cuántos alumnos con medida propia hay y un botón por
// proveedor con su número; tocarlo abre la lista de ese proveedor.
const TP_EMPRESA = { AMERICA: 'AME', IMIS: 'IMIS', NELSON: 'JAV' };   // proveedor.codigo → talla_especial.empresa
function espIr(provId) {
  if (provId) provRecordar(provId);
  contratosIr('especiales');
}
// v3.87 (Javier, 17-dic): entrar directo a las etiquetas de tallas especiales, en Empaque.
function espEmpacar() { window._etqHintEsp = true; abrirPestana('etiquetas'); document.body.classList.add('modo-paso'); }
function _renderEspecialesInicio() {
  const r = dashboardCache.resumen || {};
  const esp = r.esp || [];
  if (!esp.length) return '';
  const sinTalla = f => !String(f.talla == null ? '' : f.talla).trim();
  const sin = esp.filter(sinTalla).length;
  // 26-dic (Javier: «las tallas especiales que ya fueron entregadas, ahí aparece como
  // principales»): la tarjeta sale en Inicio solo mientras falte algún alumno por sacar.
  // Es la misma cuenta de Empacar → «Tallas especiales» (allí queda «✔ ya salieron todas»).
  const faltan = esp.filter(f => !f.etiqueta_impresa_en).length;
  if (!faltan) return '';
  const provs = (r.proveedores || []).filter(p => TP_EMPRESA[p.codigo]).sort((a, b) => _tpOrden(a.codigo) - _tpOrden(b.codigo));
  const botones = provs.map(p => {
    const suyos = esp.filter(f => f.empresa === TP_EMPRESA[p.codigo]);
    if (!suyos.length) return '';
    const s = suyos.filter(sinTalla).length;
    return `<button type="button" class="esp-prov" onclick="espIr('${p.id}')"><b>${dashNum(suyos.length)}</b><span>${dashEsc(TP_NOMBRE[p.codigo] || p.nombre || p.codigo)}</span>${s ? `<small>${s} sin talla</small>` : ''}</button>`;
  }).join('');
  const ab = iniAbierta('esp');
  return `
      <div class="card tj esp-card${ab ? '' : ' sec-cerrada'}">
        ${iniCab('esp', 'regla', 'azul', 'Tallas especiales', `${sin ? `<small class="sec-alerta">${sin} sin talla · </small>` : ''}<small>faltan </small>${dashNum(faltan)}<small> de ${dashNum(esp.length)}</small>`)}
        ${!ab ? '' : `<div class="esp-total"><strong>${dashNum(esp.length)} alumnos con medida propia</strong>${sin ? ` · <span style="color:#B45309;font-weight:700">${sin} sin talla</span>` : ' · todos con talla'}</div>
        <button type="button" class="esp-empacar" onclick="espEmpacar()">${ico('etiqueta')}<span><strong>Empacar tallas especiales</strong><small>Qué hay, qué buscar y su etiqueta</small></span></button>`}
      </div>`;
}

// ─── «Para revisar» (2026): etiquetas sin entrada a bodega y lo que urge ─
// Imprimir sin entrada no se bloquea (Javier, 3-dic: «que lean la advertencia
// y que quede marcado, porque puede haber errores de conteo»): se avisa aquí.
let _urgeVer = false;
function urgeVerToggle() { _urgeVer = !_urgeVer; _revisarPintar(); }
function _revisarPintar() {
  const el = document.getElementById('dash-revisar');
  if (el) el.innerHTML = dashboardCache.cv2026 ? _renderParaRevisar() : '';
}
function _renderParaRevisar() {
  const r = dashboardCache.resumen || {};
  const plan = _planVista(r);
  const sinEnt = plan.filter(f => (Number(f.sin_entrada) || 0) > 0)
    .sort((a, b) => (Number(b.sin_entrada) || 0) - (Number(a.sin_entrada) || 0));
  const urge = plan.filter(f => (Number(f.falta_iniciar) || 0) > 0)
    .sort((a, b) => (Number(b.falta_iniciar) || 0) - (Number(a.falta_iniciar) || 0)).slice(0, 4);
  if (!sinEnt.length && !urge.length) return '';
  const tecla = `onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"`;
  const filasSin = sinEnt.map(f => `
        <div class="rv-fila" role="button" tabindex="0" ${tecla} onclick="cvVerBultos('${dashEsc(f.cod_prenda)}','${dashEsc(f.talla_2026)}')" title="Ver los bultos de esta talla">
          <span class="rv-txt"><b>${dashEsc(dashPrendaNombre(f.cod_prenda))} ${dashEsc(f.talla_2026)}</b> · con etiqueta sin entrada a bodega
            <small>${dashNum(f.empacado)} con etiqueta · ${dashNum(f.en_bodega)} entraron${f.contado === false ? ' · la bodega de esta prenda no se ha contado este año' : ''}</small></span>
          <span class="rv-tag">${dashNum(f.sin_entrada)}</span>
        </div>`).join('');
  // «Camisa blanca T16 · T14 · T20»: cada prenda se dice una vez
  let resumen = '', ant = null;
  for (const f of urge) {
    resumen += (resumen ? ' · ' : '') + (f.cod_prenda === ant ? '' : dashPrendaNombre(f.cod_prenda) + ' ') + f.talla_2026;
    ant = f.cod_prenda;
  }
  const max = Math.max(...urge.map(f => Number(f.falta_iniciar) || 0), 1);
  const filasUrge = !urge.length ? '' : `
        <div class="rv-fila" role="button" tabindex="0" aria-expanded="${_urgeVer}" ${tecla} onclick="urgeVerToggle()">
          <span class="rv-txt"><b>Urge empezar</b> · ${dashEsc(resumen)}<small class="solo-asistencia">Las tallas con más piezas sin empezar: toque para ver en qué corte salen.</small></span>
          <span class="fl-flecha${_urgeVer ? ' abierta' : ''}" style="font-size:18px">${ico('ir')}</span>
        </div>
        ${_urgeVer ? urge.map(f => _urgeFilaHtml(f, max)).join('') : ''}`;
  const ab = iniAbierta('rev');
  return `
      <div class="card tj rv-card${ab ? '' : ' sec-cerrada'}">
        ${iniCab('rev', 'alerta', 'naranja', 'Para revisar', `<span class="rv-tag">${sinEnt.length + (urge.length ? 1 : 0)}</span>`,
          `<button type="button" class="tj-accion" onclick="dashVerPlan()">Plan ${ico('ir')}</button>`)}
        ${ab ? filasSin + filasUrge : ''}
      </div>`;
}

// ─── «Qué urge»: las tallas con más piezas sin empezar (ni cortadas) ──
// Tocar una talla la abre: sus números y en qué corte pendiente sale, con
// el botón para ir a tender ese corte. Solo una abierta a la vez.
let _urgeAbierta = null;
function urgeToggle(k) {
  _urgeAbierta = _urgeAbierta === k ? null : k;
  urgePintar();
}
function urgePintar() {
  // 2026: Urge va dentro de «Para revisar» y la talla abierta en «Tallas por
  // proveedor» también muestra sus cortes: se repintan las dos.
  if (dashboardCache.cv2026) { _revisarPintar(); _tallasPintar(); _focoPintar(); return; }
  const el = document.getElementById('dash-urge');
  const r = dashboardCache.resumen || {};
  if (el) el.outerHTML = _renderQueUrge(r.plan);
}
// Cortes pendientes donde sale esa prenda y talla: [{id, codigo, porTela, capas}]
function _urgeCortes(cod, talla) {
  const n = String(talla || '').replace(/^T/, '');
  const out = [];
  for (const t of dashboardCache.trazosPend || []) {
    let porTela = 0;
    const re = /(FCE|FB|PB|CC|C|B|P|F|S)(\d{1,2}|\dX)(?:×(\d+))?/g;
    let m;
    while ((m = re.exec(String(t.tallas_tendido || '')))) {
      if (codPedido2026(m[1]) === cod && m[2] === n) porTela += Number(m[3]) || 1;
    }
    if (porTela > 0) out.push({ id: t.id, codigo: t.codigo_corte, porTela, capas: Number(t.capas) || 0 });
  }
  return out;
}
function urgeTender(trazoId) {
  if (typeof tenderTrazo === 'function') tenderTrazo(trazoId);
  document.body.classList.add('modo-paso');
}
function _renderQueUrge(plan) {
  const filas = (plan || []).filter(f => (Number(f.falta_iniciar) || 0) > 0)
    .sort((a, b) => (Number(b.falta_iniciar) || 0) - (Number(a.falta_iniciar) || 0)).slice(0, 4);
  if (!filas.length) return '<div id="dash-urge"></div>';
  const max = Math.max(...filas.map(f => Number(f.falta_iniciar) || 0), 1);
  return `
      <div class="card tj" id="dash-urge">
        <div class="tj-cab">
          <span class="tj-ico tj-naranja">${ico('reloj')}</span>
          <h2>Urge<span class="solo-asistencia"> · toque una talla para ver en qué corte sale</span></h2>
          <button type="button" class="tj-accion" onclick="dashVerPlan()">Plan ${ico('ir')}</button>
        </div>
        <div class="solo-asistencia" style="padding:4px 12px 0;font-size:12px;color:#666">Las tallas con más piezas sin empezar: lo que conviene cortar después.</div>
        ${filas.map(f => _urgeFilaHtml(f, max)).join('')}
      </div>`;
}
// Una talla de «Urge»: tocarla la abre con sus números y en qué corte
// pendiente sale. La usan «Urge» (antes) y «Para revisar» (2026).
function _urgeFilaHtml(f, max) {
  const k = f.cod_prenda + '|' + f.talla_2026;
  const abierta = _urgeAbierta === k;
  const pedido = Number(f.pedido) || 0, falta = Number(f.falta_hacer) || 0, sin = Number(f.falta_iniciar) || 0;
  const listo = Math.max(0, pedido - falta), costura = Math.min(Number(f.en_proceso) || 0, falta);
  let detalle = '';
  if (abierta) {
    const cortes = _urgeCortes(f.cod_prenda, f.talla_2026);
    detalle = `
        <div class="av-detalle">
          <div class="av-nums">
            <div><strong style="color:${DASH_NARANJA}">${dashNum(sin)}</strong><small>Sin empezar</small></div>
            <div><strong style="color:#B7791F">${dashNum(costura)}</strong><small>En costura</small></div>
            <div><strong style="color:${CV_VERDE}">${dashNum(listo)}</strong><small>En bodega</small></div>
            <div><strong>${dashNum(pedido)}</strong><small>Pedido</small></div>
          </div>
          ${f.contado === false ? '<div style="font-size:12px;color:#8a4b00;margin-top:6px">La bodega de esta prenda no se ha contado este año: puede haber piezas que bajen este número.</div>' : ''}
          ${cortes.length ? cortes.map(c => `
          <div class="urge-corte">
            <span><strong>${dashEsc(c.codigo)}</strong><small>${c.porTela} por tela${c.capas ? ` · ${dashNum(c.capas)} telas` : ''}</small></span>
            <button type="button" class="btn btn-primary" onclick="event.stopPropagation();urgeTender('${c.id}')">${ico('tijera')} Tender</button>
          </div>`).join('') : `
          <div class="urge-corte">
            <span><strong>${dashboardCache.trazosFallo ? 'No se pudo ver' : 'Sin corte pendiente'}</strong><small>${dashboardCache.trazosFallo ? 'Sin señal: no se sabe en qué tendido sale' : 'No sale en ningún tendido del plan'}</small></span>
            <button type="button" class="btn btn-ghost" onclick="event.stopPropagation();dashVerPlan()">Plan ›</button>
          </div>`}
        </div>`;
  }
  return `
      <div class="av-fila${abierta ? ' abierta' : ''}" role="button" tabindex="0" aria-expanded="${abierta}" onclick="urgeToggle('${k}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();urgeToggle('${k}')}">
        <div class="av-cab">
          <span class="av-nombre"><span class="fl-flecha${abierta ? ' abierta' : ''}">${ico('ir')}</span>${dashEsc(dashPrendaNombre(f.cod_prenda))} ${dashEsc(f.talla_2026)}${f.contado === false ? ' <span style="font-size:10.5px;font-weight:400;color:#8a4b00">· sin contar</span>' : ''}</span>
          <span class="av-falta"><strong>${dashNum(sin)}</strong><span class="solo-asistencia"> sin empezar de ${dashNum(pedido)}</span></span>
        </div>
        <div class="av-barra"><div style="width:${(100 * sin / max).toFixed(2)}%;background:#E8853A"></div></div>
        ${detalle}
      </div>`;
}

// ─── «Listo para empacar»: escuelas a las que ya se les puede empacar
// algo con lo que hay en bodega (el mismo cálculo de 🧺 Empaque). Varias
// escuelas pueden contar las mismas piezas: es «lo que se podría», no un reparto.
async function cargarListoEmpacar() {
  const el = document.getElementById('dash-listo-empacar');
  if (!el || typeof emqCargarCant !== 'function') return;
  try {
    const ctx = await emqCargarCant(null);
    const escuelas = (dashboardCache.resumen && dashboardCache.resumen.escuelas) || [];
    const filas = [];
    for (const e of escuelas) {
      if (!ctx.escuelasPedido.has(e.id)) continue;
      if (_dashEmpresa && dashboardCache.empEsc && dashboardCache.empEsc.get(e.id) !== _dashEmpresa) continue;
      const s = emqSumar(emqLineasEscuela(ctx, e.id));
      if (s.puede > 0) filas.push({ id: e.id, nombre: e.alias || e.nombre, puede: s.puede, falta: s.falta });
    }
    filas.sort((a, b) => b.puede - a.puede);
    dashboardCache.listoPorEsc = new Map(filas.map(f => [f.id, f.puede]));
    _avPintarListo();
    // La tarjeta «Listo» se quitó de Inicio (Javier, 19-nov: repetía la lista
    // de escuelas). El número «se pueden empacar ya» queda en cada fila de
    // «Escuelas» (lo pinta _avPintarListo).
    const el2 = document.getElementById('dash-listo-empacar');
    if (el2) el2.innerHTML = '';
  } catch (e) {
    console.warn('[inicio] listo para empacar:', e && e.message || e);
  }
}
function dashEmpacarEscuela(escId) {
  window._emqHintEscuela = escId;
  abrirPestana('empaque');
  document.body.classList.add('modo-paso');
}

// ─── Empaque y entrega por prenda (solo si ya hay algo) ──────────────
function _renderEmpaquePorPrenda(lineas) {
  const porPrenda = new Map();
  for (const l of lineas) {
    let o = porPrenda.get(l.cod);
    if (!o) { o = { cod: l.cod, sol: 0, emp: 0, ent: 0, pend: 0 }; porPrenda.set(l.cod, o); }
    o.sol += l.sol; o.emp += l.emp; o.ent += l.ent; o.pend += l.pend;
  }
  const filas = [...porPrenda.values()].sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod));
  if (!filas.some(o => o.emp > 0 || o.ent > 0)) return '';
  const td = 'padding:5px 8px;text-align:right';
  return `
      <div class="card tj">
        <div class="tj-cab">
          <span class="tj-ico tj-verde">${ico('caja')}</span>
          <h2>Empaque y entrega por prenda</h2>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#FAFAFA;font-size:11px">
              <th style="padding:6px 8px;text-align:left">Prenda</th>
              <th style="padding:6px 8px;text-align:right">Pedido</th>
              <th style="padding:6px 8px;text-align:right">Empacado</th>
              <th style="padding:6px 8px;text-align:right">Entregado</th>
              <th style="padding:6px 8px;text-align:right">Falta empacar</th>
            </tr>
          </thead>
          <tbody>
            ${filas.map(o => `
            <tr style="border-top:1px solid #EEE">
              <td style="padding:5px 8px">${dashEsc(dashPrendaNombre(o.cod))}</td>
              <td style="${td}">${dashNum(o.sol)}</td>
              <td style="${td};color:var(--success-text)">${dashNum(o.emp)}</td>
              <td style="${td};color:${CV_MORADO}">${dashNum(o.ent)}</td>
              <td style="${td};color:${o.pend > 0 ? DASH_NARANJA : '#888'};font-weight:700">${dashNum(o.pend)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
}

// ─── Top escuelas con pendientes (vw_pedido_escuela de la temporada) ─
function _renderTopEscuelas(top, modo) {
  if (!top || top.length === 0) return '';
  const accion = modo === 'pedido' ? 'empacar' : 'registro';
  const ayuda = modo === 'pedido' ? 'Abrir el empaque de esta escuela' : 'Ver los alumnos de esta escuela en Registro';
  return `
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:10px">
        <div style="background:#F5F7FA;padding:8px 12px;font-weight:600">⚠ Escuelas con más por entregar</div>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#FAFAFA">
              <th style="padding:6px 8px;text-align:left">Escuela</th>
              <th style="padding:6px 8px;text-align:right">Por entregar</th>
              <th style="padding:6px 8px;text-align:right">Entregado</th>
            </tr>
          </thead>
          <tbody>
            ${top.slice(0,5).map(e => `
              <tr style="border-top:1px solid #EEE;cursor:pointer" onclick="_avanceEscIrA('${accion}','${e.escuela_id}')" title="${ayuda}">
                <td style="padding:6px 8px">
                  <div style="font-weight:600">${dashEsc(e.alias || e.escuela_nombre)}</div>
                  <div style="font-size:10px;color:#888">CDE ${dashEsc(e.codigo_cde)}</div>
                </td>
                <td style="padding:6px 8px;text-align:right;color:${DASH_NARANJA};font-weight:600">${dashNum(e.piezas_pendientes)}</td>
                <td style="padding:6px 8px;text-align:right">${Number(e.porcentaje_avance) || 0}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
}

// ─── Avance por escuela ───────────────────────────────────────────────
// Default colapsado (top 5) para no saturar el dashboard; expandible.
let _avanceEscColapsado = true;
function toggleAvanceEsc() {
  _avanceEscColapsado = !_avanceEscColapsado;
  renderDashboard();
}

// Velocidad por escuela: piezas empacadas en últimos 14 días / 14
const VENTANA_EMPAQUE_DIAS = 14;
function _dashVelocidades(empaquesRec) {
  const piezasPorEsc = {};
  for (const m of empaquesRec || []) {
    if (!m.escuela_id) continue;
    piezasPorEsc[m.escuela_id] = (piezasPorEsc[m.escuela_id] || 0) + (Number(m.cantidad) || 0);
  }
  for (const k of Object.keys(piezasPorEsc)) piezasPorEsc[k] /= VENTANA_EMPAQUE_DIAS;
  return piezasPorEsc;  // escuela_id → piezas/día
}

// Pronóstico de fecha: lo que falta empacar al ritmo de los últimos 14 días
function _dashPronostico(pendientes, velocidad) {
  if (pendientes > 0 && velocidad > 0) {
    const dias = Math.ceil(pendientes / velocidad);
    const fecha = new Date(Date.now() + dias*24*60*60*1000);
    const fechaLbl = fecha.toLocaleDateString('es-SV', { day:'2-digit', month:'short', year:'numeric' });
    const tasaLbl = velocidad.toFixed(1);
    return `<div style="font-size:11px;color:#26a;margin-top:4px"
        title="A ritmo de ${tasaLbl} pieza(s)/día (promedio últimos 14 días)">
        📅 Estimado: <strong>${fechaLbl}</strong> · ${dias} día(s) (${tasaLbl}/día)
      </div>`;
  }
  if (pendientes > 0) {
    return `<div style="font-size:11px;color:#888;margin-top:4px"
        title="Sin actividad de empaque en los últimos 14 días — no se puede estimar">
        📅 Estimado: sin actividad reciente
      </div>`;
  }
  return '';
}

function _dashMarcoAvance(totalEsc, mostrados, cards) {
  const colapsado = _avanceEscColapsado;
  return `
    <div class="card" style="padding:0;overflow:hidden;margin-bottom:10px">
      <div style="background:#F5F7FA;padding:8px 12px;font-weight:600;display:flex;justify-content:space-between;align-items:center">
        <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> Avance por escuela ${colapsado && totalEsc > 5 ? `(top ${mostrados} de ${totalEsc})` : `(${totalEsc})`}</span>
        ${totalEsc > 5 ? `
          <button class="btn btn-ghost btn-sm" onclick="toggleAvanceEsc()" style="font-size:11px">
            ${colapsado ? `Ver todas (${totalEsc}) ▼` : 'Colapsar ▲'}
          </button>
        ` : ''}
      </div>
      <div style="padding:8px">${cards}</div>
    </div>
  `;
}

// Temporada por cantidades: una fila por escuela (nombre, barra y lo que
// falta). Tocar la fila la abre: números, tabla por prenda y los dos botones
// que llevan a empacar o entregar ESA escuela. Solo una abierta a la vez.
let _avEscAbierta = null;
// La tarjeta «Escuelas» llega plegada: hoy se trabaja por talla para cumplir
// el contrato; el reparto por escuela se abre solo cuando hace falta.
let _avEscPlegada = true;
try { _avEscPlegada = lsLeer('escuelas_abierta') !== '1'; } catch (_) { /* sin memoria local */ }
function avEscPlegar() {
  _avEscPlegada = !_avEscPlegada;
  if (_avEscPlegada) _avEscAbierta = null;
  try { lsGuardar('escuelas_abierta', _avEscPlegada ? '0' : '1'); } catch (_) { /* sin memoria local */ }
  const el = document.getElementById('dash-avance-esc');
  if (el) el.outerHTML = _renderAvancePedido(dashboardCache.resumen || {}, dashboardCache.avLineas || []);
  _avPintarListo();
}
function avEscToggle(escId) {
  _avEscAbierta = _avEscAbierta === escId ? null : escId;
  const el = document.getElementById('dash-avance-esc');
  if (el) el.outerHTML = _renderAvancePedido(dashboardCache.resumen || {}, dashboardCache.avLineas || []);
  _avPintarListo();
}
// «Se pueden empacar ya» por escuela (lo calcula cargarListoEmpacar).
function _avPintarListo() {
  const m = dashboardCache.listoPorEsc;
  if (!m) return;
  document.querySelectorAll('[data-av-listo]').forEach(el => {
    const n = m.get(el.getAttribute('data-av-listo')) || 0;
    el.innerHTML = n > 0 ? `<strong>${dashNum(n)}</strong> listas` : '';
  });
}
function avEscIr(accion, escId) {
  _avanceEscIrA(accion, escId);
  document.body.classList.add('modo-paso');
}
function _renderAvancePedido(r, lineas) {
  if (!lineas || lineas.length === 0) return '';
  dashboardCache.avLineas = lineas;
  const escMap = new Map((r.escuelas || []).map(e => [e.id, e]));
  const byEsc = new Map();
  for (const l of lineas) {
    let o = byEsc.get(l.escuela_id);
    if (!o) {
      o = { escuela: escMap.get(l.escuela_id) || { id: l.escuela_id, nombre: 'Escuela sin nombre' },
            sol: 0, emp: 0, ent: 0, pend: 0, lineas: [] };
      byEsc.set(l.escuela_id, o);
    }
    o.sol += l.sol; o.emp += l.emp; o.ent += l.ent; o.pend += l.pend;
    o.lineas.push(l);
  }
  const lista = [...byEsc.values()];
  // Orden fijo y fácil de seguir: la que más le falta, primero
  lista.sort((a, b) => b.pend - a.pend || String(a.escuela.alias || a.escuela.nombre || '').localeCompare(String(b.escuela.alias || b.escuela.nombre || ''), 'es'));
  const pct = (v, t) => t > 0 ? 100 * v / t : 0;
  const AZ = CV_MORADO;   // entregado
  const filas = lista.map(o => {
    const e = o.escuela;
    const abierta = _avEscAbierta === e.id;
    const nombre = e.alias || e.nombre || '';
    const pctEnt = Math.floor(pct(o.ent, o.sol));
    let detalle = '';
    if (abierta) {
      const porPrenda = new Map();
      for (const l of o.lineas) {
        let q = porPrenda.get(l.cod);
        if (!q) { q = { cod: l.cod, sol: 0, emp: 0, ent: 0, pend: 0 }; porPrenda.set(l.cod, q); }
        q.sol += l.sol; q.emp += l.emp; q.ent += l.ent; q.pend += l.pend;
      }
      const prendas = [...porPrenda.values()].sort((a, b) => dashOrdenPrenda(a.cod) - dashOrdenPrenda(b.cod));
      const td = 'padding:5px 6px;text-align:right';
      detalle = `
        <div class="av-detalle">
          <div class="av-nums">
            <div><strong style="color:${DASH_NARANJA}">${dashNum(o.pend)}</strong><small>Falta</small></div>
            <div><strong style="color:${CV_VERDE}">${dashNum(o.emp)}</strong><small>Empacado</small></div>
            <div><strong style="color:${AZ}">${dashNum(o.ent)}</strong><small>Entregado</small></div>
            <div><strong>${dashNum(o.sol)}</strong><small>Pedido</small></div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px">
            <thead><tr style="font-size:11px;color:#555">
              <th style="padding:5px 6px;text-align:left">Prenda</th>
              <th style="${td}">Pedido</th><th style="${td}">Empacado</th><th style="${td}">Entregado</th><th style="${td}">Falta</th>
            </tr></thead>
            <tbody>${prendas.map(q => `
              <tr style="border-top:1px solid #ECEFF3">
                <td style="padding:5px 6px">${dashEsc(dashPrendaNombre(q.cod))}</td>
                <td style="${td}">${dashNum(q.sol)}</td>
                <td style="${td}">${dashNum(q.emp)}</td>
                <td style="${td}">${dashNum(q.ent)}</td>
                <td style="${td};font-weight:700;color:${q.pend > 0 ? DASH_NARANJA : '#888'}">${dashNum(q.pend)}</td>
              </tr>`).join('')}</tbody>
          </table>
          <div class="av-botones">
            <button type="button" class="btn btn-primary" ${o.pend > 0 ? '' : 'disabled'} onclick="event.stopPropagation();avEscIr('empacar','${e.id}')">${ico('caja')} Empacar</button>
            <button type="button" class="btn btn-success" ${o.emp > 0 ? '' : 'disabled'} onclick="event.stopPropagation();avEscIr('entrega','${e.id}')">${ico('camion')} Entregar</button>
          </div>
          <div class="solo-asistencia" style="font-size:12px;color:#666;margin-top:6px">«Empacar» abre el empaque de esta escuela. «Entregar» se activa cuando ya hay piezas empacadas.</div>
        </div>`;
    }
    return `
      <div class="av-fila${abierta ? ' abierta' : ''}" role="button" tabindex="0" aria-expanded="${abierta}" onclick="avEscToggle('${e.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();avEscToggle('${e.id}')}">
        <div class="av-cab">
          <span class="av-nombre"><span class="fl-flecha${abierta ? ' abierta' : ''}">${ico('ir')}</span>${dashEsc(nombre)}</span>
          <span class="av-listo" data-av-listo="${e.id}"></span>
          <span class="av-falta"><strong>${dashNum(o.pend)}</strong><span class="solo-asistencia"> faltan</span></span>
        </div>
        <div class="av-barra" title="${pctEnt}% entregado">
          <div style="width:${pct(o.ent, o.sol).toFixed(2)}%;background:${AZ}"></div>
          <div style="width:${pct(o.emp, o.sol).toFixed(2)}%;background:${CV_VERDE}"></div>
        </div>
        ${detalle}
      </div>`;
  }).join('');
  const faltan = lista.reduce((t, o) => t + o.pend, 0);
  const plegada = _avEscPlegada;
  return `
    <div class="card tj" id="dash-avance-esc">
      <div class="tj-cab" role="button" tabindex="0" aria-expanded="${!plegada}" style="cursor:pointer" onclick="avEscPlegar()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();avEscPlegar()}">
        <span class="tj-ico tj-azul">${ico('escuela')}</span>
        <h2>Escuelas<span style="font-weight:400;font-size:12.5px;color:var(--tinta2,#667)"> · ${dashNum(lista.length)} · faltan ${dashNum(faltan)}</span><span class="solo-asistencia">${plegada ? ' · toque para ver el reparto por escuela' : ' · toque una para ver su detalle'}</span></h2>
        ${plegada ? '' : `<span class="tj-leyenda"><span><i style="background:${AZ}"></i>entregado</span><span><i style="background:${CV_VERDE}"></i>empacado</span></span>`}
        <span class="fl-flecha${plegada ? '' : ' abierta'}" style="font-size:18px">${ico('ir')}</span>
      </div>
      ${plegada ? '' : filas}
    </div>`;
}

// Temporadas con alumnos (2025): embudo por alumno
// Computa por escuela: pendientes / acaparados (pool disp) / empacados /
// entregados, % avance y dibuja una card por cada una.
function _renderAvancePorEscuela(r) {
  const alumnos = r.alumnos || [];
  const escuelas = r.escuelas || [];
  const pool = r.pool || [];
  if (alumnos.length === 0 || escuelas.length === 0) return '';

  // Computar por escuela
  const byEsc = {};
  for (const e of escuelas) {
    byEsc[e.id] = {
      escuela: e, total: 0,
      pendientes: 0, empacados: 0, entregados: 0, sinTallar: 0,
      acaparados: 0,
    };
  }
  for (const a of alumnos) {
    const o = byEsc[a.escuela_id];
    if (!o) continue;
    // total = alumnos del esc
    o.total++;
    // Por pieza top
    const evaluar = (talla, estado) => {
      if (!talla) { o.sinTallar++; return; }
      if (estado === 'entregado') o.entregados++;
      else if (estado === 'empacado') o.empacados++;
      else o.pendientes++;
    };
    evaluar(a.talla_top_key, a.estado_top);
    evaluar(a.talla_bottom_key, a.estado_bottom);
  }
  for (const p of pool) {
    const o = byEsc[p.escuela_id];
    if (!o) continue;
    o.acaparados += Math.max(0, (Number(p.cantidad_acaparada)||0) - (Number(p.cantidad_consumida)||0));
  }
  const vel = _dashVelocidades(r.empaquesRec);
  const conPronostico = r.tempSel === r.tempActiva;  // en temporadas pasadas no se estima
  for (const o of Object.values(byEsc)) {
    o.velocidad = vel[o.escuela.id] || 0;  // piezas/día
  }
  // Filtrar escuelas sin alumnos
  let lista = Object.values(byEsc).filter(o => o.total > 0);
  // % avance = entregados / piezas posibles (total * 2)
  for (const o of lista) {
    const piezas = o.total * 2;
    o.pct = piezas > 0 ? Math.round(100 * o.entregados / piezas) : 0;
    o.pctEmpaque = piezas > 0 ? Math.round(100 * (o.empacados + o.entregados) / piezas) : 0;
  }
  // Orden: % avance asc (más atrasadas primero)
  lista.sort((a,b) => a.pct - b.pct || b.pendientes - a.pendientes);

  if (lista.length === 0) return '';
  const totalEsc = lista.length;
  const mostrar = _avanceEscColapsado ? lista.slice(0, 5) : lista;

  const cards = mostrar.map(o => {
    const e = o.escuela;
    const alias = e.alias || e.nombre || '';
    const cde = e.codigo_cde ? `CDE ${dashEsc(e.codigo_cde)}` : '';
    const barraColor = o.pct >= 100 ? 'var(--verde)' : (o.pct > 50 ? 'var(--azul)' : (o.pct > 0 ? DASH_NARANJA : '#ccc'));
    return `
      <div class="card" style="padding:10px;margin-bottom:8px">
        <div style="display:flex;justify-content:space-between;align-items:start;gap:8px">
          <div style="flex:1;min-width:0">
            <div style="font-weight:700;font-size:13px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${dashEsc(alias)}</div>
            <div style="font-size:10px;color:#888">${cde} · ${o.total} alumnos</div>
          </div>
          <div style="font-size:18px;font-weight:700;color:${barraColor};white-space:nowrap">${o.pct}%</div>
        </div>
        <!-- Embudo (numbers) -->
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;font-size:11px">
          <span style="background:#FFF4E6;color:#a85;padding:2px 6px;border-radius:4px"><strong>${o.pendientes}</strong> pend</span>
          ${o.acaparados > 0 ? `<span style="background:#FFF9E6;color:#a82;padding:2px 6px;border-radius:4px"><strong>${o.acaparados}</strong> acap</span>` : ''}
          <span style="background:#E0F4E5;color:#2a6;padding:2px 6px;border-radius:4px"><strong>${o.empacados}</strong> emp</span>
          <span style="background:#E8F0FA;color:#26a;padding:2px 6px;border-radius:4px"><strong>${o.entregados}</strong> entr</span>
          ${o.sinTallar > 0 ? `<span style="background:#FFEEEE;color:#c44;padding:2px 6px;border-radius:4px"><strong>${o.sinTallar}</strong> sin tallar</span>` : ''}
        </div>
        <!-- Barra de avance -->
        <div style="background:#EEE;height:6px;border-radius:3px;margin-top:6px;overflow:hidden">
          <div style="background:${barraColor};height:100%;width:${o.pct}%"></div>
        </div>
        ${conPronostico ? _dashPronostico(o.pendientes, o.velocidad) : ''}
        <!-- Atajos -->
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px">
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('registro','${e.id}')" style="font-size:11px;padding:4px 8px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lista"/></svg> Registro</button>
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('empacar','${e.id}')" style="font-size:11px;padding:4px 8px" title="Sesión de empaque: marcar piezas, reservar o empacar"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> Empacar</button>
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('entrega','${e.id}')" style="font-size:11px;padding:4px 8px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-camion"/></svg> Entrega</button>
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('lista','${e.id}')" style="font-size:11px;padding:4px 8px" title="Descargar PDF de la lista de empaque"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-imprimir"/></svg> Lista</button>
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('resumen','${e.id}')" style="font-size:11px;padding:4px 8px" title="Descargar resumen ejecutivo PDF (2 hojas)"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-hoja"/></svg> Resumen</button>
          <button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('bolsa','${e.id}')" style="font-size:11px;padding:4px 8px" title="Etiquetas grandes para bolsa (2 por hoja)"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-etiqueta"/></svg> Bolsa</button>
        </div>
      </div>
    `;
  }).join('');

  return _dashMarcoAvance(totalEsc, mostrar.length, cards);
}

// Atajos: cambia de tab y prefila el filtro de escuela según la acción
function _avanceEscIrA(accion, escId) {
  if (accion === 'registro') {
    if (typeof alumnosGlobalCache !== 'undefined') {
      alumnosGlobalCache.filtroEscuelas = [escId];
      alumnosGlobalCache.busqueda = '';
      alumnosGlobalCache.filtroEstado = '';
    }
    if (typeof switchTab === 'function') switchTab('registro');
    setTimeout(() => {
      if (typeof alumnosGlobalCache !== 'undefined' && alumnosGlobalCache.cargado
          && typeof renderAlumnosGlobal === 'function') renderAlumnosGlobal();
      else if (typeof initAlumnosGlobal === 'function') initAlumnosGlobal();
    }, 50);
    return;
  }
  // Fase 2 empaque unificado: acaparar y empacar van a la SESIÓN DE EMPAQUE
  // con la escuela ya elegida (reservar vive adentro como 🔒 Reservar).
  if (accion === 'acaparar' || accion === 'empacar') {
    window._emqHintEscuela = escId;
    if (typeof switchTab === 'function') switchTab('empaque');
    return;
  }
  if (accion === 'lista') {
    if (typeof descargarListaEmpaquePDF === 'function') {
      descargarListaEmpaquePDF(escId);
    } else {
      alert('Función no disponible. Recargue la página.');
    }
    return;
  }
  if (accion === 'resumen') {
    if (typeof descargarResumenEjecutivoPDF === 'function') {
      descargarResumenEjecutivoPDF(escId);
    } else {
      alert('Función no disponible. Recargue la página.');
    }
    return;
  }
  if (accion === 'bolsa') {
    if (typeof descargarEtiquetasBolsaPDF === 'function') {
      descargarEtiquetasBolsaPDF(escId);
    } else {
      alert('Función no disponible. Recargue la página.');
    }
    return;
  }
  if (accion === 'entrega') {
    if (typeof switchTab === 'function') switchTab('bodega');
    setTimeout(() => {
      if (typeof abrirEntregaModal === 'function') {
        // La escuela se elige DESPUÉS de que la lista esté llena (antes se
        // esperaba 0.4 s a ciegas y con señal lenta el modal abría vacío).
        Promise.resolve(abrirEntregaModal()).then(() => {
          const sel = document.getElementById('ent-escuela');
          if (sel) { sel.value = escId; if (typeof onEntregaEscuelaCambio === 'function') onEntregaEscuelaCambio(); }
        });
      }
    }, 100);
    return;
  }
}
