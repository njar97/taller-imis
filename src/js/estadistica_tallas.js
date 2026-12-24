// ══════════════════════════════════════════════════════════════════════
// ESTADÍSTICA — RESUMEN POR TALLA
// Tabla pivote: filas (prenda × talla) con totales por escuela + cruce con
// Corte (no implementado todavía), Producción (bultos pendientes), Bodega
// (stock libre), Pool (acaparado disponible). Click en fila expande detalle
// por escuela. Opcionalmente puede mostrar escuelas como columnas (pivot).
// ══════════════════════════════════════════════════════════════════════

let tallasResumenCache = {
  temporadaId: null,
  alumnos: [],
  escuelas: {},
  bultosPendientes: [],
  stock: [],
  pool: [],
  filtros: {
    prendas: [],      // multi-select de nombres canónicos. Vacío = todas
    talla: '',        // string single
    escuelas: [],     // multi
    ocultarCubiertas: false,  // si true, no muestra filas con balance >= 0
    soloCriticas: false,      // 🔥 fusión del antiguo heatmap: solo filas con balance <= 0 (faltan o al límite), ordenadas por las más críticas
    escuelasEnColumnas: true,   // default ON — pivot por escuela apenas se abre el tab
    incluirCorte: true,
    incluirProd: true,
    incluirBodega: true,
    incluirPool: true,
    modoTotal: false,     // false = "Necesidad" (pendientes); true = "Σ Total temporada" (incluye empacado/entregado, como el TOTAL del Excel)
    ordenCol: '',         // '' = orden default (prenda+talla, o críticas). Click en encabezado: prenda|talla|demanda|balance
    ordenDir: 'asc',
    orientacionPDF: 'horizontal',  // 'horizontal' (landscape) | 'vertical' (portrait)
    subtotalGrupos: false,         // sumar sub-total por escuela.grupo_produccion (solo afecta PDF)
  },
  expandidos: new Set(),  // claves "prenda|talla"
};

async function initTallasResumen() {
  const root = document.getElementById('est-tallas-contenido');
  if (!root) return;
  root.innerHTML = '<div class="text-muted" style="padding:20px;text-align:center">Cargando datos...</div>';

  try {
    if (!tallasResumenCache.temporadaId) {
      const t = (await supaFetch('temporada', 'GET', null,
        '?estado=eq.activa&select=id&order=anio.desc&limit=1'))[0]
        || (await supaFetch('temporada', 'GET', null, '?select=id&order=anio.desc&limit=1'))[0];
      if (!t) throw new Error('No hay temporada cargada');
      tallasResumenCache.temporadaId = t.id;
    }

    const [escuelas, alumnos, bultosPend, stock, pool] = await Promise.all([
      supaFetchAll('escuela', '?activa=eq.true&select=id,alias,nombre,codigo_cde,grupo_produccion&order=alias.asc'),
      supaFetchAll('alumno',
        `?temporada_id=eq.${tallasResumenCache.temporadaId}&activo=eq.true&select=escuela_id,prenda_top,talla_top_key,estado_top,prenda_bottom,talla_bottom_key,estado_bottom&limit=10000`),
      supaFetchAll('vw_produccion_estado',
        '?estado_manual=neq.terminado&select=cod_prenda,talla_key_salida,cantidad_original,estado_manual,total_etapas,etapas_hechas'),
      supaFetchAll('vw_bodega_stock',
        '?select=nombre_prenda,cod_prenda,talla_key,stock_actual'),
      supaFetchAll('escuela_acaparado',
        '?select=escuela_id,nombre_prenda,talla_key,cantidad_acaparada,cantidad_consumida'),
    ]);

    const escMap = {};
    for (const e of escuelas) escMap[e.id] = e;
    tallasResumenCache.escuelas = escMap;
    tallasResumenCache.alumnos = alumnos;
    tallasResumenCache.bultosPendientes = bultosPend;
    tallasResumenCache.stock = stock;
    tallasResumenCache.pool = pool;

    renderTallasResumen();
  } catch (e) {
    root.innerHTML = `<div class="alert alert-error">Error: ${e.message}</div>`;
  }
}

function onTallasFiltro(field, val) {
  tallasResumenCache.filtros[field] = val;
  renderTallasResumen();
}
function togglePrendaTallas(p) {
  const arr = tallasResumenCache.filtros.prendas;
  const i = arr.indexOf(p);
  if (i >= 0) arr.splice(i, 1); else arr.push(p);
  renderTallasResumen();
}
function limpiarPrendasTallas() {
  tallasResumenCache.filtros.prendas = [];
  renderTallasResumen();
}
function toggleExpandTalla(k) {
  const set = tallasResumenCache.expandidos;
  if (set.has(k)) set.delete(k); else set.add(k);
  renderTallasResumen();
}

