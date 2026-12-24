// ══════════════════════════════════════════════════════════════════════
// REGISTRO POR CANTIDAD (temporada 2026 en adelante)
// El MINED manda el pedido por escuela × prenda × talla (tabla `pedido`),
// SIN lista de alumnos. Registro muestra, por escuela:
//   · el pedido por prenda y talla: pedido · empacado · entregado · falta
//   · los alumnos de TALLA ESPECIAL (tabla `talla_especial`, los únicos con
//     nombre): talla, medidas, estado y observaciones, editables fila por fila.
// Más una vista global «📏 Especiales» con filtros y descarga en CSV.
//
// Las cuentas son las de Inicio (dashboard.js): pedidoDeTemporada,
// acaparadoTodo, tallaEquivalencias y avancePedidoTemporada. Acá no se
// recalcula nada por otro camino.
// Las temporadas CON alumnos (2025) siguen en alumnos_global.js.
// ══════════════════════════════════════════════════════════════════════

const TESP_ESTADOS = [
  { val: 'pendiente',     txt: 'Pendiente',     sing: 'pendiente',     plural: 'pendientes',    ico: '⏳', bg: '#FFF4E6', fg: '#8A5300' },
  { val: 'tallado',       txt: 'Tallado',       sing: 'tallado',       plural: 'tallados',      ico: '📏', bg: '#E8F0FA', fg: '#1F4E79' },
  { val: 'en_confeccion', txt: 'En confección', sing: 'en confección', plural: 'en confección', ico: '🧵', bg: '#F3E8FD', fg: '#6A1B9A' },
  { val: 'entregado',     txt: 'Entregado',     sing: 'entregado',     plural: 'entregados',    ico: '✅', bg: '#E0F4E5', fg: '#1B5E20' },
];
const TESP_MEDIDAS = [
  { campo: 'cintura',      txt: 'Cintura',      corto: 'Cint.' },
  { campo: 'cadera',       txt: 'Cadera',       corto: 'Cad.' },
  { campo: 'largo_abajo',  txt: 'Largo abajo',  corto: 'L. abajo' },
  { campo: 'pecho',        txt: 'Pecho',        corto: 'Pecho' },
  { campo: 'largo_arriba', txt: 'Largo arriba', corto: 'L. arriba' },
];
const TESP_EMPRESAS = ['IMIS', 'JAV', 'AME'];
const TESP_SELECT = 'id,temporada_id,escuela_id,empresa,grado,sexo,nie,nombre,talla,' +
  'cintura,cadera,largo_abajo,pecho,largo_arriba,estado,observaciones,creado_en,actualizado_en';

let regCant = {
  temporadaId: null,
  vista: 'escuelas',        // 'escuelas' | 'especiales'
  escuelaSel: null,         // escuela con la ficha abierta (null = lista)
  busqEsc: '',
  lineas: [],               // avancePedidoTemporada: escuela × prenda × talla
  contratos: [],
  pedidoFilas: [],          // filas de la orden de pedido (escuela, contrato, prenda, talla)
  tela: [],                 // rollos que dio el MINED (tela_rollo)
  sub: 'orden',             // 2026 · Contratos: 'orden' | 'tela' | 'pago'
  escuelas: new Map(),      // id → escuela
  esp: [],                  // filas de talla_especial de la temporada
  fallidos: [],
  filtroEstado: '',
  filtroEmpresa: '',
  busqEsp: '',
  abiertos: new Set(),      // filas especiales con el formulario abierto
  borradores: new Map(),    // id → { campo: valor } todavía sin guardar
  guardando: new Set(),
  nuevoPara: null,          // escuela con el formulario «Agregar» abierto
  nuevo: {},
  cargado: false,
  seq: 0,
  scrollLista: 0,
  enfocar: null,            // fila a resaltar después de pintar
};

function rcEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Para buscar sin importar tildes ni mayúsculas (PEÑATE = penate)
function rcNorm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
function rcNum(n) {
  return typeof dashNum === 'function' ? dashNum(n) : String(Number(n) || 0);
}

// ── Carga ─────────────────────────────────────────────────────────────

async function initRegistroCantidad(tempId) {
  const _busca = window._espBusca; window._espBusca = null;
  const cont = document.getElementById('registro-cant-contenido');
  if (!cont) return;
  if (regCant.temporadaId !== tempId) {
    Object.assign(regCant, {
      vista: 'escuelas', escuelaSel: null, busqEsc: '', busqEsp: '', sub: 'orden',
      filtroEstado: '', filtroEmpresa: '', abiertos: new Set(), borradores: new Map(),
      nuevoPara: null, nuevo: {}, cargado: false, esp: [], lineas: [],
    });
  }
  if (_busca != null) regCant.busqEsp = _busca;   // v3.93: llega de la ficha de Empaque buscando al alumno
  regCant.temporadaId = tempId;
  const seq = ++regCant.seq;
  if (!regCant.cargado) {
    cont.innerHTML = '<div class="text-muted" style="padding:20px;text-align:center">Cargando pedido y tallas especiales…</div>';
  }

  const tareas = [
    ['pedido',   () => pedidoDeTemporada(tempId)],
    ['acap',     () => acaparadoTodo()],
    ['equiv',    () => tallaEquivalencias()],
    ['escuelas', () => cachedFetch('registro-escuelas',
      () => supaFetchAll('escuela', '?select=id,alias,nombre,codigo_cde&order=nombre'),
      { ttl: 300_000, group: 'escuelas' })],
    ['esp',      () => supaFetchAll('talla_especial', `?temporada_id=eq.${tempId}&estado=neq.excluido&select=${TESP_SELECT}&order=nombre`)],
    // Tela que dio el MINED (la misma consulta de Inicio): Contratos → Tela
    ['tela',     () => cachedFetch('dashboard-tela',
      () => supaFetchAll('tela_rollo', '?select=escuela_id,color,yardas,yardas_disponibles,fecha_retiro'),
      { ttl: 60_000, group: 'tela' })],
    // v3.75 · Cuenta de tela por lista (aparte de los rollos): Contratos → Tela
    ['ctela',    async () => {
      const temps = await temporadasLista().catch(() => []);
      const anio = ((temps || []).find(t => t.id === tempId) || {}).anio || 2026;
      const [plan, etqCuenta, etqPrendas, proveedores, telaPapel] = await Promise.all([
        supaFetch('vw_plan_produccion', 'GET', null, '?select=cod_prenda,talla_2026,pedido,falta_iniciar'),
        supaFetch('vw_etiqueta_bolsa_cuenta', 'GET', null, `?temporada_id=eq.${tempId}&select=proveedor_id,prenda,color,talla,activo,piezas,impresas&limit=1000`),
        supaFetch('etiqueta_bolsa_prenda', 'GET', null, '?select=prenda,color,cod_prenda'),
        supaFetch('proveedor', 'GET', null, '?activo=eq.true&select=id,codigo'),
        supaFetch('contrato_escuela', 'GET', null, `?anio=eq.${anio}&select=escuela_id,tela_celeste_yd,tela_blanca_yd,tela_azul_yd,tela_beige_yd`),
      ]);
      return { plan, etqCuenta, etqPrendas, proveedores, telaPapel };
    }],
  ];
  const res = await Promise.allSettled(tareas.map(([, fn]) => fn()));
  if (seq !== regCant.seq) return;   // hubo una carga más nueva: esa manda

  const d = {};
  const fallidos = [];
  tareas.forEach(([k], i) => {
    if (res[i].status === 'fulfilled') d[k] = res[i].value;
    else {
      fallidos.push(k);
      console.warn('[registro 2026]', k, 'falló:', res[i].reason && res[i].reason.message || res[i].reason);
    }
  });
  regCant.fallidos = fallidos;
  if (d.pedido || !regCant.cargado) {
    regCant.lineas = avancePedidoTemporada(d.pedido ? d.pedido.pedido : [], d.acap || [], d.equiv || []);
    regCant.contratos = d.pedido ? (d.pedido.contratos || []) : [];
    regCant.pedidoFilas = d.pedido ? (d.pedido.pedido || []) : [];
  }
  if (d.tela) regCant.tela = d.tela;
  if (d.ctela) regCant.ctela = d.ctela;
  if (d.escuelas) regCant.escuelas = new Map(d.escuelas.map(e => [e.id, e]));
  if (d.esp) regCant.esp = d.esp;
  regCant.cargado = true;

  regCantAplicarAtajos();
  renderRegistroCantidad();
}

