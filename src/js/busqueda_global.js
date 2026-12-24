// ══════════════════════════════════════════════════════════════════════
// BÚSQUEDA GLOBAL EN EL HEADER
// Input en el nav que matchea contra alumnos (nombre), alumnos de talla
// especial (nombre/NIE) y escuelas (nombre/alias/CDE). Click en resultado
// lleva al destino correspondiente.
// Alumnos y especiales: SOLO los de la temporada elegida en Registro (la
// activa por defecto), para no mezclar la lista precargada de otros años.
// ══════════════════════════════════════════════════════════════════════

let buscadorCache = { alumnos: null, escuelas: null, especiales: null, temporadaId: null, debounce: null, turno: 0 };

// ── Índice de herramientas ───────────────────────────────────────────
// Además de alumnos/escuelas, Ctrl+K encuentra las funciones de la app.
// `kw` = palabras con las que el usuario podría buscarla. `ir()` navega
// (no ejecuta acciones destructivas — solo lleva al lugar).
// oculto2026: lo de antes (alumnos, empaque por escuela) que en 2026 no se usa.
// solo2026: lo nuevo de 2026. Vuelven a verse con Ajustes → «Mostrar lo de
// temporadas anteriores» (core.js · tiOcultar2026).
const HERRAMIENTAS = [
  { icono:'📁', nombre:'Documentos escaneados por escuela', kw:'documentos escaneados orden pedido contrato acta recepcion constancia retiro lista empaque tela foto papel escuela',
    ir: () => { if (typeof dashEs2026 === 'function' && dashEs2026()) contratosIr('documentos'); else _herrTab('documentos'); } },
  { icono:'📑', nombre:'Contratos: pedido, hojas escaneadas y tela por escuela', kw:'contrato contratos orden pedido escuelas piezas tela yardas pago cobro proveedor', solo2026:true,
    ir: () => { window._regHintVista = 'orden'; _herrTab('registro'); } },
  { icono:'📊', nombre:'Tallas por proveedor (Inicio)', kw:'tallas proveedor pedido empacadas empacado faltan america imis javier nelson', solo2026:true,
    ir: () => { _herrTab('inicio'); _herrLuego(() => { const el = document.getElementById('dash-tallas'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }); } },
  { icono:'📐', nombre:'Hoja de corte: bolsa delantera del pantalón', kw:'hoja corte bolsa delantera pantalon separacion abertura imprimir mined',
    ir: () => { _herrTab('corte'); _herrLuego(() => switchSubCorte('hojas')); } },
  { icono:'⚡', nombre:'Grilla del padrón (edición tipo Excel)', oculto2026:true, kw:'grilla excel editar tallas rapido masivo pegar columnas',
    ir: () => { if (typeof alumnosGlobalCache !== 'undefined') alumnosGlobalCache.vistaGrilla = true; _herrTab('registro'); } },
  { icono:'👤', nombre:'Alumnos / tallaje (Registro)', oculto2026:true, kw:'alumnos registro tallar tallas padron capturar lista',
    ir: () => _herrTab('registro') },
  { icono:'📏', nombre:'Tallas especiales (alumnos con medida propia)', kw:'tallas especiales medidas cintura cadera largo pecho nie alumnos csv',
    ir: () => { window._regHintVista = 'especiales'; _herrTab('registro'); } },
  { icono:'🏷', nombre:'Etiquetas de alumnos (PDF)', oculto2026:true, kw:'etiquetas imprimir pdf pegatinas',
    ir: () => _herrTab('registro') },
  { icono:'📥', nombre:'Importar alumnos (pegar lista)', oculto2026:true, kw:'importar pegar lista excel subir alumnos nuevos',
    ir: () => _herrTab('registro') },
  { icono:'📊', nombre:'Resumen por talla (demanda vs corte/prod/bodega)', oculto2026:true, kw:'resumen talla demanda faltantes criticas balance existencia',
    ir: () => { _herrTab('estadistica'); _herrLuego(() => switchSubEst('tallas')); } },
  { icono:'📋', nombre:'Reporte por escuela (tallaje + contrato + tela)', oculto2026:true, kw:'escuela contrato avance tela yardas yardaje devolver',
    ir: () => { _herrTab('estadistica'); _herrLuego(() => switchSubEst('escuela')); } },
  { icono:'🔮', nombre:'Pronóstico de tallas', oculto2026:true, kw:'pronostico distribucion historica proxima temporada proyeccion',
    ir: () => { _herrTab('estadistica'); _herrLuego(() => switchSubEst('pronostico')); } },
  { icono:'🧺', nombre:'Sesión de empaque', oculto2026:true, kw:'empacar empaque sesion piezas alumnos marcar bolsas entregar',
    ir: () => _herrTab('empaque') },
  { icono:'🏷', nombre:'Etiquetas de bolsa (imprimir y reponer)', kw:'etiquetas bolsa imprimir reponer brother sticker control codigo proveedor',
    ir: () => _herrTab('etiquetas') },
  { icono:'🔒', nombre:'Reservar tallas para una escuela', oculto2026:true, kw:'reservar reserva acaparar apartar bloquear stock tallas escuela',
    ir: () => { if (typeof emqAbrirReserva === 'function') emqAbrirReserva(); } },
  { icono:'📦', nombre:'Stock de bodega / entradas y salidas', kw:'bodega stock inventario entrada salida movimientos kardex',
    ir: () => _herrTab('bodega') },
  { icono:'📄', nombre:'Hoja de entrega para director (PDF)', oculto2026:true, kw:'hoja entrega director firma pdf recibido',
    ir: () => _herrConfig('Hoja de entrega') },
  { icono:'💰', nombre:'Costos de mano de obra', kw:'costos mano obra precios monto dinero',
    ir: () => _herrConfig('Costos') },
  { icono:'📜', nombre:'Histórico de temporadas', kw:'historico temporadas anteriores archivo años',
    ir: () => _herrConfig('Histórico') },
  { icono:'🗂', nombre:'Reportes administrativos / exportar', kw:'reportes exportar excel csv descargar datos',
    ir: () => _herrConfig('Reportes') },
  { icono:'🎓', nombre:'Catálogo de grados (nivel/ciclo)', kw:'grados nivel ciclo catalogo parvularia basica bachillerato',
    ir: () => { _herrTab('config'); _herrLuego(() => { if (typeof abrirCatalogoGrados === 'function') abrirCatalogoGrados(); }); } },
  { icono:'🏫', nombre:'Grupos de escuelas', kw:'grupos escuelas produccion lpt agrupar',
    ir: () => _herrConfig('Grupos de escuelas') },
  { icono:'👥', nombre:'Usuarios e invitaciones', kw:'usuarios invitar acceso operario admin permisos',
    ir: () => _herrConfig('Usuarios') },
  { icono:'🔄', nombre:'Buscar actualizaciones de la app', kw:'actualizar version nueva pwa update refrescar',
    ir: () => _herrConfig('App (PWA)') },
  { icono:'🧩', nombre:'Mostrar u ocultar Corte y Producción en el menú', kw:'modulos avanzados ocultar mostrar menu corte produccion activar',
    ir: () => _herrConfig('App (PWA)') },
  { icono:'🗄', nombre:'Temporadas anteriores (por alumno) y ayudas', kw:'2025 temporada anterior alumnos esconder mostrar demanda pronostico costos hoja entrega grados ayuda',
    ir: () => { _herrTab('config'); _herrLuego(() => switchSubConfig('mas')); } },
  { icono:'🕵️', nombre:'Auditoría de cambios', kw:'auditoria cambios quien hizo log historial modificaciones',
    ir: () => _herrTab('auditoria') },
  { icono:'✂️', nombre:'Corte: trazos, tendidos y bultos', kw:'corte trazo tendido bulto lienzos capas rollos',
    ir: () => _herrTab('corte') },
  { icono:'🏭', nombre:'Producción: bultos, plan, captura y operarias', kw:'produccion operarias captura operaciones destajo asignaciones',
    ir: () => _herrTab('produccion') },
];

function _herrTab(tab) {
  const btn = Array.from(document.querySelectorAll('.nav-tab'))
    .find(t => (t.getAttribute('onclick') || '').includes(`switchTab('${tab}'`));
  if (typeof switchTab === 'function') switchTab(tab, btn || null);
}
function _herrLuego(fn) { setTimeout(() => { try { fn(); } catch (_) {} }, 250); }

// Navega a Config y resalta la card cuyo título contiene el texto
function _herrConfig(titulo) {
  _herrTab('config');
  _herrLuego(() => {
    const el = Array.from(document.querySelectorAll('#view-config .card-title, #view-config summary'))
      .find(x => (x.textContent || '').includes(titulo));
    if (!el) return;
    // Config tiene sub-grupos (Reportes/Catálogos/Usuarios/Sistema):
    // activar el grupo donde vive la card antes de scrollear.
    const grupo = el.closest('[id^="cfg-sub-"]');
    if (grupo && typeof switchSubConfig === 'function') {
      switchSubConfig(grupo.id.replace('cfg-sub-', ''));
    }
    const card = el.closest('.card') || el.closest('details') || el;
    if (card.style && card.style.display === 'none') card.style.display = '';
    if (card.tagName === 'DETAILS') card.open = true;
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card.style.outline = '3px solid var(--azul)';
    setTimeout(() => { card.style.outline = ''; }, 2000);
  });
}

function buscarHerramientas(q) {
  const tokens = _buscNorm(q).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const es26 = typeof tiOcultar2026 === 'function' && tiOcultar2026();
  return HERRAMIENTAS.filter(h => {
    if (es26 ? h.oculto2026 : h.solo2026) return false;
    const txt = _buscNorm(h.nombre + ' ' + h.kw);
    return tokens.every(t => txt.includes(t));
  }).slice(0, 6);
}

async function buscadorOnInput(ev) {
  const inp = ev?.target || document.getElementById('buscador-input');
  if (!inp) return;
  const q = inp.value.trim();
  clearTimeout(buscadorCache.debounce);
  buscadorCache.turno++;   // lo que venga de una búsqueda anterior ya no se pinta
  if (q.length < 2) {
    const r = document.getElementById('buscador-results');
    if (r) r.style.display = 'none';
    return;
  }
  buscadorCache.debounce = setTimeout(() => buscadorRun(q), 200);
}

// Normaliza para buscar sin tildes (PEÑATE = penate)
function _buscNorm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

async function buscadorRun(q) {
  const turno = buscadorCache.turno;
  let sinDatos = false;   // no se pudo traer escuelas / alumnos (sin señal)
  // Temporada de trabajo: la elegida en Registro o, si no, la activa
  let tempId = null;
  try {
    tempId = typeof asegurarTemporadaRegistro === 'function' ? await asegurarTemporadaRegistro() : null;
  } catch (e) { console.warn('Buscador temporada:', e.message); }
  if (buscadorCache.temporadaId !== tempId) {
    buscadorCache.alumnos = null;
    buscadorCache.especiales = null;
    buscadorCache.temporadaId = tempId;
  }
  try {
    if (!buscadorCache.alumnos || !buscadorCache.escuelas) {
      // Reusar lo que ya tenga la app cargado si es de la misma temporada
      const ag = typeof alumnosGlobalCache !== 'undefined' ? alumnosGlobalCache : null;
      if (ag && ag.cargado && ag.temporadaId === tempId && ag.alumnos?.length > 0) {
        buscadorCache.alumnos = ag.alumnos.map(a => ({
          id: a.id, nombre: a.nombre, grado: a.grado, escuela_id: a.escuela_id,
        }));
        buscadorCache.escuelas = Object.values(ag.escuelas || {});
      } else {
        const [als, escs] = await Promise.all([
          tempId
            ? supaFetchAll('alumno', `?activo=eq.true&temporada_id=eq.${tempId}&select=id,nombre,grado,escuela_id`)
            : Promise.resolve([]),
          supaFetchAll('escuela', '?activa=eq.true&select=id,nombre,alias,codigo_cde&order=alias'),
        ]);
        buscadorCache.alumnos = als;
        buscadorCache.escuelas = escs;
      }
    }
  } catch(e) {
    // Sin datos no hay alumnos/escuelas, pero las herramientas (estáticas)
    // se pueden buscar igual — no abortar.
    console.warn('Buscador init:', e.message);
    sinDatos = true;
  }
  // Tallas especiales: si Registro ya las tiene de esta temporada, esas
  // (están al día con lo que se edita); si no, se piden una vez.
  // 2026: sin lista de alumnos; las tallas especiales sí se buscan (4-dic).
  const es26 = typeof tiOcultar2026 === 'function' && tiOcultar2026();
  let especiales = [];
  try {
    if (typeof regCant !== 'undefined' && regCant.cargado && regCant.temporadaId === tempId) {
      especiales = regCant.esp;
    } else if (tempId) {
      if (!buscadorCache.especiales) {
        buscadorCache.especiales = await supaFetchAll('talla_especial',
          `?temporada_id=eq.${tempId}&estado=neq.excluido&select=id,nombre,nie,grado,escuela_id,talla,estado&order=nombre`);
      }
      especiales = buscadorCache.especiales;
    }
  } catch (e) {
    console.warn('Buscador especiales:', e.message);
    sinDatos = true;
  }
  // Mientras se esperaba se escribió otra cosa (o se borró): esto ya es viejo.
  if (turno !== buscadorCache.turno) return;

  const nq = _buscNorm(q).trim();
  const escs = (buscadorCache.escuelas || [])
    .filter(e =>
      _buscNorm(e.nombre).includes(nq) ||
      _buscNorm(e.alias).includes(nq) ||
      _buscNorm(e.codigo_cde).includes(nq))
    .slice(0, 8);
  const escMap = {};
  for (const e of (buscadorCache.escuelas || [])) escMap[e.id] = e;
  const als = es26 ? [] : (buscadorCache.alumnos || [])
    .filter(a => _buscNorm(a.nombre).includes(nq))
    .slice(0, 20);
  const esps = (especiales || [])
    .filter(r => _buscNorm(r.nombre).includes(nq) || String(r.nie || '').includes(nq))
    .slice(0, 10);

  const herr = buscarHerramientas(q);

  const cont = document.getElementById('buscador-results');
  if (!cont) return;
  if (escs.length === 0 && als.length === 0 && esps.length === 0 && herr.length === 0) {
    cont.innerHTML = '<div style="padding:12px;color:#888;font-size:14px">' + (sinDatos
      ? 'No hay señal: no se pudo buscar. Intente de nuevo.'
      : 'Sin resultados para "' + _buscEsc(q) + '"') + '</div>';
    cont.style.display = 'block';
    return;
  }
  let html = '';
  if (herr.length > 0) {
    html += '<div class="search-section"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-mas"/></svg> Herramientas</div>';
    for (const h of herr) {
      const idx = HERRAMIENTAS.indexOf(h);
      html += `<div class="search-result" onclick="buscadorIrHerramienta(${idx})">
        ${h.icono} <strong>${_buscEsc(h.nombre)}</strong>
      </div>`;
    }
  }
  if (escs.length > 0) {
    html += '<div class="search-section">Escuelas</div>';
    for (const e of escs) {
      html += `<div class="search-result" onclick="buscadorIrEscuela('${e.id}')">
        🏫 <strong>${_buscEsc(e.alias || e.nombre || '')}</strong>
        <span style="color:#888;font-size:11px;margin-left:4px">CDE ${_buscEsc(e.codigo_cde || '?')}</span>
      </div>`;
    }
  }
  if (esps.length > 0) {
    html += '<div class="search-section"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-regla"/></svg> Tallas especiales (' + esps.length + ')</div>';
    for (const r of esps) {
      const e = escMap[r.escuela_id] || (typeof regCant !== 'undefined' && regCant.escuelas.get(r.escuela_id));
      const escLbl = e ? (e.alias || e.nombre || '') : '';
      const extra = [r.grado, escLbl, r.talla].filter(Boolean).map(_buscEsc).join(' · ');
      html += `<div class="search-result" onclick="buscadorIrEspecial('${r.id}')">
        📏 <strong>${_buscEsc(r.nombre || '')}</strong>
        <span style="color:#888;font-size:11px;margin-left:4px">${extra}</span>
      </div>`;
    }
  }
  if (als.length > 0) {
    html += '<div class="search-section">Alumnos (' + als.length + ')</div>';
    for (const a of als) {
      const e = escMap[a.escuela_id];
      const escLbl = e ? (e.alias || e.nombre || '') : '';
      html += `<div class="search-result" onclick="buscadorIrAlumno('${a.id}')">
        👤 <strong>${_buscEsc(a.nombre || '')}</strong>
        <span style="color:#888;font-size:11px;margin-left:4px">${_buscEsc(a.grado || '')} · ${_buscEsc(escLbl)}</span>
      </div>`;
    }
  }
  if (sinDatos) html += '<div style="padding:8px 12px;color:#a15c00;font-size:13px">No hay señal: puede faltar algo en la lista.</div>';
  cont.innerHTML = html;
  cont.style.display = 'block';
}

function buscadorIrHerramienta(idx) {
  const h = HERRAMIENTAS[idx];
  buscadorCerrar();
  if (h) { try { h.ir(); } catch (e) { console.warn('[buscador] herramienta:', e); } }
}

function buscadorIrEscuela(escId) {
  if (typeof alumnosGlobalCache !== 'undefined') {
    alumnosGlobalCache.filtroEscuelas = [escId];
    alumnosGlobalCache.busqueda = '';
    alumnosGlobalCache.filtroEstado = '';
  }
  // Temporada por pedido (2026): Registro abre la ficha de la escuela
  window._regHintEscuela = escId;
  _herrTab('registro');
  setTimeout(() => {
    if (typeof registroEnModoPedido === 'function' && registroEnModoPedido()) return;
    if (typeof alumnosGlobalCache !== 'undefined' && alumnosGlobalCache.cargado
        && typeof renderAlumnosGlobal === 'function') renderAlumnosGlobal();
    else if (typeof initAlumnosGlobal === 'function') initAlumnosGlobal();
  }, 50);
  buscadorCerrar();
}

// Alumno de talla especial: Registro abre su escuela con la fila desplegada
function buscadorIrEspecial(id) {
  window._regHintEspecial = id;
  buscadorCerrar();
  _herrTab('registro');
}

function buscadorIrAlumno(id) {
  if (typeof switchTab === 'function') switchTab('registro');
  setTimeout(() => {
    if (typeof editarAlumnoRapido === 'function') editarAlumnoRapido(id);
  }, 200);
  buscadorCerrar();
}

function buscadorCerrar() {
  const inp = document.getElementById('buscador-input');
  const cont = document.getElementById('buscador-results');
  if (inp) inp.value = '';
  if (cont) cont.style.display = 'none';
}

function _buscEsc(s) {
  return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Cerrar al click fuera del wrap
document.addEventListener('click', (ev) => {
  const wrap = document.getElementById('buscador-wrap');
  if (!wrap) return;
  if (!wrap.contains(ev.target)) {
    const r = document.getElementById('buscador-results');
    if (r) r.style.display = 'none';
  }
});

// Escape cierra los resultados sin borrar input
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    const r = document.getElementById('buscador-results');
    if (r && r.style.display !== 'none') r.style.display = 'none';
  }
});