function renderTallasResumen() {
  const root = document.getElementById('est-tallas-contenido');
  if (!root) return;
  const c = tallasResumenCache;
  const f = c.filtros;

  // ─── Demanda por (prenda, talla, escuela) ─────────────────────────
  const demanda = new Map();  // "prenda|talla" → { total, porEsc: Map<eid, n> }
  const bump = (prenda, talla, escId) => {
    if (!prenda || !talla) return;
    const k = prenda + '|' + talla;
    if (!demanda.has(k)) demanda.set(k, { total: 0, porEsc: new Map() });
    const d = demanda.get(k);
    d.total++;
    d.porEsc.set(escId, (d.porEsc.get(escId) || 0) + 1);
  };
  const modoTotal = !!f.modoTotal;
  for (const a of c.alumnos) {
    if (a.prenda_top && a.talla_top_key
        && (modoTotal || (a.estado_top !== 'empacado' && a.estado_top !== 'entregado'))) {
      bump(a.prenda_top, a.talla_top_key, a.escuela_id);
    }
    if (a.prenda_bottom && a.talla_bottom_key
        && (modoTotal || (a.estado_bottom !== 'empacado' && a.estado_bottom !== 'entregado'))) {
      bump(a.prenda_bottom, a.talla_bottom_key, a.escuela_id);
    }
  }

  // ─── Suministro por (prenda, talla) ───────────────────────────────
  // Split: "en corte" = bultos pendientes sin etapas iniciadas
  //        "en producción" = bultos en proceso (etapas iniciadas, no terminadas)
  // Si Fase 2 OFF (sin etapas), todos los pendientes cuentan como corte.
  const enCorte = new Map();
  const enProd = new Map();
  for (const b of c.bultosPendientes) {
    if (!b.cod_prenda || !b.talla_key_salida) continue;
    const nombre = (typeof prendaCanon === 'function') ? prendaCanon(b.cod_prenda) : b.cod_prenda;
    const k = nombre + '|' + b.talla_key_salida;
    const cant = Number(b.cantidad_original) || 0;
    const enProceso = (Number(b.total_etapas)||0) > 0 && (Number(b.etapas_hechas)||0) > 0;
    if (enProceso) enProd.set(k, (enProd.get(k) || 0) + cant);
    else enCorte.set(k, (enCorte.get(k) || 0) + cant);
  }
  const enBodega = new Map();
  for (const s of c.stock) {
    // nombre_prenda en bodega_movimiento ya viene canónico; si está vacío, usar cod_prenda
    const p = s.nombre_prenda || (typeof prendaCanon === 'function' ? prendaCanon(s.cod_prenda) : s.cod_prenda);
    if (!p || !s.talla_key) continue;
    enBodega.set(p + '|' + s.talla_key, Number(s.stock_actual) || 0);
  }
  const poolTotal = new Map();
  const poolPorEsc = new Map();
  for (const p of c.pool) {
    const k = p.nombre_prenda + '|' + p.talla_key;
    const disp = Math.max(0, (Number(p.cantidad_acaparada)||0) - (Number(p.cantidad_consumida)||0));
    if (disp <= 0) continue;
    poolTotal.set(k, (poolTotal.get(k) || 0) + disp);
    if (!poolPorEsc.has(k)) poolPorEsc.set(k, new Map());
    const m = poolPorEsc.get(k);
    m.set(p.escuela_id, (m.get(p.escuela_id) || 0) + disp);
  }

  const allKeys = new Set([
    ...demanda.keys(), ...enCorte.keys(), ...enProd.keys(), ...enBodega.keys(), ...poolTotal.keys(),
  ]);
  const prendasUnicas = [...new Set([...allKeys].map(k => k.split('|')[0]))].sort();
  const tallasUnicas = [...new Set([...allKeys].map(k => k.split('|')[1]))]
    .sort((a,b) => a.localeCompare(b, 'es', { numeric: true }));
  const escuelasArr = Object.values(c.escuelas).sort((a,b) =>
    (a.alias || a.nombre).localeCompare(b.alias || b.nombre, 'es'));

  // Filtrar filas
  const prendasFiltradas = new Set(f.prendas || []);
  let rows = [];
  for (const k of allKeys) {
    const [prenda, talla] = k.split('|');
    if (prendasFiltradas.size > 0 && !prendasFiltradas.has(prenda)) continue;
    if (f.talla && talla !== f.talla) continue;
    const dem = demanda.get(k) || { total: 0, porEsc: new Map() };
    if (f.escuelas && f.escuelas.length > 0) {
      const matchEsc = f.escuelas.some(eid => (dem.porEsc.get(eid) || 0) > 0);
      if (!matchEsc) continue;
    }
    const corte = enCorte.get(k) || 0;
    const prod = enProd.get(k) || 0;
    const stockLibre = enBodega.get(k) || 0;
    const pTotal = poolTotal.get(k) || 0;
    const suministro = (f.incluirCorte ? corte : 0)
                     + (f.incluirProd ? prod : 0)
                     + (f.incluirBodega ? stockLibre : 0)
                     + (f.incluirPool ? pTotal : 0);
    const balance = suministro - dem.total;
    if (f.ocultarCubiertas && balance >= 0) continue;
    // 🔥 Solo críticas (ex-heatmap): faltan piezas (balance < 0) o están al límite (== 0)
    if (f.soloCriticas && balance > 0) continue;
    rows.push({
      key: k, prenda, talla,
      demanda: dem.total, porEsc: dem.porEsc,
      corte, prod, stockLibre, pool: pTotal, poolPorEsc: poolPorEsc.get(k) || new Map(),
      balance,
    });
  }
  // Orden: click en encabezado manda; si no, críticas o prenda+talla.
  const cmpPorCol = {
    prenda:  (a, b) => a.prenda.localeCompare(b.prenda),
    talla:   (a, b) => a.talla.localeCompare(b.talla, 'es', { numeric: true }),
    demanda: (a, b) => a.demanda - b.demanda,
    balance: (a, b) => a.balance - b.balance,
  }[f.ordenCol];
  if (cmpPorCol) {
    const mul = f.ordenDir === 'desc' ? -1 : 1;
    rows.sort((a, b) => mul * cmpPorCol(a, b)
      || a.prenda.localeCompare(b.prenda)
      || a.talla.localeCompare(b.talla, 'es', { numeric: true }));
  } else if (f.soloCriticas) {
    // Las más críticas primero (balance más negativo arriba)
    rows.sort((a, b) =>
      a.balance - b.balance
      || a.prenda.localeCompare(b.prenda)
      || a.talla.localeCompare(b.talla, 'es', { numeric: true })
    );
  } else {
    rows.sort((a, b) =>
      a.prenda.localeCompare(b.prenda) || a.talla.localeCompare(b.talla, 'es', { numeric: true })
    );
  }

  const tot = rows.reduce((s, r) => ({
    demanda: s.demanda + r.demanda,
    corte: s.corte + r.corte,
    prod: s.prod + r.prod,
    stockLibre: s.stockLibre + r.stockLibre,
    pool: s.pool + r.pool,
    balance: s.balance + r.balance,
  }), { demanda: 0, corte: 0, prod: 0, stockLibre: 0, pool: 0, balance: 0 });

  // Columnas de etapa: el toggle manda, pero si NO hay ni una pieza en esa
  // etapa la columna solo mete ruido (p. ej. módulos Corte/Prod sin uso) →
  // auto-ocultar. Bodega se muestra siempre que esté incluida.
  const ver = {
    corte:  f.incluirCorte  && rows.some(r => r.corte > 0),
    prod:   f.incluirProd   && rows.some(r => r.prod > 0),
    bodega: f.incluirBodega,
    pool:   f.incluirPool   && rows.some(r => r.pool > 0),
  };
  c._ver = ver;
  const etiquetaDem = modoTotal ? 'Total' : 'Necesidad';

  // Persistir último cómputo para exportar PDF/CSV sin recomputar (se
  // actualiza en cada render). exportarTallasPDF() y el CSV lo leen.
  c._ultimoReporte = { rows, tot, escuelasCols: null, generadoEn: new Date(), ver, modoTotal };

  // Escuelas a mostrar como columnas:
  // - Si hay filtro de escuelas activo, usar esas.
  // - Sino, autodetectar todas las que tengan demanda > 0 en las filas visibles.
  const escEnCols = !!f.escuelasEnColumnas;
  let escuelasCols = [];
  if (escEnCols) {
    if (f.escuelas && f.escuelas.length > 0) {
      escuelasCols = f.escuelas.map(eid => c.escuelas[eid]).filter(Boolean);
    } else {
      const auto = new Set();
      for (const r of rows) for (const eid of r.porEsc.keys()) auto.add(eid);
      escuelasCols = [...auto]
        .map(eid => c.escuelas[eid]).filter(Boolean)
        .sort((a,b) => (a.alias || a.nombre).localeCompare(b.alias || b.nombre, 'es'));
    }
  }
  if (c._ultimoReporte) c._ultimoReporte.escuelasCols = escuelasCols;

  // ─── UI ───────────────────────────────────────────────────────────
  const escuelasSel = new Set(f.escuelas || []);
  const escChips = (f.escuelas || []).map(eid => {
    const e = c.escuelas[eid]; if (!e) return '';
    return `<span class="btn btn-sm btn-primary" style="cursor:default">
      🏫 ${e.alias || e.nombre}
      <span style="margin-left:4px;cursor:pointer" onclick="quitarTallasEsc('${eid}')">✕</span>
    </span>`;
  }).join('');
  const escDisp = escuelasArr.filter(e => !escuelasSel.has(e.id));

  // Chips multi-prenda
  const chipsPrendas = prendasUnicas.map(p => {
    const sel = prendasFiltradas.has(p);
    return `<button class="btn btn-sm ${sel?'btn-primary':'btn-ghost'}"
      onclick="togglePrendaTallas('${p.replace(/'/g,"\\'")}')"
      style="font-weight:${sel?'700':'normal'}">${p}</button>`;
  }).join('');

  // Contar filtros activos (vs defaults) para mostrar badge en el panel
  const incluirOff = (!f.incluirCorte) + (!f.incluirProd) + (!f.incluirBodega) + (!f.incluirPool);
  const filtrosActivos = (prendasFiltradas.size > 0 ? 1 : 0)
    + (f.talla ? 1 : 0)
    + ((f.escuelas || []).length > 0 ? 1 : 0)
    + (f.ocultarCubiertas ? 1 : 0)
    + (f.subtotalGrupos ? 1 : 0)
    + (incluirOff > 0 ? 1 : 0);

  // Resumen textual rápido de qué hay aplicado (para mostrar en el header)
  const resumenFiltros = [];
  if (prendasFiltradas.size > 0) resumenFiltros.push(`${prendasFiltradas.size} prenda${prendasFiltradas.size>1?'s':''}`);
  if (f.talla) resumenFiltros.push(`talla ${f.talla}`);
  if ((f.escuelas || []).length > 0) resumenFiltros.push(`${f.escuelas.length} escuela${f.escuelas.length>1?'s':''}`);
  if (f.ocultarCubiertas) resumenFiltros.push('ocultando cubiertas');
  if (f.soloCriticas) resumenFiltros.push('🔥 solo críticas');
  const resumenStr = resumenFiltros.length > 0
    ? resumenFiltros.join(' · ')
    : 'sin filtros (todo)';

  // Panel abierto por default solo si NO hay filtros (para enseñar la
  // existencia de opciones). Cuando hay filtros, dejarlo colapsado para
  // no taparlos al usuario que sabe lo que aplicó.
  const _panelOpen = (typeof c._panelFiltrosOpen === 'boolean') ? c._panelFiltrosOpen : (filtrosActivos === 0);

  root.innerHTML = `
    <!-- Toolbar siempre visible: resumen + acciones (PDF + refrescar) -->
    <div class="card" style="padding:8px 12px;margin-bottom:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <div style="display:flex;flex-direction:column;flex:1;min-width:160px">
        <div style="font-size:12px;color:#555;font-weight:600"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-avance"/></svg> Reporte por talla</div>
        <div style="font-size:11px;color:#888">${resumenStr}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <button class="btn btn-sm ${f.soloCriticas ? 'btn-primary' : 'btn-ghost'}" onclick="onTallasFiltro('soloCriticas', ${!f.soloCriticas})" title="Mostrar solo las tallas que faltan o están al límite (balance ≤ 0), las más críticas arriba" style="font-weight:${f.soloCriticas ? '700' : '600'}"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-alerta"/></svg> Solo críticas</button>
        <button class="btn btn-sm ${f.modoTotal ? 'btn-primary' : 'btn-ghost'}" onclick="onTallasFiltro('modoTotal', ${!f.modoTotal})" title="Σ Total temporada: cuenta TODAS las piezas (incluye empacadas/entregadas), como el TOTAL del Excel. Apagado = solo lo pendiente.">Σ Total</button>
        <button class="btn btn-ghost btn-sm" onclick="copiarTallasTabla()" title="Copiar la tabla al portapapeles — péguela directo en Excel o WhatsApp"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-lista"/></svg> Copiar</button>
        <button class="btn btn-ghost btn-sm" onclick="exportarTallasCSV()" title="Descargar la tabla como CSV (abre en Excel)"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> CSV</button>
        <select onchange="onTallasFiltro('orientacionPDF', this.value)" title="Orientación del PDF" style="padding:6px 8px;font-size:12px;border:1px solid var(--borde);border-radius:6px;background:white">
          <option value="horizontal" ${(f.orientacionPDF||'horizontal')==='horizontal'?'selected':''}>📄 Horizontal</option>
          <option value="vertical" ${f.orientacionPDF==='vertical'?'selected':''}>📃 Vertical</option>
        </select>
        <button class="btn btn-primary btn-sm" onclick="exportarTallasPDF()" title="Descargar el reporte actual (con los filtros aplicados) en PDF"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> PDF</button>
        <button class="btn btn-ghost btn-sm" onclick="initTallasResumen()" title="Recargar datos"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-recargar"/></svg></button>
      </div>
    </div>

    <!-- Filtros colapsables: por defecto cerrados si hay filtros (no tapar al user) -->
    <details ${_panelOpen ? 'open' : ''} ontoggle="tallasResumenCache._panelFiltrosOpen = this.open" style="margin-bottom:10px">
      <summary style="cursor:pointer;list-style:none;padding:10px 14px;background:white;border-radius:8px;font-weight:600;font-size:13px;color:#1F4E79;display:flex;align-items:center;justify-content:space-between;user-select:none;border:1px solid var(--borde)">
        <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-ajustes"/></svg> Filtros ${filtrosActivos > 0 ? `<span style="background:var(--azul);color:white;border-radius:10px;padding:1px 7px;font-size:11px;margin-left:4px">${filtrosActivos}</span>` : '<span style="color:#888;font-weight:400;margin-left:4px;font-size:11px">(ninguno)</span>'}</span>
        <span style="opacity:0.6;font-size:11px">▼</span>
      </summary>
      <div style="padding:12px;background:white;border:1px solid var(--borde);border-top:none;border-radius:0 0 8px 8px;display:flex;flex-direction:column;gap:12px">

        <!-- Prendas (chips multi) -->
        <div>
          <div style="font-size:11px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between">
            <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-camisa"/></svg> Prendas (multi)</span>
            ${prendasFiltradas.size > 0
              ? `<button class="btn btn-ghost btn-sm" onclick="limpiarPrendasTallas()" style="font-size:10px;padding:2px 8px">✕ Limpiar</button>`
              : `<span style="font-size:10px;color:#888;font-weight:400;text-transform:none">Ninguna = todas</span>`}
          </div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
            ${chipsPrendas}
          </div>
        </div>

        <!-- Talla + escuelas (filtros de scope) -->
        <div style="padding-top:8px;border-top:1px dashed #E0E0E0">
          <div style="font-size:11px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> Talla y escuelas</div>
          <div class="field" style="margin-bottom:6px">
            <label>Talla específica</label>
            <select onchange="onTallasFiltro('talla', this.value)">
              <option value="">Todas las tallas</option>
              ${tallasUnicas.map(t => `<option value="${t}" ${f.talla===t?'selected':''}>${t}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${escChips}
            ${escDisp.length > 0 ? `
              <select onchange="if(this.value){agregarTallasEsc(this.value); this.value='';}" style="padding:6px 8px;font-size:12px">
                <option value="">+ Filtrar por escuela…</option>
                ${escDisp.map(e => `<option value="${e.id}">${e.alias || e.nombre}</option>`).join('')}
              </select>
            ` : ''}
            ${(f.escuelas || []).length === 0 ? '<span style="font-size:11px;color:#888">Sin filtro = todas las escuelas con demanda</span>' : ''}
          </div>
        </div>

        <!-- Qué incluir en el cálculo de suministro -->
        <div style="padding-top:8px;border-top:1px dashed #E0E0E0">
          <div style="font-size:11px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-avance"/></svg> Incluir en suministro</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;font-size:13px">
            <label style="display:flex;gap:6px;align-items:center;cursor:pointer;padding:6px 8px;background:#F5F7FA;border-radius:6px">
              <input type="checkbox" ${f.incluirCorte?'checked':''} onchange="onTallasFiltro('incluirCorte', this.checked)" style="width:auto">
              <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-tijera"/></svg> Corte</span>
            </label>
            <label style="display:flex;gap:6px;align-items:center;cursor:pointer;padding:6px 8px;background:#F5F7FA;border-radius:6px">
              <input type="checkbox" ${f.incluirProd?'checked':''} onchange="onTallasFiltro('incluirProd', this.checked)" style="width:auto">
              <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-hilo"/></svg> Producción</span>
            </label>
            <label style="display:flex;gap:6px;align-items:center;cursor:pointer;padding:6px 8px;background:#F5F7FA;border-radius:6px">
              <input type="checkbox" ${f.incluirBodega?'checked':''} onchange="onTallasFiltro('incluirBodega', this.checked)" style="width:auto">
              <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> Bodega</span>
            </label>
            <label style="display:flex;gap:6px;align-items:center;cursor:pointer;padding:6px 8px;background:#F5F7FA;border-radius:6px">
              <input type="checkbox" ${f.incluirPool?'checked':''} onchange="onTallasFiltro('incluirPool', this.checked)" style="width:auto">
              <span><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> Pool acaparado</span>
            </label>
          </div>
        </div>

        <!-- Opciones de visualización -->
        <div style="padding-top:8px;border-top:1px dashed #E0E0E0">
          <div style="font-size:11px;font-weight:700;color:#666;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-ajustes"/></svg> Visualización del reporte</div>
          <div style="display:flex;flex-direction:column;gap:6px;font-size:13px">
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="checkbox" ${f.ocultarCubiertas?'checked':''} onchange="onTallasFiltro('ocultarCubiertas', this.checked)" style="width:auto">
              <span>Ocultar filas cubiertas (balance ≥ 0)</span>
            </label>
            <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
              <input type="checkbox" ${f.escuelasEnColumnas?'checked':''} onchange="onTallasFiltro('escuelasEnColumnas', this.checked)" style="width:auto;margin-top:3px">
              <span>Escuelas como columnas <span style="font-size:11px;color:#888;display:block;font-weight:400">${(f.escuelas||[]).length>0?'Solo las elegidas arriba':'Todas las que tengan demanda'}</span></span>
            </label>
            <label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer" title="Agregar sub-total por grupo_produccion de las escuelas (PDF)">
              <input type="checkbox" ${f.subtotalGrupos?'checked':''} onchange="onTallasFiltro('subtotalGrupos', this.checked)" style="width:auto;margin-top:3px">
              <span>Σ Sub-total por grupo de escuelas <span style="font-size:11px;color:#888;display:block;font-weight:400">Agrega columna de suma por grupo_produccion</span></span>
            </label>
          </div>
        </div>

      </div>
    </details>

    <!-- KPIs totales (etapas sin datos no muestran card: menos ruido) -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px;margin-bottom:10px">
      <div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">${modoTotal ? 'Total temporada' : 'Demanda total'}</div>
        <div style="font-size:20px;font-weight:700">${tot.demanda.toLocaleString()}</div>
      </div>
      ${ver.corte ? `<div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">En corte</div>
        <div style="font-size:20px;font-weight:700;color:#888">${tot.corte.toLocaleString()}</div>
      </div>` : ''}
      ${ver.prod ? `<div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">En producción</div>
        <div style="font-size:20px;font-weight:700;color:#4a8">${tot.prod.toLocaleString()}</div>
      </div>` : ''}
      <div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">En bodega</div>
        <div style="font-size:20px;font-weight:700;color:var(--azul)">${tot.stockLibre.toLocaleString()}</div>
      </div>
      ${ver.pool ? `<div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">Pool</div>
        <div style="font-size:20px;font-weight:700;color:#a82">${tot.pool.toLocaleString()}</div>
      </div>` : ''}
      <div class="card" style="padding:8px;text-align:center">
        <div style="font-size:10px;color:#666">Balance</div>
        <div style="font-size:20px;font-weight:700;color:${tot.balance<0?'var(--rojo)':'var(--verde)'}">${tot.balance>=0?'+':''}${tot.balance.toLocaleString()}</div>
      </div>
    </div>

    <!-- Tabla principal -->
    <div class="card" style="padding:0;overflow:hidden">
      <div style="background:#F5F7FA;padding:8px 12px;font-weight:600">
        📊 Detalle por talla
        ${escEnCols ? `<span style="font-size:11px;color:#666;font-weight:normal;margin-left:6px">(escuelas en columnas)</span>` : ''}
      </div>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px;min-width:780px">
          <thead>
            <tr style="background:#FAFAFA">
              <th style="padding:6px 8px;text-align:left;width:32px"></th>
              ${(() => {
                // Encabezados ordenables (click alterna asc → desc → default)
                const thSort = (col, label, align) => {
                  const act = f.ordenCol === col;
                  const flecha = act ? (f.ordenDir === 'asc' ? ' ▲' : ' ▼') : '';
                  return `<th style="padding:6px 8px;text-align:${align};cursor:pointer;user-select:none;white-space:nowrap;${act?'color:var(--azul)':''}"
                    onclick="ordenarTallasPor('${col}')" title="Ordenar por ${label} (click de nuevo invierte)">${label}${flecha}</th>`;
                };
                return thSort('prenda','Prenda','left') + thSort('talla','Talla','left') + thSort('demanda', modoTotal?'Total':'Necesidad','right');
              })()}
              ${escuelasCols.map(e => `<th style="padding:6px 8px;text-align:right;font-size:11px" title="${e.nombre||''}"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-escuela"/></svg> ${e.alias || e.nombre}</th>`).join('')}
              ${ver.corte ? `<th style="padding:6px 8px;text-align:right" title="Bultos cortados sin etapas iniciadas"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-tijera"/></svg> Corte</th>` : ''}
              ${ver.prod ? `<th style="padding:6px 8px;text-align:right"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-hilo"/></svg> Producción</th>` : ''}
              ${ver.bodega ? `<th style="padding:6px 8px;text-align:right"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg> Bodega</th>` : ''}
              ${ver.pool ? `<th style="padding:6px 8px;text-align:right"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-entrada"/></svg> Pool</th>` : ''}
              ${(() => {
                const act = f.ordenCol === 'balance';
                const flecha = act ? (f.ordenDir === 'asc' ? ' ▲' : ' ▼') : '';
                return `<th style="padding:6px 8px;text-align:right;cursor:pointer;user-select:none;${act?'color:var(--azul)':''}" onclick="ordenarTallasPor('balance')" title="Ordenar por balance">Balance${flecha}</th>`;
              })()}
              <th style="padding:6px 8px;width:36px" title="Ver los alumnos de esa talla en Registro"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-personas"/></svg></th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0 ? `
              <tr><td colspan="${6 + escuelasCols.length + (ver.corte?1:0) + (ver.prod?1:0) + (ver.bodega?1:0) + (ver.pool?1:0)}" style="padding:20px;text-align:center;color:#888">Sin resultados con los filtros aplicados.</td></tr>
            ` : rows.map(r => {
              const exp = c.expandidos.has(r.key);
              const balanceColor = r.balance < 0 ? 'var(--rojo)' : 'var(--verde)';
              const trMain = `
                <tr style="border-top:1px solid #EEE;cursor:pointer" onclick="toggleExpandTalla('${r.key.replace(/'/g,"\\'")}')">
                  <td style="padding:5px 8px;text-align:center">${exp?'▼':'▶'}</td>
                  <td style="padding:5px 8px;font-weight:600">${r.prenda}</td>
                  <td style="padding:5px 8px;font-family:monospace;font-weight:600">${r.talla}</td>
                  <td style="padding:5px 8px;text-align:right;font-weight:700">${r.demanda}</td>
                  ${escuelasCols.map(e => {
                    const n = r.porEsc.get(e.id) || 0;
                    return `<td style="padding:5px 8px;text-align:right;color:${n>0?'#444':'#ccc'}">${n||'·'}</td>`;
                  }).join('')}
                  ${ver.corte ? `<td style="padding:5px 8px;text-align:right;color:#888">${r.corte || '—'}</td>` : ''}
                  ${ver.prod ? `<td style="padding:5px 8px;text-align:right;color:#4a8">${r.prod || 0}</td>` : ''}
                  ${ver.bodega ? `<td style="padding:5px 8px;text-align:right;color:var(--azul)">${r.stockLibre || 0}</td>` : ''}
                  ${ver.pool ? `<td style="padding:5px 8px;text-align:right;color:#a82">${r.pool || 0}</td>` : ''}
                  <td style="padding:5px 8px;text-align:right;font-weight:700;color:${balanceColor}">${r.balance>=0?'+':''}${r.balance}</td>
                  <td style="padding:5px 4px;text-align:center" onclick="event.stopPropagation()">
                    <button class="btn-mini" onclick="verAlumnosPorTalla('${r.talla.replace(/'/g,"\\'")}')" title="Ver en Registro los alumnos con talla ${r.talla}"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-personas"/></svg></button>
                  </td>
                </tr>
              `;
              if (!exp) return trMain;
              // Detalle por escuela (solo cuando NO está en modo columnas, para no duplicar)
              if (escEnCols) return trMain;
              const filasEsc = [...r.porEsc.entries()]
                .sort((a,b) => b[1] - a[1])
                .map(([eid, n]) => {
                  const e = c.escuelas[eid];
                  if (!e) return '';
                  const poolEsc = (r.poolPorEsc.get(eid) || 0);
                  return `
                    <tr style="background:#FAFCFF;border-top:1px solid #f0f0f0">
                      <td></td>
                      <td colspan="2" style="padding:4px 8px 4px 24px;font-size:11px;color:#555">
                        🏫 ${e.alias || e.nombre}
                      </td>
                      <td style="padding:4px 8px;text-align:right;font-size:11px">${n}</td>
                      ${ver.corte ? `<td></td>` : ''}
                      ${ver.prod ? `<td></td>` : ''}
                      ${ver.bodega ? `<td></td>` : ''}
                      ${ver.pool ? `<td style="padding:4px 8px;text-align:right;font-size:11px;color:#a82">${poolEsc || ''}</td>` : ''}
                      <td style="padding:4px 8px;text-align:right;font-size:11px;color:${poolEsc>=n?'var(--verde)':'#888'}">${poolEsc>=n?'cubierto':''}</td>
                    </tr>
                  `;
                }).join('');
              return trMain + filasEsc;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div style="text-align:center;margin-top:8px;color:#888;font-size:11px">
      ${rows.length} fila(s). ${escEnCols
        ? 'Escuelas mostradas como columnas (necesidad por escuela).'
        : 'Toque una fila para desglosar por escuela.'}
    </div>
  `;
}