function regCantRefrescar() {
  if (typeof invalidarCache === 'function') {
    invalidarCache('pedido');
    invalidarCache('pool');
    invalidarCache('escuelas');
  }
  if (regCant.temporadaId) initRegistroCantidad(regCant.temporadaId);
}

// Atajos desde el buscador (Ctrl+K): abrir una escuela, un alumno especial
// o la vista de especiales apenas termina de cargar.
function regCantAplicarAtajos() {
  const hEsp = window._regHintEspecial;
  const hEsc = window._regHintEscuela;
  const hVista = window._regHintVista;
  window._regHintEspecial = window._regHintEscuela = window._regHintVista = null;
  if (hEsp) {
    const r = tespFila(hEsp);
    if (r) {
      regCant.escuelaSel = r.escuela_id;
      regCant.abiertos.add(r.id);
      regCant.fichaAb = 'especiales';
      regCant.enfocar = r.id;
      return;
    }
  }
  if (hEsc && regCantEscuelasLista().some(o => o.id === hEsc)) {
    regCant.escuelaSel = hEsc;
    return;
  }
  if (hVista === 'orden' || hVista === 'tela' || hVista === 'pago' || (hVista === 'documentos' && rcEs2026()) || (hVista === 'especiales' && rcEs2026())) {   // 2026 · Contratos
    regCant.sub = hVista;
    regCant.escuelaSel = null;
    return;
  }
  if (hVista === 'especiales' || hVista === 'escuelas') {
    regCant.vista = hVista;
    regCant.escuelaSel = null;
  }
}

// ── Datos derivados ───────────────────────────────────────────────────

function regCantNombreEscuela(id) {
  const e = regCant.escuelas.get(id);
  return e ? (e.alias || e.nombre || 'Escuela sin nombre') : 'Escuela sin nombre';
}

// Escuelas de la temporada = las del pedido + las que tienen tallas especiales
function regCantEscuelasLista() {
  const by = new Map();
  const de = (id) => {
    let o = by.get(id);
    if (!o) {
      o = { id, sol: 0, emp: 0, ent: 0, pend: 0, lineas: [], esp: [] };
      by.set(id, o);
    }
    return o;
  };
  for (const l of regCant.lineas) {
    const o = de(l.escuela_id);
    o.sol += l.sol; o.emp += l.emp; o.ent += l.ent; o.pend += l.pend;
    o.lineas.push(l);
  }
  for (const r of regCant.esp) de(r.escuela_id).esp.push(r);
  for (const o of by.values()) {
    o.escuela = regCant.escuelas.get(o.id) || { id: o.id };
    o.nombre = regCantNombreEscuela(o.id);
    o.pct = o.sol > 0 ? Math.round(100 * o.ent / o.sol) : 0;
    o.pctEmp = o.sol > 0 ? Math.round(100 * o.emp / o.sol) : 0;
  }
  return [...by.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function tespFila(id) { return regCant.esp.find(r => r.id === id) || null; }
function tespEstado(val) { return TESP_ESTADOS.find(e => e.val === val) || TESP_ESTADOS[0]; }
function tespTxt(v) { return String(v == null ? '' : v).trim(); }

function tespConteo(filas) {
  const c = { total: filas.length };
  for (const e of TESP_ESTADOS) c[e.val] = 0;
  for (const r of filas) if (r.estado in c) c[r.estado]++;
  return c;
}
// «1 pendiente», «3 pendientes»
function tespCuenta(e, n) { return n + ' ' + (n === 1 ? e.sing : e.plural); }
function tespConteoHtml(c) {
  return TESP_ESTADOS.map(e => `<span class="rc-chip" style="background:${e.bg};color:${e.fg};${c[e.val] ? '' : 'opacity:.45'}">${e.ico} ${tespCuenta(e, c[e.val])}</span>`).join('');
}

// ── Pantalla ──────────────────────────────────────────────────────────

const _RC_FALLIDOS = { pedido: 'pedido', acap: 'empacado', equiv: 'equivalencias de talla', escuelas: 'escuelas', esp: 'tallas especiales', tela: 'tela' };

function renderRegistroCantidad() {
  const cont = document.getElementById('registro-cant-contenido');
  if (!cont) return;
  const aviso = regCant.fallidos.length
    ? `<div class="alert alert-warn" style="font-size:12px">⚠ No se pudo cargar: ${regCant.fallidos.map(k => _RC_FALLIDOS[k] || k).join(', ')}. Pruebe 🔄.</div>`
    : '';
  if (regCant.escuelaSel) {
    cont.innerHTML = aviso + regCantFichaHtml(regCant.escuelaSel);
  } else if (rcEs2026()) {
    cont.innerHTML = aviso + rcContratosHtml();
  } else {
    const escuelas = regCantEscuelasLista();
    const tabs = `
      <div class="rc-tabs">
        <button class="btn btn-sm ${regCant.vista === 'escuelas' ? 'btn-primary' : 'btn-ghost'}" onclick="regCantVista('escuelas')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> Escuelas (${escuelas.length})</button>
        <button class="btn btn-sm ${regCant.vista === 'especiales' ? 'btn-primary' : 'btn-ghost'}" onclick="regCantVista('especiales')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> Especiales (${regCant.esp.length})</button>
        <button class="btn btn-sm btn-ghost" onclick="regCantRefrescar()" title="Volver a cargar" aria-label="Volver a cargar"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-recargar"/></svg></button>
      </div>`;
    cont.innerHTML = aviso + tabs + (regCant.vista === 'especiales'
      ? regCantEspecialesHtml()
      : regCantResumenHtml(escuelas) + regCantEscuelasHtml());
  }
  if (regCant.enfocar) {
    const id = regCant.enfocar;
    regCant.enfocar = null;
    const el = document.getElementById('tesp-' + id);
    if (el) {
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
      tespResaltar(id);
    }
  }
}

function regCantVista(v) {
  regCant.vista = v;
  regCant.escuelaSel = null;
  renderRegistroCantidad();
}

function regCantTemporada() {
  return ((typeof registroCache !== 'undefined' && registroCache.temporadas) || [])
    .find(t => t.id === regCant.temporadaId) || null;
}

function regCantResumenHtml(escuelas) {
  const t = regCant.temporadaId ? regCantTemporada() : null;
  const tot = escuelas.reduce((s, o) => {
    s.sol += o.sol; s.emp += o.emp; s.ent += o.ent; s.pend += o.pend; return s;
  }, { sol: 0, emp: 0, ent: 0, pend: 0 });
  const pct = tot.sol > 0 ? Math.round(100 * tot.ent / tot.sol) : 0;
  const pctEmp = tot.sol > 0 ? Math.round(100 * tot.emp / tot.sol) : 0;
  const codigos = [...new Set(regCant.contratos.map(c => c.codigo).filter(Boolean))];
  const ce = tespConteo(regCant.esp);
  return `
    <div class="card rc-card">
      <div class="rc-resumen-tit">${rcEsc(t ? (t.nombre || 'Temporada ' + t.codigo) : 'Temporada')}${codigos.length ? ` <span class="rc-sub">· Contrato ${codigos.map(rcEsc).join(', ')}</span>` : ''}</div>
      <div class="rc-sub" style="margin-bottom:6px">Sin lista de alumnos: el pedido viene por talla. Con nombre van solo las tallas especiales.</div>
      <div class="rc-kpis">
        <div><b>${rcNum(tot.sol)}</b><span>pedido</span></div>
        <div style="color:var(--success-text)"><b>${rcNum(tot.emp)}</b><span>empacado</span></div>
        <div style="color:var(--azul2)"><b>${rcNum(tot.ent)}</b><span>entregado</span></div>
        <div style="color:#C2660A"><b>${rcNum(tot.pend)}</b><span>falta empacar</span></div>
      </div>
      <div class="rc-barra" title="${pct}% entregado · ${pctEmp}% empacado">
        <div style="background:var(--azul2);width:${pct}%"></div><div style="background:var(--verde);width:${pctEmp}%"></div>
      </div>
      ${regCant.esp.length ? `
      <button class="rc-link" onclick="regCantVista('especiales')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> ${ce.total} ${ce.total === 1 ? 'talla especial' : 'tallas especiales'}: ${TESP_ESTADOS.map(e => tespCuenta(e, ce[e.val])).join(' · ')} ›</button>` : ''}
    </div>`;
}

function regCantEscuelasHtml() {
  return `
    <input type="search" class="rc-buscar" placeholder="🔍 Buscar escuela o CDE…" value="${rcEsc(regCant.busqEsc)}"
      oninput="regCantBuscarEsc(this.value)" aria-label="Buscar escuela">
    <div id="rc-esc-lista">${regCantListaEscHtml()}</div>`;
}

function regCantBuscarEsc(v) {
  regCant.busqEsc = v;
  const el = document.getElementById('rc-esc-lista');
  if (el) el.innerHTML = regCantListaEscHtml();
}

function regCantListaEscHtml() {
  const q = rcNorm(regCant.busqEsc);
  const lista = regCantEscuelasLista().filter(o => !q ||
    rcNorm(o.escuela.nombre).includes(q) || rcNorm(o.escuela.alias).includes(q) ||
    rcNorm(o.escuela.codigo_cde).includes(q));
  if (!regCant.lineas.length && !regCant.esp.length) {
    return '<div class="alert alert-info">Esta temporada todavía no tiene pedido ni tallas especiales.</div>';
  }
  if (!lista.length) return '<div class="alert alert-info">Ninguna escuela coincide.</div>';
  return lista.map(o => {
    const e = o.escuela;
    const colorPct = o.pct >= 100 ? 'var(--verde)' : (o.pct > 0 ? 'var(--azul2)' : '#999');
    const cEsp = tespConteo(o.esp);
    return `
      <button type="button" class="rc-esc" onclick="regCantAbrirEscuela('${o.id}')">
        <span class="rc-esc-top">
          <span class="rc-esc-nom"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${rcEsc(o.nombre)}</span>
          ${o.sol ? `<span class="rc-pct" style="color:${colorPct}">${o.pct}%<small>entregado</small></span>` : ''}
        </span>
        <span class="rc-sub">${e.codigo_cde ? 'CDE ' + rcEsc(e.codigo_cde) + ' · ' : ''}${o.sol ? rcNum(o.sol) + ' piezas pedidas' : 'sin pedido'}</span>
        <span class="rc-chips">
          ${o.sol ? `
          <span class="rc-chip rc-chip-falta"><b>${rcNum(o.pend)}</b> falta</span>
          <span class="rc-chip rc-chip-emp"><b>${rcNum(o.emp)}</b> empacado</span>
          <span class="rc-chip rc-chip-ent"><b>${rcNum(o.ent)}</b> entregado</span>` : ''}
          ${o.esp.length ? `<span class="rc-chip rc-chip-esp"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> <b>${o.esp.length}</b> ${o.esp.length === 1 ? 'especial' : 'especiales'}${cEsp.pendiente ? ` · ${cEsp.pendiente} pend.` : ''}</span>` : ''}
        </span>
        ${o.sol ? `<span class="rc-barra"><span style="background:var(--azul2);width:${o.pct}%"></span><span style="background:var(--verde);width:${o.pctEmp}%"></span></span>` : ''}
      </button>`;
  }).join('');
}

// ── 2026 (v3.70) · CONTRATOS ─────────────────────────────────────────
// «Las escuelas están solo por el contrato y las cantidades» y «lo que manda
// es la orden de pedido» (Javier, 3/4-dic). Por proveedor: su contrato, la
// orden de pedido (escuelas y piezas), la tela que dio el MINED y el pago.
// El proveedor elegido se recuerda en el aparato (el mismo de Inicio y de
// Etiquetas de bolsa).
const RC_PROV_NOMBRE = { JAV: 'Javier', IMIS: 'IMIS', AME: 'América' };
const RC_PROV_ORDEN = ['AME', 'IMIS', 'JAV'];
function rcEs2026() { return typeof tiOcultar2026 === 'function' && tiOcultar2026(); }
function rcProvOrden(emp) { const i = RC_PROV_ORDEN.indexOf(emp); return i < 0 ? 99 : i; }
function rcProvs() {
  const m = new Map();
  for (const c of regCant.contratos) {
    if (c.proveedor_id && !m.has(c.proveedor_id)) m.set(c.proveedor_id, { id: c.proveedor_id, emp: c.empresa });
  }
  return [...m.values()].sort((a, b) => rcProvOrden(a.emp) - rcProvOrden(b.emp));
}
function rcProvSel(provs) {
  const g = lsLeer('etq-empresa');
  return (provs.find(p => p.id === g) || provs.find(p => p.emp === 'JAV') || provs[0] || {}).id || null;
}
function rcElegirProv(id) {
  if (typeof provRecordar === 'function') provRecordar(id); else lsGuardar('etq-empresa', id);
  renderRegistroCantidad();
}
function rcSub(v) { regCant.sub = v; renderRegistroCantidad(); }
// Abre Contratos en una pestaña («tela», «orden» o «pago»).
function contratosIr(vista) {
  window._regHintVista = vista || null;
  abrirPestana('registro');
}
// «Contrato ME-03/2026 · Javier · » de una escuela (puede tener más de uno).
function rcContratoDeEsc(escId) {
  const ids = new Set(regCant.pedidoFilas.filter(p => p.escuela_id === escId).map(p => p.contrato_id));
  const cs = regCant.contratos.filter(c => ids.has(c.id));
  if (!cs.length) return '';
  return cs.map(c => `Contrato ${rcEsc(c.codigo || '')}${c.empresa ? ' · ' + rcEsc(RC_PROV_NOMBRE[c.empresa] || c.empresa) : ''}`).join(' / ') + ' · ';
}
function rcContratosHtml() {
  const provs = rcProvs();
  if (!provs.length) return '<div class="alert alert-info">Esta temporada todavía no tiene contratos.</div>';
  const sel = rcProvSel(provs);
  const contratos = regCant.contratos.filter(c => c.proveedor_id === sel);
  const ids = new Set(contratos.map(c => c.id));
  const porEsc = new Map();   // escuela → piezas de la orden de pedido
  for (const p of regCant.pedidoFilas) {
    if (ids.has(p.contrato_id)) porEsc.set(p.escuela_id, (porEsc.get(p.escuela_id) || 0) + (Number(p.cantidad_solicitada) || 0));
  }
  const piezas = [...porEsc.values()].reduce((s, n) => s + n, 0);
  // v3.99 (Javier, 19-dic: «reorganiza contratos, veo muchas cosas esparcidas»): solo dos vistas, las escuelas
  // y la tela de la lista. Lo de cada escuela (pedido, hojas, tela, especiales) va adentro de ella.
  // 'especiales' sigue existiendo para «Corregir talla» y el buscador, pero no es una pestaña.
  const sub = ['tela', 'especiales'].includes(regCant.sub) ? regCant.sub : 'orden';
  const chips = provs.map(p => `<button type="button" class="tp-chip${p.id === sel ? ' sel' : ''}" aria-pressed="${p.id === sel}" onclick="rcElegirProv('${p.id}')">${rcEsc(RC_PROV_NOMBRE[p.emp] || p.emp || 'Proveedor')}</button>`).join('');
  const tab = (v, ic, txt) => `<button type="button" class="btn btn-sm ${sub === v ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${sub === v}" onclick="rcSub('${v}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-${ic}"/></svg> ${txt}</button>`;
  const codigos = contratos.map(c => c.codigo).filter(Boolean);
  const emp = (provs.find(p => p.id === sel) || {}).emp || '';
  if (sub === 'especiales') {
    return `
    <button class="btn btn-ghost rc-volver" onclick="rcSub('orden')">← Contratos</button>
    <div class="rc-con-cab"><h2>Tallas especiales</h2></div>
    <div class="tp-chips" role="group" aria-label="Proveedor">${chips}</div>
    ${rcEspeciales2026Html(emp)}`;
  }
  return `
    <div class="rc-con-cab">
      <h2>Contratos</h2>
      <button class="btn btn-sm btn-ghost" onclick="regCantRefrescar()" title="Volver a cargar" aria-label="Volver a cargar"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-recargar"/></svg></button>
    </div>
    <div class="tp-chips" role="group" aria-label="Proveedor">${chips}</div>
    <div class="rc-sub rc-con-dato">${codigos.length ? 'Contrato ' + codigos.map(rcEsc).join(', ') : 'Sin código de contrato'} · <b>${rcNum(piezas)}</b> piezas</div>
    <div class="rc-tabs rc-tabs-2" role="group" aria-label="Qué ver del contrato">${tab('orden', 'escuela', `Escuelas (${porEsc.size})`)}${tab('tela', 'capas', 'Tela')}</div>
    ${sub === 'tela' ? rcTelaHtml(porEsc) : rcOrdenHtml(porEsc, emp)}`;
}
// Orden de pedido: las escuelas del contrato, de la que más piezas pide a la que menos.
function rcOrdenHtml(porEsc, emp) {
  const lista = [...porEsc.entries()].map(([id, n]) => ({ id, n, e: regCant.escuelas.get(id) || { id } }))
    .sort((a, b) => (b.n - a.n) || regCantNombreEscuela(a.id).localeCompare(regCantNombreEscuela(b.id), 'es'));
  if (!lista.length) return '<div class="alert alert-info">Este proveedor no tiene orden de pedido en la temporada.</div>';
  return lista.map(o => `
      <button type="button" class="rc-esc" onclick="regCantAbrirEscuela('${o.id}')">
        <span class="rc-esc-top">
          <span class="rc-esc-nom"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${rcEsc(regCantNombreEscuela(o.id))}</span>
          <span class="rc-pct" style="color:var(--tinta,#1F2733)">${rcNum(o.n)}<small>piezas</small></span>
        </span>
        <span class="rc-sub">${[o.e.codigo_cde ? 'CDE ' + rcEsc(o.e.codigo_cde) : '', (n => n ? `${n} ${n === 1 ? 'talla especial' : 'tallas especiales'}` : '')(regCant.esp.filter(r => r.escuela_id === o.id && r.empresa === emp && r.estado !== 'excluido').length)].filter(Boolean).join(' · ')}</span>
      </button>`).join('');
}
// Tela que dio el MINED a las escuelas de este proveedor: por color y por escuela.
function rcTelaHtml(porEsc) {
  const rollos = (regCant.tela || []).filter(x => porEsc.has(x.escuela_id));
  if (!rollos.length) return '<div class="alert alert-info">Todavía no hay tela entregada a las escuelas de este proveedor.</div>';
  const base = typeof TELA_COLORES !== 'undefined' ? TELA_COLORES : [];
  const porColor = new Map(), porE = new Map(), tot = { ent: 0, queda: 0 };
  for (const x of rollos) {
    const col = String(x.color || '').toUpperCase(), ent = Number(x.yardas) || 0, queda = Number(x.yardas_disponibles) || 0;
    tot.ent += ent; tot.queda += queda;
    const c = porColor.get(col) || { ent: 0, queda: 0 };
    c.ent += ent; c.queda += queda; porColor.set(col, c);
    let e = porE.get(x.escuela_id);
    if (!e) { e = { id: x.escuela_id, ent: 0, c: new Map() }; porE.set(x.escuela_id, e); }
    e.ent += ent; e.c.set(col, (e.c.get(col) || 0) + ent);
  }
  const colores = base.filter(([k]) => porColor.has(k))
    .concat([...porColor.keys()].filter(k => !base.some(([b]) => b === k)).map(k => [k, k.charAt(0) + k.slice(1).toLowerCase(), '#DDE3EA']));
  const yd = n => rcNum(Math.round(n));
  return `
    <div class="card rc-card">
      <div class="rc-tela-grid">${colores.map(([k, nom, hex]) => `
        <div class="rc-tela-col">
          <small><span class="rc-punto" style="background:${hex}"></span>${rcEsc(nom)}</small>
          <b>${yd(porColor.get(k).ent)} <small>yd</small></b>
          <small>gastada <strong>${yd(porColor.get(k).ent - porColor.get(k).queda)}</strong> · quedan ${yd(porColor.get(k).queda)}</small>
        </div>`).join('')}
      </div>
      <div class="rc-sub" style="margin-top:8px">Entregada <b>${yd(tot.ent)}</b> · gastada <b>${yd(tot.ent - tot.queda)}</b> · quedan <b>${yd(tot.queda)}</b> yd</div>
    </div>
    <div class="card rc-card-tabla">
      <div class="rc-card-cab">Entregada por escuela (yardas)</div>
      <div style="overflow-x:auto">
      <table class="rc-tabla">
        <thead><tr><th>Escuela</th>${colores.map(([, nom]) => `<th>${rcEsc(nom)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${[...porE.values()].sort((a, b) => b.ent - a.ent).map(e => `
          <tr><td>${rcEsc(regCantNombreEscuela(e.id))}</td>${colores.map(([k]) => `<td>${e.c.get(k) ? yd(e.c.get(k)) : '<span style="color:#C3CAD3">—</span>'}</td>`).join('')}<td><b>${yd(e.ent)}</b></td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>Total</td>${colores.map(([k]) => `<td>${yd(porColor.get(k).ent)}</td>`).join('')}<td>${yd(tot.ent)}</td></tr></tfoot>
      </table>
      </div>
    </div>
    ${rcCuentaTelaHtml()}`;
}
// v3.75 · Cuenta de tela por lista: cuánta tela llevan gastada las prendas ya
// hechas o cortadas (al gasto de la solicitud) contra la entregada. Es una
// cuenta aparte: no sale de los rollos ni los toca. Una barra por lista; al
// tocarla salen sus colores.
function rcCtelaToggle(i) { regCant.ctelaAbierta = regCant.ctelaAbierta === i ? null : i; renderRegistroCantidad(); }
function rcCuentaTelaHtml() {
  if (!regCant.ctela || typeof _cvTelaCuentaCalc !== 'function') return '';
  const c = _cvTelaCuentaCalc({ ...regCant.ctela, pedido: regCant.pedidoFilas,
    empEsc: dashEmpresaPorEscuela({ contratos: regCant.contratos, pedido: regCant.pedidoFilas }) });
  if (!c) return '';
  const yd = n => rcNum(Math.round(n)), suma = o => Object.values(o).reduce((a, b) => a + b, 0);
  const barra = (ent, gas, fue, alto, hex) => {
    const base = Math.max(ent, gas + fue, 1);
    return `<span class="rc-ct-barra" style="height:${alto}px"><i style="width:${gas * 100 / base}%;background:${hex}"></i>${fue > 0.5 ? `<i style="width:${fue * 100 / base}%;background:#B3261E"></i>` : ''}</span>`;
  };
  const provSel = (rcProvs().find(p => p.id === rcProvSel(rcProvs())) || {}).emp;
  return `
    <div class="card rc-card rc-ct">
      <div class="rc-card-cab" style="padding:0 0 4px">Cuenta de tela por lista</div>
      ${CTELA_LISTAS.map(([emp, nom], i) => {
        const e = suma(c.ent[i]), g = suma(c.gast[i]), f = suma(c.fuera[i]), ab = regCant.ctelaAbierta === i;
        return `
      <button type="button" class="rc-ct-lista${emp === provSel ? ' sel' : ''}" aria-expanded="${ab}" onclick="rcCtelaToggle(${i})">
        <span class="rc-ct-top"><b>${nom}</b><span>gastada <b>${yd(g + f)}</b> de ${yd(e)} yd · <b${g + f > e + 0.5 ? ' style="color:#B3261E"' : ''}>${e ? Math.round((g + f) * 100 / e) : 0} %</b></span></span>
        ${barra(e, g, f, 18, '#1F4E79')}
        <span class="rc-ct-pie">${g + f > e + 0.5 ? `pasa por ${yd(g + f - e)} yd` : `quedan ${yd(e - g - f)} yd`}</span>
      </button>
      ${!ab ? '' : `<div class="rc-ct-colores">${(typeof TELA_COLORES !== 'undefined' ? TELA_COLORES : []).filter(([k]) => c.ent[i][k] > 0 || c.gast[i][k] + c.fuera[i][k] > 0).map(([k, colNom, hex]) => `
        <div class="rc-ct-color"><span>${colNom}</span>${barra(c.ent[i][k], c.gast[i][k], c.fuera[i][k], 12, hex === '#FFFFFF' ? '#9AA7B6' : hex)}
          <span>${yd(c.gast[i][k] + c.fuera[i][k])} de ${yd(c.ent[i][k])}${c.fuera[i][k] > 0.5 ? ` <b style="color:#B3261E">+${yd(c.fuera[i][k])}</b>` : ''}</span></div>`).join('')}</div>`}`;
      }).join('')}
      <div class="rc-sub" style="margin-top:8px;font-size:11.5px">Es una cuenta aparte, no sale de los rollos: prendas ya hechas o cortadas por lo que gasta de tela cada una, contra la tela entregada a cada lista. En rojo, lo que pasa de la tela entregada.</div>
    </div>`;
}

// ── Ficha de una escuela ──────────────────────────────────────────────

function regCantAbrirEscuela(id) {
  if (!regCant.escuelaSel) regCant.scrollLista = window.scrollY || 0;
  regCant.fichaAb = null;
  regCant.escuelaSel = id;
  renderRegistroCantidad();
  window.scrollTo(0, 0);
}

// 2026 · Lo de una escuela, en apartados: se abre uno a la vez. Las hojas se piden recién al abrir el suyo.
function rcSeccion(k) {
  regCant.fichaAb = regCant.fichaAb === k ? null : k;
  renderRegistroCantidad();
}
function rcSeccionesHtml(o) {
  const rollos = (regCant.tela || []).filter(x => x.escuela_id === o.id);
  const suma = c => rollos.reduce((t, x) => t + (Number(x[c]) || 0), 0);
  const esp = o.esp.filter(r => r.estado !== 'excluido').length;
  const ab = regCant.fichaAb;
  const sec = (k, ic, tit, dato, cuerpo) => `
      <div class="card rc-sec${ab === k ? ' abierta' : ''}" id="rc-sec-${k}">
        <button type="button" class="rc-sec-cab" aria-expanded="${ab === k}" onclick="rcSeccion('${k}')">
          <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-${ic}"/></svg> ${tit}</span><small>${dato}</small></button>
        ${ab === k ? `<div class="rc-sec-cuerpo">${cuerpo()}</div>` : ''}
      </div>`;
  return sec('orden', 'lista', 'Orden de pedido', `${rcNum(o.sol)} piezas`, () => regCantPedidoHtml(o)) +
    sec('hojas', 'carpeta', 'Hojas escaneadas', 'orden, contrato y actas', () => docEnContratosHtml([o.id], true)) +
    sec('tela', 'capas', 'Tela', rollos.length ? `${rcNum(Math.round(suma('yardas')))} yardas` : 'sin tela entregada', () => rcTelaEscHtml(rollos)) +
    sec('especiales', 'regla', 'Tallas especiales', esp ? `${esp} ${esp === 1 ? 'alumno' : 'alumnos'}` : 'ninguna', () => regCantEspFichaHtml(o));
}
// Tela de una escuela: por color, lo entregado, lo gastado y lo que queda.
function rcTelaEscHtml(rollos) {
  if (!rollos.length) return '<div class="rc-sub" style="padding:4px 2px">Esta escuela no tiene tela entregada.</div>';
  const base = typeof TELA_COLORES !== 'undefined' ? TELA_COLORES : [], m = new Map();
  for (const x of rollos) {
    const k = String(x.color || '').toUpperCase(), c = m.get(k) || { n: 0, ent: 0, queda: 0 };
    c.n++; c.ent += Number(x.yardas) || 0; c.queda += Number(x.yardas_disponibles) || 0; m.set(k, c);
  }
  const yd = n => rcNum(Math.round(n)), ks = base.map(b => b[0]).filter(k => m.has(k)).concat([...m.keys()].filter(k => !base.some(b => b[0] === k)));
  return `<table class="rc-tabla"><thead><tr><th>Color</th><th>Rollos</th><th>Entregada</th><th>Gastada</th><th>Queda</th></tr></thead>
    <tbody>${ks.map(k => { const c = m.get(k), b = base.find(x => x[0] === k); return `<tr><td>${rcEsc(b ? b[1] : k)}</td><td>${c.n}</td><td>${yd(c.ent)}</td><td>${yd(c.ent - c.queda)}</td><td><b>${yd(c.queda)}</b></td></tr>`; }).join('')}</tbody></table>
    <div class="rc-sub" style="margin-top:6px">En yardas.</div>`;
}

function regCantCerrarEscuela() {
  regCant.escuelaSel = null;
  regCant.nuevoPara = null;
  renderRegistroCantidad();
  window.scrollTo(0, regCant.scrollLista || 0);
}

// Botón atrás del celular (atras.js): con una ficha abierta, vuelve a la lista
function registroCantAtras() {
  const cont = document.getElementById('registro-cant-contenido');
  if (!regCant.escuelaSel || !cont || cont.style.display === 'none') return false;
  regCantCerrarEscuela();
  return true;
}

function regCantFichaHtml(escId) {
  const o = regCantEscuelasLista().find(x => x.id === escId) || {
    id: escId, escuela: regCant.escuelas.get(escId) || { id: escId }, nombre: regCantNombreEscuela(escId),
    sol: 0, emp: 0, ent: 0, pend: 0, pct: 0, pctEmp: 0, lineas: [], esp: [],
  };
  const e = o.escuela;
  const nombreLargo = e.nombre && e.alias ? ` <span class="rc-sub">${rcEsc(e.nombre)}</span>` : '';
  const acciones = [
    !rcEs2026() && typeof _avanceEscIrA === 'function' && o.sol ? `<button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('empacar','${escId}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> Empacar</button>` : '',
    !rcEs2026() && typeof _avanceEscIrA === 'function' && o.sol ? `<button class="btn btn-ghost btn-sm" onclick="_avanceEscIrA('entrega','${escId}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-camion"/></svg> Entrega</button>` : '',
    typeof editarEscuela === 'function' ? `<button class="btn btn-ghost btn-sm" onclick="editarEscuela('${escId}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lapiz"/></svg> Datos de la escuela</button>` : '',
  ].join('');
  return `
    <div class="rc-ficha">
      <button class="btn btn-ghost rc-volver" onclick="regCantCerrarEscuela()">${rcEs2026() ? '← Contratos' : '← Escuelas'}</button>
      <div class="card rc-card">
        <div class="rc-ficha-nom"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${rcEsc(o.nombre)}${nombreLargo}</div>
        <div class="rc-sub">${e.codigo_cde ? 'CDE ' + rcEsc(e.codigo_cde) : ''}</div>
        ${o.sol && rcEs2026() ? `<div class="rc-sub" style="margin-top:6px">${rcContratoDeEsc(escId)}<b>${rcNum(o.sol)}</b> piezas en la orden de pedido</div>` : ''}
        ${o.sol && !rcEs2026() ? `
        <div class="rc-kpis" style="margin-top:8px">
          <div><b>${rcNum(o.sol)}</b><span>pedido</span></div>
          <div style="color:var(--success-text)"><b>${rcNum(o.emp)}</b><span>empacado</span></div>
          <div style="color:var(--azul2)"><b>${rcNum(o.ent)}</b><span>entregado</span></div>
          <div style="color:#C2660A"><b>${rcNum(o.pend)}</b><span>falta empacar</span></div>
        </div>
        <div class="rc-barra" title="${o.pct}% entregado · ${o.pctEmp}% empacado">
          <div style="background:var(--azul2);width:${o.pct}%"></div><div style="background:var(--verde);width:${o.pctEmp}%"></div>
        </div>` : ''}
        ${acciones ? `<div class="rc-acciones">${acciones}</div>` : ''}
      </div>
      ${rcEs2026() ? rcSeccionesHtml(o) : regCantPedidoHtml(o) + regCantEspFichaHtml(o)}
    </div>`;
}

function regCantPedidoHtml(o) {
  const es26 = rcEs2026();   // 2026: solo la orden de pedido (no se empaca ni entrega por escuela)
  const titulo = `<div class="rc-card-cab"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> ${es26 ? 'Orden de pedido' : 'Pedido'} por prenda y talla</div>`;
  if (!o.lineas.length) {
    return `<div class="card rc-card-tabla">${titulo}<div class="rc-sub" style="padding:10px 12px">Esta escuela no tiene pedido en la temporada.</div></div>`;
  }
  const ordP = cod => (typeof dashOrdenPrenda === 'function' ? dashOrdenPrenda(cod) : 0);
  const ordT = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
  const lineas = o.lineas.slice().sort((a, b) => ordP(a.cod) - ordP(b.cod) || ordT(a.talla, b.talla));
  const nombre = cod => (typeof dashPrendaNombre === 'function' ? dashPrendaNombre(cod) : cod);
  const fila = (l) => `
        <tr>
          <td><span class="rc-talla">${rcEsc(l.cod + String(l.talla).replace(/^T/, ''))}</span><span class="rc-prenda">${rcEsc(nombre(l.cod))}</span></td>
          <td>${rcNum(l.sol)}</td>${es26 ? '' : `
          <td class="rc-c-emp">${rcNum(l.emp)}</td>
          <td class="rc-c-ent">${rcNum(l.ent)}</td>
          <td class="rc-c-falta${l.pend > 0 ? '' : ' cero'}">${rcNum(l.pend)}</td>`}
        </tr>`;
  return `
    <div class="card rc-card-tabla">
      ${titulo}
      <table class="rc-tabla">
        <thead><tr><th>Talla</th><th>Pedido</th>${es26 ? '' : '<th>Empac.</th><th>Entreg.</th><th>Falta</th>'}</tr></thead>
        <tbody>${lineas.map(fila).join('')}</tbody>
        <tfoot><tr><td>Total</td><td>${rcNum(o.sol)}</td>${es26 ? '' : `<td class="rc-c-emp">${rcNum(o.emp)}</td><td class="rc-c-ent">${rcNum(o.ent)}</td><td class="rc-c-falta">${rcNum(o.pend)}</td>`}</tr></tfoot>
      </table>
      ${es26 ? '' : '<div class="rc-sub" style="padding:6px 12px 10px">Falta = pedido − empacado − entregado.</div>'}
    </div>`;
}

function regCantEspFichaHtml(o) {
  const filas = o.esp;
  const c = tespConteo(filas);
  const abierto = regCant.nuevoPara === o.id;
  return `
    <div class="card rc-card" id="rc-esp-sec">
      <div class="rc-card-cab rc-card-cab-plano">
        <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> Tallas especiales (${filas.length})</span>
      </div>
      ${filas.length ? `<div class="rc-chips" style="margin-bottom:8px">${tespConteoHtml(c)}</div>` : ''}
      ${abierto ? tespNuevoHtml(o.id)
        : `<button class="btn btn-success rc-agregar" onclick="tespNuevoAbrir('${o.id}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-sumar"/></svg> Agregar alumno especial</button>`}
      ${filas.length ? filas.map(tespFilaHtml).join('')
        : (abierto ? '' : '<div class="rc-sub" style="padding:8px 2px">Esta escuela no tiene alumnos de talla especial.</div>')}
    </div>`;
}

// ── Fila de un alumno especial (tocar = abrir para editar) ────────────

function tespFilaHtml(r) {
  const abierto = regCant.abiertos.has(r.id);
  const sucio = regCant.borradores.has(r.id);
  const est = tespEstado(r.estado);
  const medidas = TESP_MEDIDAS.filter(m => tespTxt(r[m.campo]))
    .map(m => `${m.corto} ${rcEsc(r[m.campo])}`).join(' · ');
  // 2026: fila corta (sin empresa ni observaciones; el estado solo si falta la talla).
  // Las observaciones se ven al abrir la fila.
  const corta = rcEs2026();
  const meta = [r.grado, r.sexo, r.nie ? 'NIE ' + r.nie : '', corta ? '' : r.empresa].filter(Boolean).map(rcEsc).join(' · ');
  return `
    <div class="tesp-fila${abierto ? ' abierta' : ''}" id="tesp-${r.id}">
      <button type="button" class="tesp-cab" onclick="tespToggle('${r.id}')" aria-expanded="${abierto}">
        <span class="tesp-cab-txt">
          <span class="tesp-nombre">${rcEsc(r.nombre)}</span>
          ${meta ? `<span class="tesp-meta">${meta}</span>` : ''}
          <span class="tesp-talla">${tespTxt(r.talla) ? '👕 ' + rcEsc(r.talla) : '<em class="tesp-sin">sin talla</em>'}${medidas ? ` <span class="tesp-medidas-txt">· ${medidas}</span>` : ''}</span>
          ${!corta && tespTxt(r.observaciones) ? `<span class="tesp-obs"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lapiz"/></svg> ${rcEsc(r.observaciones)}</span>` : ''}
        </span>
        <span class="tesp-lado">
          ${corta && r.estado === 'tallado' ? '' : `<span class="tesp-estado" style="background:${est.bg};color:${est.fg}">${est.ico} ${est.txt}</span>`}
          <span class="tesp-sucio-dot"${sucio ? '' : ' hidden'}>● sin guardar</span>
        </span>
      </button>
      ${abierto ? tespFormHtml(r) : ''}
    </div>`;
}

function tespFormHtml(r) {
  const id = r.id;
  const b = regCant.borradores.get(id) || {};
  const v = campo => (campo in b ? b[campo] : (r[campo] == null ? '' : r[campo]));
  const sucio = Object.keys(b).length > 0;
  const guardando = regCant.guardando.has(id);
  const input = (campo, txt, ph) => `
        <label>${txt}<input type="text" value="${rcEsc(v(campo))}" placeholder="${ph || ''}" autocomplete="off"
          data-campo="${campo}" oninput="tespCambio('${id}', this)"></label>`;
  return `
    <div class="tesp-form">
      ${input('talla', 'Talla', 'Ej: C16 / P18')}
      <div class="tesp-medidas">${TESP_MEDIDAS.map(m => input(m.campo, m.txt, 'cm')).join('')}</div>
      <div class="tesp-lbl">Estado</div>
      <div class="tesp-opciones">${TESP_ESTADOS.map(e => `
        <button type="button" class="tesp-op${v('estado') === e.val ? ' activo' : ''}" data-val="${e.val}"
          onclick="tespSetEstado('${id}', '${e.val}', this)">${e.ico} ${e.txt}</button>`).join('')}
      </div>
      <label>Observaciones<textarea rows="2" data-campo="observaciones" oninput="tespCambio('${id}', this)">${rcEsc(v('observaciones'))}</textarea></label>
      <div class="tesp-acciones">
        <span class="tesp-sucio-dot"${sucio ? '' : ' hidden'}>● Sin guardar</span>
        <button type="button" class="btn btn-ghost tesp-descartar"${sucio ? '' : ' hidden'} onclick="tespDescartar('${id}')">Descartar</button>
        <button type="button" class="btn ${sucio ? 'btn-success' : 'btn-ghost'} tesp-guardar" onclick="tespGuardar('${id}')"${guardando ? ' disabled' : ''}>${guardando ? 'Guardando…' : '💾 Guardar'}</button>
      </div>
    </div>`;
}

function tespRepintarFila(id) {
  const el = document.getElementById('tesp-' + id);
  const r = tespFila(id);
  if (el && r) el.outerHTML = tespFilaHtml(r);
}

function tespResaltar(id) {
  const el = document.getElementById('tesp-' + id);
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;   // reinicia la animación
  el.classList.add('flash');
}

// Cerrar NO borra lo escrito: queda como borrador («● sin guardar»).
function tespToggle(id) {
  if (regCant.abiertos.has(id)) regCant.abiertos.delete(id);
  else regCant.abiertos.add(id);
  tespRepintarFila(id);
}

function tespCambio(id, el) {
  const r = tespFila(id);
  if (!r || !el || !el.dataset) return;
  tespAnotar(id, el.dataset.campo, el.value);
}

function tespSetEstado(id, val, btn) {
  tespAnotar(id, 'estado', val);
  const cont = btn && btn.parentElement;
  if (cont) cont.querySelectorAll('.tesp-op').forEach(b => b.classList.toggle('activo', b.dataset.val === val));
}

function tespAnotar(id, campo, valor) {
  const r = tespFila(id);
  if (!r || !campo) return;
  const b = regCant.borradores.get(id) || {};
  if (tespTxt(valor) === tespTxt(r[campo])) delete b[campo];
  else b[campo] = valor;
  if (Object.keys(b).length) regCant.borradores.set(id, b);
  else regCant.borradores.delete(id);
  tespMarcarSucio(id);
}

function tespMarcarSucio(id) {
  const el = document.getElementById('tesp-' + id);
  if (!el) return;
  const sucio = regCant.borradores.has(id);
  el.querySelectorAll('.tesp-sucio-dot, .tesp-descartar').forEach(x => { x.hidden = !sucio; });
  const g = el.querySelector('.tesp-guardar');
  if (g) {
    g.classList.toggle('btn-success', sucio);
    g.classList.toggle('btn-ghost', !sucio);
  }
}

function tespDescartar(id) {
  regCant.borradores.delete(id);
  tespRepintarFila(id);
}

async function tespGuardar(id) {
  const r = tespFila(id);
  if (!r || regCant.guardando.has(id)) return;
  const b = regCant.borradores.get(id);
  if (!b || !Object.keys(b).length) {
    showToast('No hay cambios que guardar.', 'info', 2500);
    return;
  }
  const patch = {};
  for (const [k, val] of Object.entries(b)) patch[k] = k === 'estado' ? val : (tespTxt(val) || null);
  patch.actualizado_en = new Date().toISOString();
  regCant.guardando.add(id);
  tespRepintarFila(id);
  try {
    const fila = await tespPatch(id, patch);
    Object.assign(r, fila || patch);
    regCant.borradores.delete(id);
    regCant.abiertos.delete(id);
    regCant.guardando.delete(id);
    showToast('Guardado: ' + r.nombre, 'success', 2500);
    renderRegistroCantidad();
    tespResaltar(id);
  } catch (e) {
    regCant.guardando.delete(id);
    tespRepintarFila(id);
    showToast('No se guardó: ' + e.message, 'error', 7000);
  }
}

// PATCH que devuelve la fila: si RLS no deja editar, PostgREST responde 200
// con [] (no da error); así se detecta y se avisa en vez de callar.
async function tespPatch(id, data) {
  const tok = (typeof authToken === 'function' ? authToken() : null) || SUPA_KEY;
  const res = await fetch(`${SUPA_URL}/rest/v1/talla_especial?id=eq.${id}&select=${TESP_SELECT}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json', 'apikey': SUPA_KEY,
      'Authorization': `Bearer ${tok}`, 'Prefer': 'return=representation',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('la sesión expiró; inicie sesión de nuevo');
    const t = await res.text();
    let msg = t;
    try { const j = JSON.parse(t); msg = j.message || j.error || t; } catch (_) {}
    throw new Error(String(msg).slice(0, 200));
  }
  const filas = await res.json();
  if (!Array.isArray(filas) || !filas.length) throw new Error('no se encontró el alumno o no tiene permiso para editarlo');
  return filas[0];
}

// ── Agregar alumno especial ───────────────────────────────────────────

function tespNuevoAbrir(escId) {
  const deEsc = regCant.esp.filter(r => r.escuela_id === escId && r.empresa);
  const cuenta = new Map();
  for (const r of deEsc) cuenta.set(r.empresa, (cuenta.get(r.empresa) || 0) + 1);
  const empresa = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0];
  regCant.nuevoPara = escId;
  regCant.nuevo = { estado: 'pendiente', empresa: empresa ? empresa[0] : '' };
  renderRegistroCantidad();
  const el = document.getElementById('tesp-nuevo');
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
}

function tespNuevoCerrar() {
  regCant.nuevoPara = null;
  regCant.nuevo = {};
  renderRegistroCantidad();
}

function tespNuevoCampo(campo, valor) {
  regCant.nuevo[campo] = valor;
}

function tespNuevoOpcion(campo, valor, btn) {
  regCant.nuevo[campo] = regCant.nuevo[campo] === valor && campo !== 'estado' ? '' : valor;
  const cont = btn && btn.parentElement;
  if (cont) cont.querySelectorAll('.tesp-op').forEach(b => b.classList.toggle('activo', b.dataset.val === regCant.nuevo[campo]));
}

function tespNuevoHtml(escId) {
  const n = regCant.nuevo;
  const val = campo => rcEsc(n[campo] || '');
  const input = (campo, txt, ph, extra) => `
        <label>${txt}<input type="text" value="${val(campo)}" placeholder="${ph || ''}" autocomplete="off" ${extra || ''}
          oninput="tespNuevoCampo('${campo}', this.value)"></label>`;
  const opciones = (campo, lista) => `
      <div class="tesp-opciones">${lista.map(([v, txt]) => `
        <button type="button" class="tesp-op${n[campo] === v ? ' activo' : ''}" data-val="${v}"
          onclick="tespNuevoOpcion('${campo}', '${v}', this)">${txt}</button>`).join('')}
      </div>`;
  const grados = [...new Set(regCant.esp.map(r => tespTxt(r.grado)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es'));
  return `
    <div class="tesp-form tesp-nuevo" id="tesp-nuevo">
      <div class="tesp-nuevo-tit"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-sumar"/></svg> Alumno especial nuevo · ${rcEsc(regCantNombreEscuela(escId))}</div>
      ${input('nombre', 'Nombre *', 'APELLIDOS NOMBRES', 'id="tesp-n-nombre" style="text-transform:uppercase"')}
      <div class="tesp-medidas">
        ${input('grado', 'Grado', 'Ej: Primer Año', 'list="tesp-grados"')}
        ${input('nie', 'NIE', 'Número', 'inputmode="numeric"')}
      </div>
      <datalist id="tesp-grados">${grados.map(g => `<option value="${rcEsc(g)}">`).join('')}</datalist>
      <div class="tesp-lbl">Sexo</div>
      ${opciones('sexo', [['Mujer', '♀ Mujer'], ['Hombre', '♂ Hombre']])}
      <div class="tesp-lbl">Empresa</div>
      ${opciones('empresa', TESP_EMPRESAS.map(x => [x, x]))}
      ${input('talla', 'Talla', 'Ej: C16 / P18')}
      <div class="tesp-medidas">${TESP_MEDIDAS.map(m => input(m.campo, m.txt, 'cm')).join('')}</div>
      <div class="tesp-lbl">Estado</div>
      ${opciones('estado', TESP_ESTADOS.map(e => [e.val, e.ico + ' ' + e.txt]))}
      <label>Observaciones<textarea rows="2" oninput="tespNuevoCampo('observaciones', this.value)">${val('observaciones')}</textarea></label>
      <div class="tesp-acciones">
        <button type="button" class="btn btn-ghost" onclick="tespNuevoCerrar()">Cancelar</button>
        <button type="button" class="btn btn-success" id="tesp-n-agregar" onclick="tespAgregar('${escId}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-sumar"/></svg> Agregar</button>
      </div>
    </div>`;
}

async function tespAgregar(escId) {
  const n = regCant.nuevo;
  const nombre = tespTxt(n.nombre).toUpperCase();
  if (!nombre) {
    showToast('Falta el nombre del alumno.', 'error', 4000);
    const el = document.getElementById('tesp-n-nombre');
    if (el) el.focus();
    return;
  }
  const nie = tespTxt(n.nie);
  const repetido = nie && regCant.esp.find(r => tespTxt(r.nie) === nie);
  if (repetido) {
    showToast(`Ese NIE ya está: ${repetido.nombre} (${regCantNombreEscuela(repetido.escuela_id)}).`, 'warn', 7000);
    return;
  }
  const body = {
    temporada_id: regCant.temporadaId, escuela_id: escId, nombre,
    empresa: n.empresa || null, grado: tespTxt(n.grado) || null, sexo: n.sexo || null, nie: nie || null,
    talla: tespTxt(n.talla) || null, estado: n.estado || 'pendiente',
    observaciones: tespTxt(n.observaciones) || null,
  };
  for (const m of TESP_MEDIDAS) body[m.campo] = tespTxt(n[m.campo]) || null;
  const btn = document.getElementById('tesp-n-agregar');
  if (btn) { btn.disabled = true; btn.textContent = 'Agregando…'; }
  try {
    const res = await supaFetch('talla_especial', 'POST', body);
    const fila = Array.isArray(res) ? res[0] : res;
    if (!fila || !fila.id) throw new Error('no se pudo agregar (¿permiso?)');
    regCant.esp.push(fila);
    regCant.esp.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    regCant.nuevoPara = null;
    regCant.nuevo = {};
    regCant.enfocar = fila.id;
    if (typeof buscadorCache !== 'undefined') buscadorCache.especiales = null;
    showToast('Agregado: ' + nombre, 'success', 3000);
    renderRegistroCantidad();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '➕ Agregar'; }
    showToast('No se agregó: ' + e.message, 'error', 7000);
  }
}

// ── Vista global «📏 Especiales» ──────────────────────────────────────

function tespFiltradas(opts = {}) {
  const q = opts.sinBusqueda ? '' : rcNorm(regCant.busqEsp);
  return regCant.esp.filter(r =>
    (opts.sinEstado || !regCant.filtroEstado || r.estado === regCant.filtroEstado) &&
    (opts.sinEmpresa || !regCant.filtroEmpresa || r.empresa === regCant.filtroEmpresa) &&
    (!q || rcNorm(r.nombre).includes(q) || rcNorm(r.nie).includes(q) ||
      rcNorm(regCantNombreEscuela(r.escuela_id)).includes(q)));
}

function tespFiltro(campo, valor) {
  if (campo === 'estado') regCant.filtroEstado = valor;
  if (campo === 'empresa') regCant.filtroEmpresa = valor;
  renderRegistroCantidad();
}

function tespBuscar(v) {
  regCant.busqEsp = v;
  const el = document.getElementById('rc-esp-lista');
  if (el) el.innerHTML = el.dataset.emp != null ? rcEspLista2026Html(el.dataset.emp) : regCantEspListaHtml();
}

function regCantEspecialesHtml() {
  const cEst = tespConteo(tespFiltradas({ sinEstado: true, sinBusqueda: true }));
  const porEmp = tespFiltradas({ sinEmpresa: true, sinBusqueda: true });
  const empresas = [...new Set([...TESP_EMPRESAS, ...regCant.esp.map(r => r.empresa)])]
    .filter(x => x && /^[\w .-]+$/.test(x));   // va dentro de un onclick
  const chip = (campo, val, txt, n, actual) => `
      <button class="btn btn-sm ${actual === val ? 'btn-primary' : 'btn-ghost'}" onclick="tespFiltro('${campo}', '${val}')">${txt}${n == null ? '' : ` <span class="rc-n">${n}</span>`}</button>`;
  return `
    <div class="card rc-card">
      <div class="rc-resumen-tit"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> Tallas especiales</div>
      <div class="rc-sub" style="margin-bottom:8px">Alumnos con medida propia: los únicos con nombre en esta temporada.</div>
      <div class="rc-filtro">
        <span class="rc-filtro-lbl">Estado</span>
        ${chip('estado', '', 'Todos', cEst.total, regCant.filtroEstado)}
        ${TESP_ESTADOS.map(e => chip('estado', e.val, e.ico + ' ' + e.txt, cEst[e.val], regCant.filtroEstado)).join('')}
      </div>
      <div class="rc-filtro">
        <span class="rc-filtro-lbl">Empresa</span>
        ${chip('empresa', '', 'Todas', porEmp.length, regCant.filtroEmpresa)}
        ${empresas.map(x => chip('empresa', x, rcEsc(x), porEmp.filter(r => r.empresa === x).length, regCant.filtroEmpresa)).join('')}
      </div>
      <div class="rc-buscar-fila">
        <input type="search" class="rc-buscar" placeholder="🔍 Nombre, NIE o escuela…" value="${rcEsc(regCant.busqEsp)}"
          oninput="tespBuscar(this.value)" aria-label="Buscar alumno especial">
        <button class="btn btn-primary" onclick="tespDescargarCSV()"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> Descargar CSV</button>
      </div>
    </div>
    <div id="rc-esp-lista">${regCantEspListaHtml()}</div>`;
}

// 2026 · Contratos › Especiales: la lista del proveedor elegido arriba, por
// escuela. Solo buscar y tocar un alumno para ver o corregir su talla
// (Javier, 4-dic: «se ve desordenada y tiene funciones de más»).
function rcEspDe(emp) { return regCant.esp.filter(r => r.empresa === emp); }
function rcEspeciales2026Html(emp) {
  const todas = rcEspDe(emp);
  if (!todas.length) return '<div class="alert alert-info">Este proveedor no tiene alumnos de talla especial.</div>';
  const sin = todas.filter(r => !tespTxt(r.talla)).length;
  return `
    <div class="rc-sub" style="margin:0 2px 8px"><b>${todas.length}</b> ${todas.length === 1 ? 'alumno' : 'alumnos'} con medida propia${sin ? ` · <b style="color:#B45309">${sin} sin talla</b>` : ' · todos con talla'}</div>
    <input type="search" class="rc-buscar" placeholder="Buscar por nombre, NIE o escuela" value="${rcEsc(regCant.busqEsp)}"
      oninput="tespBuscar(this.value)" aria-label="Buscar alumno de talla especial">
    <div id="rc-esp-lista" data-emp="${rcEsc(emp)}">${rcEspLista2026Html(emp)}</div>`;
}
function rcEspLista2026Html(emp) {
  const q = rcNorm(regCant.busqEsp);
  const filas = rcEspDe(emp).filter(r => !q || rcNorm(r.nombre).includes(q) || rcNorm(r.nie).includes(q) ||
    rcNorm(regCantNombreEscuela(r.escuela_id)).includes(q));
  if (!filas.length) return '<div class="alert alert-info">Nadie con ese nombre.</div>';
  const grupos = new Map();
  for (const r of filas) {
    if (!grupos.has(r.escuela_id)) grupos.set(r.escuela_id, []);
    grupos.get(r.escuela_id).push(r);
  }
  return [...grupos.entries()]
    .map(([id, arr]) => ({ arr, nombre: regCantNombreEscuela(id) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map(g => `
      <div class="rc-grupo">
        <div class="rc-grupo-cab"><span class="rc-grupo-nom"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${rcEsc(g.nombre)} <span class="rc-n">${g.arr.length}</span></span></div>
        ${g.arr.map(tespFilaHtml).join('')}
      </div>`).join('');
}

function regCantEspListaHtml() {
  if (!regCant.esp.length) {
    return '<div class="alert alert-info">Todavía no hay alumnos de talla especial en esta temporada. Se agregan desde la ficha de cada escuela.</div>';
  }
  const filas = tespFiltradas();
  if (!filas.length) return '<div class="alert alert-info">Nadie con esos filtros.</div>';
  const grupos = new Map();
  for (const r of filas) {
    if (!grupos.has(r.escuela_id)) grupos.set(r.escuela_id, []);
    grupos.get(r.escuela_id).push(r);
  }
  const lista = [...grupos.entries()]
    .map(([id, arr]) => ({ id, arr, nombre: regCantNombreEscuela(id) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return `<div class="rc-sub" style="margin:0 2px 8px">${filas.length} alumno(s) en ${lista.length} escuela(s)</div>` +
    lista.map(g => `
      <div class="rc-grupo">
        <div class="rc-grupo-cab">
          <span class="rc-grupo-nom"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${rcEsc(g.nombre)} <span class="rc-n">${g.arr.length}</span></span>
          <button class="btn btn-ghost btn-sm" onclick="regCantAbrirEscuela('${g.id}')">Ver escuela ›</button>
        </div>
        <div class="rc-chips" style="margin:0 0 8px">${tespConteoHtml(tespConteo(regCant.esp.filter(r => r.escuela_id === g.id)))}</div>
        ${g.arr.map(tespFilaHtml).join('')}
      </div>`).join('');
}

function tespDescargarCSV() {
  const filas = tespFiltradas().slice().sort((a, b) =>
    regCantNombreEscuela(a.escuela_id).localeCompare(regCantNombreEscuela(b.escuela_id), 'es') ||
    String(a.grado || '').localeCompare(String(b.grado || ''), 'es') ||
    String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  if (!filas.length) {
    showToast('No hay alumnos para descargar con esos filtros.', 'warn', 4000);
    return;
  }
  const esc = id => regCant.escuelas.get(id) || {};
  const cols = [
    { label: 'Escuela', get: r => esc(r.escuela_id).nombre || regCantNombreEscuela(r.escuela_id) },
    { label: 'CDE', get: r => esc(r.escuela_id).codigo_cde || '' },
    { label: 'Empresa', key: 'empresa' },
    { label: 'Grado', key: 'grado' },
    { label: 'Sexo', key: 'sexo' },
    { label: 'NIE', key: 'nie' },
    { label: 'Nombre', key: 'nombre' },
    { label: 'Talla', key: 'talla' },
    ...TESP_MEDIDAS.map(m => ({ label: m.txt, key: m.campo })),
    { label: 'Estado', get: r => tespEstado(r.estado).txt },
    { label: 'Observaciones', key: 'observaciones' },
    { label: 'Actualizado', get: r => String(r.actualizado_en || '').slice(0, 10) },
  ];
  const t = regCantTemporada();
  const d = new Date();   // fecha LOCAL (toISOString da la de UTC: de noche ya es mañana)
  const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nombre = `tallas_especiales_${t ? t.codigo : 'temporada'}_${hoy}.csv`;
  descargarArchivo(nombre, arrayToCSV(filas, cols));
  showToast(`Descargado: ${filas.length} alumno(s).`, 'success', 3000);
}