function agregarTallasEsc(eid) {
  const arr = tallasResumenCache.filtros.escuelas || [];
  if (!arr.includes(eid)) arr.push(eid);
  tallasResumenCache.filtros.escuelas = arr;
  renderTallasResumen();
}
function quitarTallasEsc(eid) {
  tallasResumenCache.filtros.escuelas =
    (tallasResumenCache.filtros.escuelas || []).filter(id => id !== eid);
  // Si vacía y estaba en modo columnas, apagar
  if (tallasResumenCache.filtros.escuelas.length === 0) {
    tallasResumenCache.filtros.escuelasEnColumnas = false;
  }
  renderTallasResumen();
}

// ─── Exportar reporte por talla a PDF ────────────────────────────────
// V5: usa la API nativa de impresión del browser via iframe oculto, en
// vez de html2pdf/html2canvas (que daban blanco en Chrome Android por
// issues de layout off-screen). Al hacer print() en el iframe, Android
// abre el dialog "Imprimir o guardar como PDF" — el usuario elige PDF
// y queda guardado. Funciona en Chrome móvil/desktop, Safari iOS, etc.
async function exportarTallasPDF() {
  const c = tallasResumenCache;
  const f = c.filtros;
  if (!c._ultimoReporte || !Array.isArray(c._ultimoReporte.rows)) {
    renderTallasResumen();
    if (!c._ultimoReporte) { alert('No hay datos para exportar.'); return; }
  }
  const { rows, tot, escuelasCols, generadoEn } = c._ultimoReporte;
  // Flags efectivos de columnas (toggle + auto-ocultar vacías) — los computa
  // renderTallasResumen y acá se reutilizan para que PDF = pantalla.
  const ver = c._ultimoReporte.ver
    || { corte: f.incluirCorte, prod: f.incluirProd, bodega: f.incluirBodega, pool: f.incluirPool };
  const etiquetaDem = c._ultimoReporte.modoTotal ? 'Total' : 'Necesidad';
  if (rows.length === 0) {
    alert('Sin filas para exportar con los filtros actuales. Ajuste los filtros y vuelva a intentar.');
    return;
  }

  const esc = escuelasCols || [];
  const showEsc = !!f.escuelasEnColumnas && esc.length > 0;
  const fecha = (generadoEn instanceof Date ? generadoEn : new Date());
  const fmtFecha = fecha.toLocaleString('es-SV', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
  const fileFecha = fecha.toISOString().slice(0, 16).replace(/[:T]/g, '-');

  // Filtros activos como texto legible
  const filtroPartes = [];
  if (f.prendas && f.prendas.length > 0) filtroPartes.push(`Prendas: <strong>${f.prendas.join(', ')}</strong>`);
  else filtroPartes.push('Prendas: todas');
  if (f.talla) filtroPartes.push(`Talla: <strong>${f.talla}</strong>`);
  if (f.escuelas && f.escuelas.length > 0) {
    const nombres = f.escuelas.map(eid => (c.escuelas[eid] || {}).alias || (c.escuelas[eid] || {}).nombre).filter(Boolean).join(', ');
    filtroPartes.push(`Escuelas: <strong>${nombres}</strong>`);
  }
  if (f.ocultarCubiertas) filtroPartes.push('<em>(ocultando cubiertas)</em>');
  const incluyendo = [
    ver.corte  ? 'Corte'      : null,
    ver.prod   ? 'Producción' : null,
    ver.bodega ? 'Bodega'     : null,
    ver.pool   ? 'Pool'       : null,
  ].filter(Boolean).join(' + ');
  filtroPartes.push(`Incluye: <strong>${incluyendo || '(ninguno)'}</strong>`);

  // KPIs cards
  const kpi = (label, val, color) =>
    `<td style="border:1px solid #DDD;padding:6px 8px;text-align:center;background:#F8FBFF">
       <div style="font-size:9px;color:#666;text-transform:uppercase;letter-spacing:.5px">${label}</div>
       <div style="font-size:16px;font-weight:700;color:${color}">${val}</div>
     </td>`;

  const kpisRow = `
    <table style="width:100%;border-collapse:collapse;margin:8px 0 12px 0">
      <tr>
        ${kpi(c._ultimoReporte.modoTotal ? 'Total temporada' : 'Demanda total', tot.demanda.toLocaleString(), '#222')}
        ${ver.corte  ? kpi('En corte',      (tot.corte||0).toLocaleString(),       '#888') : ''}
        ${ver.prod   ? kpi('En producción', tot.prod.toLocaleString(),              '#2a8f4a') : ''}
        ${ver.bodega ? kpi('En bodega',     tot.stockLibre.toLocaleString(),        '#1F4E79') : ''}
        ${ver.pool   ? kpi('Pool acaparado',tot.pool.toLocaleString(),              '#a82') : ''}
        ${kpi('Balance', (tot.balance >= 0 ? '+' : '') + tot.balance.toLocaleString(), tot.balance < 0 ? '#C00' : '#2a8f4a')}
      </tr>
    </table>`;

  // Agrupar rows por prenda (cada prenda en una página separada).
  // Excepción: FALDA y FALDA C.E van JUNTAS en una misma página, mezcladas
  // y ordenadas por talla + largo, con la columna Prenda visible.
  const numSuministro = (ver.corte?1:0) + (ver.prod?1:0) + (ver.bodega?1:0) + (ver.pool?1:0);
  // Normaliza: upper + trim + underscore/hyphen → espacio + colapsar espacios.
  // Cualquier variante de FALDA (con/sin elástico, con o sin puntos, con
  // underscore como en FALDA_C.E) entra al mismo grupo combinado para que
  // se intercalen ordenadas por talla y largo en una misma página.
  // NO se mezcla con FALDA_BEIGE u otras (esas siguen como grupos aparte).
  const normPrenda = (p) => String(p || '').toUpperCase().trim().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ');
  const esFaldaVar = (p) => {
    const n = normPrenda(p);
    return n === 'FALDA'
      || /^FALDA\s*C\.?\s*E\.?$/.test(n)
      || /^FALDA\s+CON\s+EL[AÁ]STICO$/.test(n);
  };
  const groupMap = new Map();
  const groupOrder = [];
  for (const r of rows) {
    const key = esFaldaVar(r.prenda) ? '__FALDA_COMBI__' : r.prenda;
    if (!groupMap.has(key)) { groupMap.set(key, []); groupOrder.push(key); }
    groupMap.get(key).push(r);
  }

  // Parser de talla para orden por número + largo. Tallas tipo: B8, B8-3L,
  // B10+5L, F12, etc. Sufijo de largo: '' < -3L < -5L < +5L.
  function parseTallaParts(t) {
    const m = String(t || '').match(/^([A-Z]*)(\d+)(.*)$/);
    if (!m) return { num: 9999, sufijoOrden: 99, sufijoStr: String(t||'') };
    const sufijo = m[3] || '';
    const sufijoOrden = sufijo === '' ? 0
      : sufijo === '-3L' ? 1 : sufijo === '-5L' ? 2 : sufijo === '+5L' ? 3 : 99;
    return { num: parseInt(m[2], 10) || 0, sufijoOrden, sufijoStr: sufijo };
  }
  function cmpTalla(a, b) {
    const ta = parseTallaParts(a.talla), tb = parseTallaParts(b.talla);
    if (ta.num !== tb.num) return ta.num - tb.num;
    if (ta.sufijoOrden !== tb.sufijoOrden) return ta.sufijoOrden - tb.sufijoOrden;
    if (ta.sufijoStr !== tb.sufijoStr) return ta.sufijoStr.localeCompare(tb.sufijoStr);
    return (a.prenda || '').localeCompare(b.prenda || '');
  }
  for (const grp of groupMap.values()) grp.sort(cmpTalla);

  // Estilos compartidos. Headers TODOS verticales (consistencia visual y
  // así caben columnas angostas con texto completo). Usa position:absolute
  // + transform:rotate(-90deg), patrón que sí renderiza en print Android.
  const thVert = 'background:#1F4E79;color:white;padding:0;height:130px;border:1px solid #1F4E79;position:relative;vertical-align:middle;text-align:center';
  const thVertInner = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-90deg);transform-origin:center center;white-space:nowrap;font-size:12pt;font-weight:600;width:120px;text-align:center;line-height:1';
  const thEscInner = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-90deg);transform-origin:center center;white-space:nowrap;font-size:11pt;font-weight:600;width:120px;text-align:center;line-height:1';
  const tdS = 'padding:5px 6px;border:1px solid #E5E5E5;font-size:12pt;text-align:right;font-family:Arial,sans-serif';
  const tdL = tdS + ';text-align:left';
  const tdEsc = 'padding:5px 2px;border:1px solid #E5E5E5;font-size:10pt;text-align:center;font-family:Arial,sans-serif';

  // Construye la lista de columnas para la sección "escuelas" del PDF.
  // Si f.subtotalGrupos está activo, agrupa por escuela.grupo_produccion
  // y agrega una columna "Σ Grupo X" después de cada grupo con >1 esc.
  // Cada item: { tipo: 'esc', escuela } o { tipo: 'subtotal', grupo, escuelas }.
  function buildEscColsExt(escuelas, withSubtotal) {
    if (!withSubtotal) return escuelas.map(e => ({ tipo: 'esc', escuela: e }));
    const groupMap = new Map();
    const groupOrder = [];
    for (const e of escuelas) {
      const grp = e.grupo_produccion || '__SIN_GRUPO__';
      if (!groupMap.has(grp)) { groupMap.set(grp, []); groupOrder.push(grp); }
      groupMap.get(grp).push(e);
    }
    // Sin grupo al final
    const ordered = groupOrder.filter(g => g !== '__SIN_GRUPO__');
    if (groupMap.has('__SIN_GRUPO__')) ordered.push('__SIN_GRUPO__');
    const cols = [];
    for (const grp of ordered) {
      const escsGrp = groupMap.get(grp);
      for (const e of escsGrp) cols.push({ tipo: 'esc', escuela: e });
      // Sub-total solo si grupo tiene nombre y >1 escuela (sino es redundante)
      if (grp !== '__SIN_GRUPO__' && escsGrp.length > 1) {
        cols.push({ tipo: 'subtotal', grupo: grp, escuelas: escsGrp });
      }
    }
    return cols;
  }

  function buildTablaGrupo(grupoKey, groupRows, isFirst) {
    const isCombi = grupoKey === '__FALDA_COMBI__';
    const nombrePrenda = isCombi ? 'FALDA + FALDA C.E' : grupoKey;
    const subtitulo = isCombi
      ? `<h2 style="margin:10px 0 6px;font-size:18pt;color:#1F4E79;font-weight:700">👗 FALDA + FALDA C.E <span style="font-size:11pt;font-weight:400;color:#666">(mezcladas, ordenadas por talla y largo · tallas con prefijo <strong>FCE</strong> = con elástico)</span></h2>`
      : `<h2 style="margin:10px 0 6px;font-size:18pt;color:#1F4E79;font-weight:700">👕 ${nombrePrenda}</h2>`;

    // Columnas extendidas: escuelas + sub-totales por grupo_produccion
    // si el usuario activó el toggle (y hay escuelas con grupo definido).
    const colsExt = showEsc ? buildEscColsExt(esc, !!f.subtotalGrupos) : [];
    const numEscCols = colsExt.length;

    // Sin columna "Prenda" en ningún grupo — el subtítulo ya identifica
    // el grupo. En el grupo combinado FALDA+CE, agregamos sufijo "(CE)"
    // a la talla cuando la prenda es FALDA con elástico para distinguir.
    const wTalla = 12, wNec = 8, wSum = 7, wBal = 9;
    const fijoTotal = wTalla + wNec + (numSuministro * wSum) + wBal;
    const escW = numEscCols > 0 ? ((100 - fijoTotal) / numEscCols) : 0;

    // Estilos sub-total: fondo dorado para distinguir vs escuelas (azul)
    const thSubVert = 'background:#C9961A;color:white;padding:0;height:130px;border:1px solid #B57A00;position:relative;vertical-align:middle;text-align:center';
    const tdSub = 'padding:5px 2px;border:1px solid #B57A00;font-size:10pt;text-align:center;font-family:Arial,sans-serif;background:#FFF3CC;font-weight:700;color:#7A4D00';

    const cg = `<colgroup>
      <col style="width:${wTalla}%">
      <col style="width:${wNec}%">
      ${colsExt.map(() => `<col style="width:${escW.toFixed(3)}%">`).join('')}
      ${ver.corte  ? `<col style="width:${wSum}%">` : ''}
      ${ver.prod   ? `<col style="width:${wSum}%">` : ''}
      ${ver.bodega ? `<col style="width:${wSum}%">` : ''}
      ${ver.pool   ? `<col style="width:${wSum}%">` : ''}
      <col style="width:${wBal}%">
    </colgroup>`;

    const hdr = `
      <th style="${thVert}"><div style="${thVertInner}">Talla</div></th>
      <th style="${thVert}"><div style="${thVertInner}">${etiquetaDem}</div></th>
      ${colsExt.map(c => {
        if (c.tipo === 'esc') {
          const e = c.escuela;
          return `<th style="${thVert}" title="${(e.nombre||'').replace(/"/g,'&quot;')}"><div style="${thEscInner}">🏫 ${e.alias || e.nombre}</div></th>`;
        }
        // subtotal
        return `<th style="${thSubVert}" title="Sub-total grupo ${c.grupo} (${c.escuelas.length} escuelas)"><div style="${thEscInner}">Σ ${c.grupo}</div></th>`;
      }).join('')}
      ${ver.corte  ? `<th style="${thVert}"><div style="${thVertInner}">✂️ Corte</div></th>` : ''}
      ${ver.prod   ? `<th style="${thVert}"><div style="${thVertInner}">🏭 Prod.</div></th>` : ''}
      ${ver.bodega ? `<th style="${thVert}"><div style="${thVertInner}">📦 Bodega</div></th>` : ''}
      ${ver.pool   ? `<th style="${thVert}"><div style="${thVertInner}">📥 Pool</div></th>` : ''}
      <th style="${thVert}"><div style="${thVertInner}">Balance</div></th>`;

    // En el grupo combinado las tallas FALDA C.E vienen con prefijo "FCE"
    // (ej. FCE635) y las FALDA normales con "F" (ej. F635), así que no
    // hace falta sufijo extra para distinguirlas — el código ya lo indica.

    const dr = groupRows.map((r, i) => {
      const bg = i % 2 === 0 ? 'background:white' : 'background:#FAFAFA';
      const balColor = r.balance < 0 ? '#C00' : '#2a8f4a';
      return `<tr style="${bg}">
        <td style="${tdL};font-family:monospace;font-weight:700">${r.talla}</td>
        <td style="${tdS};font-weight:700">${r.demanda}</td>
        ${colsExt.map(c => {
          if (c.tipo === 'esc') {
            const n = r.porEsc.get(c.escuela.id) || 0;
            return `<td style="${tdEsc};color:${n>0?'#222':'#CCC'}">${n||'·'}</td>`;
          }
          const sumGrp = c.escuelas.reduce((s, e) => s + (r.porEsc.get(e.id) || 0), 0);
          return `<td style="${tdSub}">${sumGrp||'·'}</td>`;
        }).join('')}
        ${ver.corte  ? `<td style="${tdS};color:#888">${r.corte || '—'}</td>` : ''}
        ${ver.prod   ? `<td style="${tdS};color:#2a8f4a">${r.prod || 0}</td>` : ''}
        ${ver.bodega ? `<td style="${tdS};color:#1F4E79">${r.stockLibre || 0}</td>` : ''}
        ${ver.pool   ? `<td style="${tdS};color:#a82">${r.pool || 0}</td>` : ''}
        <td style="${tdS};font-weight:700;color:${balColor}">${r.balance>=0?'+':''}${r.balance}</td>
      </tr>`;
    }).join('');

    // Totales del grupo (no globales)
    const gTot = groupRows.reduce((s, r) => ({
      demanda: s.demanda + r.demanda, corte: s.corte + r.corte, prod: s.prod + r.prod,
      stockLibre: s.stockLibre + r.stockLibre, pool: s.pool + r.pool, balance: s.balance + r.balance,
    }), { demanda: 0, corte: 0, prod: 0, stockLibre: 0, pool: 0, balance: 0 });

    const tr = `<tr style="background:#E8F0FE;font-weight:700">
      <td style="${tdL};font-weight:700">TOTAL ${nombrePrenda}</td>
      <td style="${tdS};font-weight:700">${gTot.demanda}</td>
      ${colsExt.map(c => {
        if (c.tipo === 'esc') {
          const sum = groupRows.reduce((s, r) => s + (r.porEsc.get(c.escuela.id) || 0), 0);
          return `<td style="${tdEsc};font-weight:700">${sum||'·'}</td>`;
        }
        const sumGrp = groupRows.reduce((s, r) =>
          s + c.escuelas.reduce((s2, e) => s2 + (r.porEsc.get(e.id) || 0), 0), 0);
        return `<td style="${tdSub}">${sumGrp||'·'}</td>`;
      }).join('')}
      ${ver.corte  ? `<td style="${tdS};font-weight:700">${gTot.corte}</td>` : ''}
      ${ver.prod   ? `<td style="${tdS};font-weight:700">${gTot.prod}</td>` : ''}
      ${ver.bodega ? `<td style="${tdS};font-weight:700">${gTot.stockLibre}</td>` : ''}
      ${ver.pool   ? `<td style="${tdS};font-weight:700">${gTot.pool}</td>` : ''}
      <td style="${tdS};font-weight:700;color:${gTot.balance<0?'#C00':'#2a8f4a'}">${gTot.balance>=0?'+':''}${gTot.balance}</td>
    </tr>`;

    // Grupos chicos (≤8 filas) envueltos con page-break-inside:avoid
    // para que NO se rompan a media tabla — quedan compactos en la
    // página que estén. Para los grandes el browser pagina natural.
    const isSmall = groupRows.length <= 8;
    const wrapStyle = isSmall ? 'page-break-inside:avoid' : '';
    // Si es chiquito, no forzar page-break-before (deja que el browser
    // lo acomode al final de la página anterior si hay espacio).
    const pageBreak = (isFirst || isSmall) ? '' : '<div style="page-break-before:always"></div>';

    return `${pageBreak}<div style="${wrapStyle}">${subtitulo}<table style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif;table-layout:fixed">${cg}<thead><tr>${hdr}</tr></thead><tbody>${dr}${tr}</tbody></table></div>`;
  }

  const tablasHtml = groupOrder.map((key, idx) =>
    buildTablaGrupo(key, groupMap.get(key), idx === 0)
  ).join('');

  const html = `
    <div style="font-family:Arial,sans-serif;color:#222;padding:6px">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1F4E79;padding-bottom:6px;margin-bottom:8px">
        <div>
          <div style="font-size:18px;font-weight:700;color:#1F4E79">📊 Reporte por talla — Taller IMIS</div>
          <div style="font-size:11px;color:#666;margin-top:2px">Estado de demanda vs suministro (corte, producción, bodega, pool)</div>
        </div>
        <div style="text-align:right;font-size:10px;color:#666">
          <div>Generado: <strong>${fmtFecha}</strong></div>
          <div>${rows.length} fila(s) · ${showEsc ? esc.length + ' escuela(s) en columnas' : 'sin desglose por escuela'}</div>
        </div>
      </div>
      <div style="font-size:10px;color:#444;line-height:1.5;margin-bottom:4px">
        ${filtroPartes.join(' &nbsp;·&nbsp; ')}
      </div>
      ${kpisRow}
      ${tablasHtml}
      <div style="margin-top:10px;font-size:9px;color:#888;text-align:center">
        Generado desde Taller IMIS · ${c._ultimoReporte.modoTotal
          ? '<strong>Total</strong> = todas las piezas de la temporada (incluye empacadas/entregadas)'
          : '<strong>Necesidad</strong> = piezas pendientes (no empacadas/entregadas)'} ·
        <strong>Balance</strong> = (corte + producción + bodega + pool) − necesidad
      </div>
    </div>`;

  const orientacion = (f.orientacionPDF === 'vertical') ? 'portrait' : 'landscape';
  console.log('[tallas PDF] v6 — orientación:', orientacion, 'rows:', rows.length, 'esc:', esc.length);

  // Construir documento HTML completo con @page para tamaño Letter +
  // orientación elegida por el usuario. El browser maneja paginación.
  const docHtml = `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8">
<title>tallas-resumen-${fileFecha}</title>
<style>
  @page { size: letter ${orientacion}; margin: 0.25in; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; color: #222; font-family: Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { padding: 6px; }
  table { border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  h2 { page-break-after: avoid; }
  @media print {
    body { padding: 0; }
  }
</style>
</head>
<body>${html}</body>
</html>`;

  // Throttle suave: si tocó hace menos de 1s, ignorar (evita doble-tap).
  // Usa timestamp en vez de boolean para que NO se quede pegado si algo falla.
  const now = Date.now();
  if (now - (window._tallasPdfLastTry || 0) < 1000) {
    console.warn('[tallas PDF] throttle (doble-tap), ignorando');
    return;
  }
  window._tallasPdfLastTry = now;

  let iframe = null;
  try {
    // Iframe usando srcdoc — más confiable en PWA standalone que el
    // approach document.write(), que en algunos contextos (Chrome
    // Android instalado como PWA) puede no triggerear el evento load.
    iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('sandbox', 'allow-same-origin allow-modals allow-scripts');
    // Esperar load ANTES de inyectar srcdoc — así no perdemos el evento.
    const loaded = new Promise((resolve, reject) => {
      iframe.addEventListener('load', () => resolve('load'), { once: true });
      iframe.addEventListener('error', () => reject(new Error('Falló la carga del iframe')), { once: true });
      setTimeout(() => resolve('timeout'), 4000);
    });
    iframe.srcdoc = docHtml;
    document.body.appendChild(iframe);

    const reason = await loaded;
    console.log('[tallas PDF] iframe ready via:', reason);

    // Pausa extra para que fuentes terminen de aplicar
    await new Promise(r => setTimeout(r, 250));

    if (!iframe.contentWindow) throw new Error('contentWindow no disponible — sandbox o navegación bloqueó el iframe');
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    console.log('[tallas PDF] print() OK');
  } catch (e) {
    console.error('[tallas PDF] error:', e);
    // Fallback: abrir ventana nueva con el HTML para que el usuario
    // pueda usar el menú del navegador → Imprimir manualmente.
    try {
      const win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(docHtml);
        win.document.close();
        win.focus();
        setTimeout(() => { try { win.print(); } catch (_) {} }, 500);
      } else {
        alert('No se pudo abrir el PDF (' + (e && e.message || e) +
              ').\n\nPruebe tocar el botón otra vez. Si sigue sin funcionar, ' +
              'cierre y reabra la app desde el ícono.');
      }
    } catch (e2) {
      alert('Error al generar el PDF: ' + (e && e.message || e));
    }
  } finally {
    // Remover iframe después de 30s — algunos browsers cancelan la
    // impresión si se quita antes de que el usuario complete el flujo.
    setTimeout(() => {
      if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 30000);
  }
}

// ── Orden por columna (click en encabezado: asc → desc → default) ────
function ordenarTallasPor(col) {
  const f = tallasResumenCache.filtros;
  if (f.ordenCol === col) {
    if (f.ordenDir === 'asc') f.ordenDir = 'desc';
    else { f.ordenCol = ''; f.ordenDir = 'asc'; }
  } else {
    f.ordenCol = col;
    f.ordenDir = 'asc';
  }
  renderTallasResumen();
}

// ── Exportar la matriz como datos (CSV / portapapeles) ───────────────
// Misma tabla que está en pantalla (filtros y columnas efectivas incluidos),
// con fila TOTAL al final — para pegarla en Excel/WhatsApp o archivarla.
function _tallasMatrizDatos() {
  const c = tallasResumenCache;
  const r = c._ultimoReporte;
  if (!r || !Array.isArray(r.rows) || r.rows.length === 0) return null;
  const esc = r.escuelasCols || [];
  const ver = r.ver || { corte: true, prod: true, bodega: true, pool: true };
  const head = ['Prenda', 'Talla', r.modoTotal ? 'Total' : 'Necesidad',
    ...esc.map(e => e.alias || e.nombre),
    ...(ver.corte ? ['Corte'] : []), ...(ver.prod ? ['Produccion'] : []),
    ...(ver.bodega ? ['Bodega'] : []), ...(ver.pool ? ['Pool'] : []),
    'Balance'];
  const fila = (x) => [x.prenda, x.talla, x.demanda,
    ...esc.map(e => x.porEsc.get(e.id) || 0),
    ...(ver.corte ? [x.corte] : []), ...(ver.prod ? [x.prod] : []),
    ...(ver.bodega ? [x.stockLibre] : []), ...(ver.pool ? [x.pool] : []),
    x.balance];
  const filas = r.rows.map(fila);
  const t = r.tot;
  filas.push(['TOTAL', '', t.demanda,
    ...esc.map(e => r.rows.reduce((s, x) => s + (x.porEsc.get(e.id) || 0), 0)),
    ...(ver.corte ? [t.corte] : []), ...(ver.prod ? [t.prod] : []),
    ...(ver.bodega ? [t.stockLibre] : []), ...(ver.pool ? [t.pool] : []),
    t.balance]);
  return { head, filas };
}

function exportarTallasCSV() {
  const d = _tallasMatrizDatos();
  if (!d) { alert('No hay datos para exportar con los filtros actuales.'); return; }
  const escapa = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = [d.head, ...d.filas].map(row => row.map(escapa).join(',')).join('\r\n');
  // BOM para que Excel abra los acentos bien
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tallas-' + hoyLocal() + '.csv';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

async function copiarTallasTabla() {
  const d = _tallasMatrizDatos();
  if (!d) { alert('No hay datos para copiar con los filtros actuales.'); return; }
  const tsv = [d.head, ...d.filas].map(r => r.join('\t')).join('\n');
  try {
    await navigator.clipboard.writeText(tsv);
    if (typeof showToast === 'function') showToast('✓ Tabla copiada — péguela en Excel, Sheets o WhatsApp', 'success');
    else alert('✓ Tabla copiada al portapapeles');
  } catch (e) {
    alert('No se pudo copiar: ' + e.message);
  }
}
