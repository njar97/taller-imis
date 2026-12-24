// ══════════════════════════════════════════════════════════════════════
// ── Rollos de bodega (tela_rollo) ─────────────────────────────────────
// Al tender se elige el rollo de una lista: las yardas se llenan solas y,
// al guardar, al rollo se le deja lo que sobró (0 = agotado, ya no sale).
const TD_TOPE_TELAS = 320;          // máximo de telas por tendido
let tdEditando = false;             // true mientras se edita un tendido ya guardado
// Deja el asistente en «tendido nuevo»: si alguien abrió «Editar» y salió sin
// guardar, el botón seguía apuntando al registro viejo y el siguiente tendido
// lo pisaba.
function tdSalirDeEdicion() {
  tdEditando = false;
  const btn = document.getElementById('btn-guardar-tendido');
  if (btn) { btn.textContent = 'Guardar tendido (invierte numeración)'; btn.disabled = false; btn.onclick = () => guardarTendido(); }
  const sel = document.getElementById('td-trazo-select');
  if (sel) sel.disabled = false;
}
let tdRollosBodega = [];            // rollos con yardas disponibles
let tdRollosFallo = false;          // true = la lista de rollos no cargó (sin señal): guardar así NO descuenta bodega
let tdGuardadoOk = false;           // true = lo que hay en pantalla ya se guardó
function tdEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function tdNombreRollo(r) {
  const quien = r.persona === 'Javier' ? 'JAV' : (r.persona || '');
  return [quien, r._escuela || '', r.numero_rollo || ''].filter(Boolean).join(' ');
}
async function tdCargarRollosBodega() {
  try {
    const [rollos, escuelas] = await Promise.all([
      supaFetchAll('tela_rollo', '?estado=eq.en_bodega&yardas_disponibles=gt.0' +
        '&select=id,persona,escuela_id,numero_rollo,color,yardas,yardas_disponibles&order=color,persona,numero_rollo'),
      supaFetchAll('escuela', '?select=id,alias,nombre'),
    ]);
    const esc = new Map((escuelas || []).map(e => [e.id, e.alias || e.nombre || '']));
    tdRollosBodega = (rollos || []).map(r => ({ ...r, _escuela: esc.get(r.escuela_id) || '' }));
    tdRollosFallo = false;
  } catch (e) {
    tdRollosBodega = [];
    tdRollosFallo = true;
    console.warn('[tendido] no se pudieron cargar los rollos de bodega:', e && e.message || e);
  }
}
// Rollos que sirven para el trazo elegido (por color de tela).
function tdRollosDelTrazo() {
  const cols = ((trazoSeleccionado && trazoSeleccionado.trazo.colores_tela) || []).map(c => String(c).toUpperCase());
  return cols.length ? tdRollosBodega.filter(r => cols.includes(String(r.color || '').toUpperCase())) : tdRollosBodega;
}
// Yardas que gasta una tela (lienzo) del trazo elegido.
function tdYardasPorTela() {
  const cm = trazoSeleccionado ? Number(trazoSeleccionado.trazo.largo_cm) || 0 : 0;
  return cm > 0 ? cm / 91.44 : 0;
}
// El rollo se busca SOLO por su cantidad de tela: se escriben las yardas y
// salen los rollos de bodega con esa medida (del color del trazo). Si hay uno
// solo, queda elegido; si hay varios, se toca cuál. Si no hay ninguno, se
// anota igual como rollo que no está en la lista.
function tdBuscarRollo(rolloId) {
  const card = document.getElementById('trollo-' + rolloId);
  if (!card) return;
  const caja = card.querySelector('[data-tmatches]');
  // Rollo que ya estaba guardado en el tendido (al editar): ya se descontó, no se vuelve a buscar en bodega.
  if (card.dataset.rolloIdRemoto) { if (caja) caja.innerHTML = ''; return; }
  const yd = parseFloat(card.querySelector('[data-tfield="yardas_rollo"]').value);
  const usados = new Set([...document.querySelectorAll('.rollo-card')]
    .filter(c => c !== card).map(c => c.dataset.telaId).filter(Boolean));
  const iguales = !(yd > 0) ? [] : tdRollosDelTrazo()
    .filter(r => !usados.has(r.id) && Math.abs(Number(r.yardas_disponibles) - yd) < 0.01);
  let elegido = iguales.find(r => r.id === card.dataset.telaId) || null;
  if (!elegido && iguales.length === 1) elegido = iguales[0];
  if (elegido) { card.dataset.telaId = elegido.id; card.dataset.telaColor = String(elegido.color || '').toUpperCase(); }
  else {
    delete card.dataset.telaId;
    // Rollo que no está en la lista: vale el color que se le eligió a mano.
    if (!iguales.length && card.dataset.colorManual) card.dataset.telaColor = card.dataset.colorManual; else delete card.dataset.telaColor;
  }
  if (!caja) return;
  const bonito = c => { c = String(c || ''); return c.charAt(0).toUpperCase() + c.slice(1).toLowerCase(); };
  if (!(yd > 0)) { caja.innerHTML = ''; return; }
  if (!iguales.length) {
    // Trazo de dos colores (falda azul + beige): hay que saber el color del
    // rollo para que sus bultos salgan con la prenda correcta.
    const cols = tdColoresTrazo();
    caja.innerHTML = '<span class="td-rollo-nota">No está en la lista: se anota como rollo nuevo.</span>'
      + (cols.length > 1 ? `<span class="td-rollo-nota">¿De qué color es?</span>` + cols.map(c =>
          `<button type="button" class="td-rollo-chip${card.dataset.colorManual === c ? ' on' : ''}" onclick="tdColorRollo(${rolloId},'${c}')">${card.dataset.colorManual === c ? '✓ ' : ''}${tdEsc(bonito(c))}</button>`).join('') : '');
    return;
  }
  caja.innerHTML = (iguales.length > 1 && !elegido ? `<span class="td-rollo-nota">Hay ${iguales.length} de ${yd} yd. Toque cuál:</span>` : '')
    + iguales.slice(0, 8).map(r => `<button type="button" class="td-rollo-chip${elegido && elegido.id === r.id ? ' on' : ''}" onclick="tdElegirRollo(${rolloId},'${r.id}')">${elegido && elegido.id === r.id ? '✓ ' : ''}${tdEsc(bonito(r.color))} · ${tdEsc(tdNombreRollo(r))}</button>`).join('');
}
function tdColoresTrazo() {
  return ((trazoSeleccionado && trazoSeleccionado.trazo.colores_tela) || []).map(c => String(c).toUpperCase());
}
function tdColorRollo(rolloId, color) {
  const card = document.getElementById('trollo-' + rolloId);
  if (!card) return;
  card.dataset.colorManual = color;
  tdRefrescarListas();
  recalcTotalesTendido();
}
function tdElegirRollo(rolloId, telaId) {
  const card = document.getElementById('trollo-' + rolloId);
  if (!card) return;
  card.dataset.telaId = telaId;
  tdRefrescarListas();
  recalcTotalesTendido();
}
function tdRefrescarListas() {
  document.querySelectorAll('.rollo-card').forEach(c => tdBuscarRollo(c.id.replace('trollo-', '')));
}
function onYardasRollo(rolloId) {
  tdRefrescarListas();
  tdTelasAuto(rolloId);
  onCapasChange(rolloId);
}
// El tendido se va llenando solo con lo del plan: al poner las yardas, las
// telas son las que da el rollo (sin pasarse de lo que falta del plan; en
// número par si el trazo lleva tallas en par). Si la persona escribe las
// telas a mano, se respeta lo que escribió.
function tdTelasAuto(rolloId) {
  const card = document.getElementById('trollo-' + rolloId);
  if (!card) return;
  const telas = card.querySelector('[data-tfield="lienzos_salidos"]');
  if (telas.dataset.manual === '1') return;
  const yd = parseFloat(card.querySelector('[data-tfield="yardas_rollo"]').value) || 0;
  const porTela = tdYardasPorTela();
  if (!(yd > 0 && porTela > 0)) { telas.value = ''; return; }
  let n = Math.floor(yd / porTela);
  const plan = trazoSeleccionado ? Number(trazoSeleccionado.trazo.capas) || 0 : 0;
  if (plan > 0) {
    let otras = 0;
    document.querySelectorAll('.rollo-card').forEach(c => {
      if (c !== card) otras += parseInt(c.querySelector('[data-tfield="lienzos_salidos"]').value) || 0;
    });
    n = Math.min(n, Math.max(0, plan - otras));
  }
  if (trazoSeleccionado && trazoSeleccionado.tallas.some(t => t.tipo === 'par')) n -= n % 2;
  telas.value = n > 0 ? n : '';
}
// Cuando el último rollo ya tiene yardas y telas y todavía falta para el
// plan, aparece solo el renglón del rollo que sigue.
function tdAutoAgregar() {
  if (tdEditando) return;             // al editar un tendido no se agregan renglones solos
  const cards = [...document.querySelectorAll('.rollo-card')];
  const ult = cards[cards.length - 1];
  if (!ult) return;
  const val = f => parseFloat(ult.querySelector(`[data-tfield="${f}"]`).value) || 0;
  if (!(val('yardas_rollo') > 0 && val('lienzos_salidos') > 0)) return;
  let van = 0;
  cards.forEach(c => { van += parseInt(c.querySelector('[data-tfield="lienzos_salidos"]').value) || 0; });
  const plan = trazoSeleccionado ? Number(trazoSeleccionado.trazo.capas) || 0 : 0;
  if (plan > 0 && van < plan && van < TD_TOPE_TELAS) agregarRolloTendido();
}
// Sobrante = yardas del rollo − telas × largo del trazo (de media en media
// yarda, hacia abajo). Si la persona lo escribe a mano, se respeta.
function tdSobranteAuto(rolloId) {
  const card = document.getElementById('trollo-' + rolloId);
  if (!card) return;
  const get = f => card.querySelector(`[data-tfield="${f}"]`);
  const yd = parseFloat(get('yardas_rollo').value) || 0;
  const capas = parseInt(get('lienzos_salidos').value) || 0;
  const porTela = tdYardasPorTela();
  const pista = card.querySelector('[data-tpista]');
  if (pista) pista.textContent = (yd > 0 && porTela > 0) ? `Da para ${Math.floor(yd / porTela)} telas` : '';
  const sob = get('yardas_sobrantes');
  if (sob.dataset.manual === '1' || !(yd > 0 && porTela > 0 && capas > 0)) return;
  sob.value = Math.max(0, Math.floor((yd - capas * porTela) * 2) / 2);
}
function tdPintarContador() {
  const el = document.getElementById('td-contador');
  if (!el) return;
  const plan = trazoSeleccionado ? Number(trazoSeleccionado.trazo.capas) || 0 : 0;
  let van = 0; const porColor = new Map();
  document.querySelectorAll('.rollo-card').forEach(c => {
    const n = parseInt(c.querySelector('[data-tfield="lienzos_salidos"]').value) || 0;
    van += n;
    const col = c.dataset.telaColor || '';
    if (n && col) porColor.set(col, (porColor.get(col) || 0) + n);
  });
  const meta = plan || TD_TOPE_TELAS;
  const pct = Math.min(100, meta ? 100 * van / meta : 0);
  const pasaTope = van > TD_TOPE_TELAS, llego = plan > 0 && van >= plan;
  const color = pasaTope ? '#C0392B' : (llego ? '#2E9E5B' : 'var(--azul)');
  const colores = [...porColor].map(([c, n]) => `${tdEsc(c.charAt(0) + c.slice(1).toLowerCase())} ${n}`).join(' · ');
  let aviso = '';
  if (pasaTope) aviso = `⚠ Pasa el tope de ${TD_TOPE_TELAS} telas`;
  else if (plan && van > plan) aviso = `Van ${van - plan} de más`;
  else if (llego) aviso = '✓ Completo';
  else if (plan) aviso = `Faltan ${plan - van}`;
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
      <span style="font-size:20px;font-weight:700;color:${color}">${van}${plan ? ` de ${plan}` : ''} telas</span>
      <span style="font-size:13px;font-weight:700;color:${color}">${aviso}</span>
    </div>
    <div style="height:10px;border-radius:5px;background:#D9DEE5;overflow:hidden;margin:6px 0 4px"><div style="height:100%;width:${pct.toFixed(1)}%;background:${color}"></div></div>
    ${colores ? `<div style="font-size:12px;color:#555">${colores}</div>` : ''}`;
}

// ¿Hay un tendido a medio escribir en pantalla?
function tdHayEscrito() {
  if (!trazoSeleccionado) return false;
  return [...document.querySelectorAll('#td-rollos-container .rollo-card')].some(c =>
    ['yardas_rollo', 'lienzos_salidos'].some(f => ((c.querySelector(`[data-tfield="${f}"]`) || {}).value || '') !== ''));
}

// Quitar un rollo. Si ya estaba guardado (al editar un tendido) se quita de
// verdad y sus yardas vuelven a bodega; antes solo desaparecía de la pantalla.
async function tdQuitarRollo(id) {
  const card = document.getElementById('trollo-' + id);
  if (!card) return;
  const remoto = card.dataset.rolloIdRemoto;
  if (remoto) {
    try {
      const sal = await supaFetch('tendido_rollo_salida', 'GET', null, `?tendido_rollo_id=eq.${remoto}&select=id&limit=1`);
      if (sal && sal.length) {
        alert('Este rollo ya tiene bultos anotados: no se puede quitar.\n\nSi algo está mal, corrija sus números aquí mismo.');
        return;
      }
      if (!await confirmar(`¿Quitar el rollo #${card.dataset.numeroOriginal || ''} de este tendido?\n\nSi salió de la lista de bodega, sus yardas vuelven a bodega.`)) return;
      const [r] = await supaFetch('tendido_rollo', 'GET', null, `?id=eq.${remoto}&select=id,tela_rollo_id,yardas_rollo,yardas_sobrantes`);
      await supaFetch('tendido_rollo', 'DELETE', null, `?id=eq.${remoto}`);
      // Quitar rollos guardados es solo del administrador: si la base no lo dejó, no se toca bodega.
      const sigue = await supaFetch('tendido_rollo', 'GET', null, `?id=eq.${remoto}&select=id`);
      if (sigue && sigue.length) { alert('Solo el administrador puede quitar un rollo que ya estaba guardado.'); return; }
      const usadas = r ? (Number(r.yardas_rollo) || 0) - (Number(r.yardas_sobrantes) || 0) : 0;
      if (r && r.tela_rollo_id && usadas > 0) {
        const [t] = await supaFetch('tela_rollo', 'GET', null, `?id=eq.${r.tela_rollo_id}&select=id,yardas,yardas_disponibles`);
        if (t) {
          const disp = (Number(t.yardas_disponibles) || 0) + usadas;
          await supaUpdate('tela_rollo', t.id, { yardas_disponibles: t.yardas != null ? Math.min(Number(t.yardas), disp) : disp, estado: 'en_bodega' });
        }
      }
    } catch (e) {
      mostrarAlerta('tendido', 'error', 'No se pudo quitar el rollo: ' + e.message);
      return;
    }
  }
  card.remove();
  tdRefrescarListas();
  recalcTotalesTendido();
}

async function initTendido() {
  // Volver a Tendido con algo a medio escribir ya no lo borra sin preguntar.
  if (!tdEditando && !tdGuardadoOk && tdHayEscrito()) {
    const borrar = await dialogoApp({ tipo: 'confirmar',
      mensaje: `Hay un tendido a medio escribir (${trazoSeleccionado.trazo.codigo_corte || 'sin guardar'}).\n\n¿Borrar lo escrito y empezar de cero?`,
      si: 'Sí, borrar', no: 'Seguir con ese' });
    if (!borrar) {
      window._tdPreseleccion = null;
      if (tdRollosFallo) tdCargarRollosBodega().then(() => tdRefrescarListas());
      return;
    }
  }
  tdGuardadoOk = false;
  tdSalirDeEdicion();
  tdCargarRollosBodega().then(() => tdRefrescarListas());
  document.getElementById('td-fecha').value = hoyLocal();
  ['td-equipo','td-observaciones'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('td-rollos-container').innerHTML = '';
  document.getElementById('td-paso-2').style.display = 'none';
  document.getElementById('td-warnings').innerHTML = '';
  trazoSeleccionado = null;
  rollosCountTd = 0;
  document.getElementById('td-letra').value = '';
  tdLetrasUsadas = [];
  const preId = window._tdPreseleccion || null;
  window._tdPreseleccion = null;

  // Letras ya usadas (para sugerir la que sigue y avisar si se repite)
  supaFetch('tendido','GET',null,'?select=letra_corte,codigo_corte,fecha&letra_corte=not.is.null&order=fecha.desc&limit=40')
    .then(r => { tdLetrasUsadas = r || []; sugerirLetraTendido(); })
    .catch(() => {});

  // Cargar trazos sin tendido
  const sel = document.getElementById('td-trazo-select');
  sel.innerHTML = '<option value="">— Cargando... —</option>';
  try {
    const trazos = await supaFetch('vw_trazos_sin_tendido','GET',null,'?limit=50');
    if (!trazos.length) {
      sel.innerHTML = '<option value="">— No hay trazos pendientes —</option>';
      document.getElementById('td-trazo-info').innerHTML = '<div class="alert alert-warn">No hay trazos pendientes de tender. Registre un trazo primero.</div>';
      return;
    }
    trazos.sort(ordenPlanes);
    sel.innerHTML = '<option value="">— Elegir un trazo —</option>' + 
      trazos.map(t => `<option value="${t.id}">${t.codigo_corte} · ${t.fecha} · ${t.n_tallas_marcadas} talla(s)</option>`).join('');
    if (preId && trazos.some(t => t.id === preId)) {
      sel.value = preId;
      await onElegirTrazo();
    }
  } catch(e) {
    sel.innerHTML = '<option value="">— Error —</option>';
    mostrarAlerta('tendido','error','Error cargando trazos: ' + e.message);
  }
}

async function onElegirTrazo() {
  const id = document.getElementById('td-trazo-select').value;
  if (!id) {
    document.getElementById('td-trazo-info').innerHTML = '';
    document.getElementById('td-paso-2').style.display = 'none';
    trazoSeleccionado = null;
    return;
  }
  try {
    const [trazo] = await supaFetch('trazo','GET',null,`?id=eq.${id}`);
    const tallas = await supaFetch('trazo_talla_marcada','GET',null,`?trazo_id=eq.${id}&order=orden`);
    trazoSeleccionado = { trazo, tallas };

    const info = `
      <div class="trazo-card">
        <div class="trazo-code">${trazo.codigo_corte} · Corte <span id="td-trazo-letra">${trazo.letra_corte || '?'}</span></div>
        <div class="trazo-meta">Trazado el ${trazo.fecha} · ${tallas.length} talla(s) marcada(s) · ${trazo.capas || '?'} capas planeadas</div>
        <div class="tallas-inline">
          ${tallas.map(t => `<span class="talla-pill ${t.tipo==='par'?'par':''}">${t.letra_local}: ${tallasTendidoBonito(t.talla_key_original)}${t.talla_key_complemento?' ↔ '+tallasTendidoBonito(t.talla_key_complemento):''}${t.tipo==='par'?' (par)':''}</span>`).join('')}
        </div>
      </div>
    `;
    document.getElementById('td-trazo-info').innerHTML = info;
    document.getElementById('td-paso-2').style.display = 'block';
    document.getElementById('td-letra').value = trazo.letra_corte || '';
    sugerirLetraTendido();

    // Agregar primer rollo si no hay ninguno
    if (document.querySelectorAll('.rollo-card').length === 0) {
      agregarRolloTendido();
    }
    tdRefrescarListas();   // la lista depende del color de tela del trazo
    recalcTotalesTendido();
  } catch(e) {
    mostrarAlerta('tendido','error','Error: ' + e.message);
  }
}

// ── Letra del corte: se pone al tender ────────────────────────────────
let tdLetrasUsadas = [];

// Si el trazo no trae letra, propone la que sigue a la del último corte.
function sugerirLetraTendido() {
  const inp = document.getElementById('td-letra');
  if (!inp || !trazoSeleccionado) return;
  if (!inp.value && !trazoSeleccionado.trazo.letra_corte && tdLetrasUsadas.length) {
    const ult = String(tdLetrasUsadas[0].letra_corte || '').toUpperCase();
    if (/^[A-Y]$/.test(ult)) inp.value = String.fromCharCode(ult.charCodeAt(0) + 1);
  }
  revisarLetraTendido();
}

function revisarLetraTendido() {
  const inp = document.getElementById('td-letra');
  const ay = document.getElementById('td-letra-ayuda');
  if (!inp || !ay) return;
  const letra = inp.value.trim().toUpperCase();
  const ult = tdLetrasUsadas[0];
  const base = 'Va en el código de cada bulto.' + (ult ? ` El último corte fue el ${ult.letra_corte} (${ult.fecha}).` : '');
  const rep = letra && tdLetrasUsadas.find(t => String(t.letra_corte).toUpperCase() === letra);
  if (rep) {
    ay.innerHTML = `⚠️ La letra <b>${letra}</b> ya se usó en «${rep.codigo_corte}» (${rep.fecha}). Mejor otra, para que los bultos no se confundan.`;
    ay.style.color = '#b45309';
  } else {
    ay.textContent = base;
    ay.style.color = '';
  }
  const cab = document.getElementById('td-trazo-letra');
  if (cab) cab.textContent = letra || '?';
}

function agregarRolloTendido() {
  rollosCountTd++;
  const id = rollosCountTd;
  const div = document.createElement('div');
  div.className = 'rollo-card';
  div.id = `trollo-${id}`;
  div.innerHTML = `
    <div class="rollo-header">
      <div>
        <div class="rollo-num">Rollo #${id} <span class="text-muted" style="font-weight:400">(orden de tendido)</span></div>
        <div class="equivalencia-pares" id="pares-${id}">0 pares</div>
      </div>
      ${id>1?`<button class="btn btn-danger" onclick="tdQuitarRollo(${id})">✕</button>`:''}
    </div>
    <div class="row3">
      <div class="field"><label>Yardas del rollo</label><input type="number" step="0.5" inputmode="decimal" data-trollo="${id}" data-tfield="yardas_rollo" oninput="onYardasRollo(${id})"></div>
      <div class="field"><label>Telas tendidas</label><input type="number" min="0" inputmode="numeric" data-trollo="${id}" data-tfield="lienzos_salidos" oninput="this.dataset.manual=this.value===''?'':'1';onCapasChange(${id})"></div>
      <div class="field"><label>Yardas sobrantes</label><input type="number" step="0.5" data-trollo="${id}" data-tfield="yardas_sobrantes" oninput="this.dataset.manual=this.value===''?'':'1';recalcTotalesTendido()"></div>
    </div>
    <div data-tmatches class="td-rollo-caja"></div>
    <div class="text-muted" data-tpista style="font-size:12px;margin:2px 0 6px"></div>
    <div class="field"><label>Observaciones del rollo</label><textarea data-trollo="${id}" data-tfield="observacion_tono" placeholder="Tono, detalles, código físico si lo hay..."></textarea></div>
  `;
  document.getElementById('td-rollos-container').appendChild(div);
  recalcTotalesTendido();
}

function onCapasChange(rolloId) {
  const capas = parseInt(document.querySelector(`[data-trollo="${rolloId}"][data-tfield="lienzos_salidos"]`).value) || 0;
  const pares = Math.floor(capas / 2);
  const sobra = capas % 2;
  const paresText = `${pares} pares${sobra? ' + 1 lienzo sobrante':''}`;
  document.getElementById(`pares-${rolloId}`).textContent = paresText;
  tdSobranteAuto(rolloId);
  recalcTotalesTendido();
  revisarWarnings();
  tdAutoAgregar();
}

function recalcTotalesTendido() {
  let capas=0, pares=0;
  const seen = new Set();
  document.querySelectorAll('[data-trollo]').forEach(el => {
    seen.add(el.dataset.trollo);
    if (el.dataset.tfield === 'lienzos_salidos') {
      const v = parseInt(el.value) || 0;
      capas += v;
      pares += Math.floor(v / 2);
    }
  });
  document.getElementById('td-total-capas').textContent = capas;
  document.getElementById('td-total-pares').textContent = pares;
  document.getElementById('td-total-rollos').textContent = seen.size;
  tdPintarContador();
}

function revisarWarnings() {
  const cont = document.getElementById('td-warnings');
  cont.innerHTML = '';
  if (!trazoSeleccionado) return;
  const tieneParTallas = trazoSeleccionado.tallas.some(t => t.tipo === 'par');
  if (!tieneParTallas) return;
  const rollosImpares = [];
  document.querySelectorAll('[data-tfield="lienzos_salidos"]').forEach(el => {
    const capas = parseInt(el.value) || 0;
    if (capas > 0 && capas % 2 !== 0) rollosImpares.push(el.dataset.trollo);
  });
  if (rollosImpares.length) {
    cont.innerHTML = `<div class="alert alert-warn"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-alerta"/></svg> Hay rollo(s) con capas impares (#${rollosImpares.join(', #')}) y el trazo tiene tallas en par. Se perdería 1 lienzo por rollo como desperdicio.</div>`;
  }
}

async function guardarTendido() {
  if (!trazoSeleccionado) { mostrarAlerta('tendido','error','Elija un trazo primero.'); return; }
  const fecha = document.getElementById('td-fecha').value;
  if (!fecha) { mostrarAlerta('tendido','error','Fecha es obligatoria.'); return; }
  const letra = document.getElementById('td-letra').value.trim().toUpperCase();
  if (!/^[A-Z]$/.test(letra)) {
    mostrarAlerta('tendido','error','Falta la letra del corte (una sola letra). Va en el código de cada bulto.');
    document.getElementById('td-letra').focus();
    return;
  }
  // Solo los rollos con algo escrito (el renglón vacío del final no cuenta)
  const rollos = [...document.querySelectorAll('.rollo-card')].filter(c =>
    ['yardas_rollo','lienzos_salidos'].some(f => (c.querySelector(`[data-tfield="${f}"]`).value || '') !== ''));
  if (!rollos.length) { mostrarAlerta('tendido','error','Agregue al menos 1 rollo.'); return; }
  // Tope de telas: no se pasa sin decirlo a propósito.
  const totalTelas = rollos.reduce((s, c) => s + (parseInt(c.querySelector('[data-tfield="lienzos_salidos"]').value) || 0), 0);
  if (totalTelas > TD_TOPE_TELAS) {
    if (!await confirmar(`Este tendido lleva ${totalTelas} telas y el tope es ${TD_TOPE_TELAS}.\n\n¿Guardarlo así de todos modos?`)) return;
  }

  // Trazo de dos colores: cada rollo tiene que decir su color.
  if (tdColoresTrazo().length > 1) {
    const sinColor = rollos.find(c => !c.dataset.telaId && !c.dataset.telaColor);
    if (sinColor) {
      mostrarAlerta('tendido','error','Este trazo lleva dos colores de tela. En el rollo de ' + (sinColor.querySelector('[data-tfield="yardas_rollo"]').value || '?') + ' yardas toque cuál rollo es, o de qué color es.');
      sinColor.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
  }

  // La lista de rollos de bodega no cargó: guardar así no descontaría la tela.
  if (tdRollosFallo) {
    await tdCargarRollosBodega();
    tdRefrescarListas();
    recalcTotalesTendido();
    if (!tdRollosFallo) {
      mostrarAlerta('tendido','warn','Ya cargó la lista de rollos de bodega. Revise que cada rollo quedó elegido y guarde de nuevo.');
      return;
    }
    if (!await dialogoApp({ tipo: 'confirmar', foco: 'no',
      mensaje: 'No se pudo cargar la lista de rollos de bodega (mala señal).\n\nSi guarda así, la tela NO se descuenta de bodega.\n\n¿Guardar de todos modos?',
      si: 'Guardar sin descontar', no: 'Esperar' })) return;
  }

  const btn = document.getElementById('btn-guardar-tendido');
  btn.textContent = '⏳ Guardando...';
  btn.disabled = true;

  try {
    const completo = document.getElementById('td-completo').value === 'true';
    // Todo o nada: el tendido, sus tallas, sus rollos y el descuento de
    // bodega se guardan en UN solo paso en la base (función guardar_tendido).
    // Si algo falla no queda nada a medias y se puede volver a intentar.
    // Numeración invertida: el último rollo capturado es el #1.
    const rolloElems = Array.from(rollos);
    const n = rolloElems.length;
    const rollosDatos = rolloElems.map((el, i) => {
      const campos = { numero_rollo: n - i };   // i=0 (primer capturado) → rollo #N; el último → #1
      el.querySelectorAll('[data-trollo]').forEach(inp => {
        const f = inp.dataset.tfield;
        const v = inp.value;
        campos[f] = ['yardas_rollo','lienzos_salidos','yardas_sobrantes'].includes(f) ? (v ? parseFloat(v) : null) : (v || null);
      });
      const tela = el.dataset.telaId ? tdRollosBodega.find(r => r.id === el.dataset.telaId) : null;
      if (tela) { campos.tela_rollo_id = tela.id; campos.codigo_rollo = tdNombreRollo(tela); }
      else if (el.dataset.telaColor) campos.color = el.dataset.telaColor;
      return campos;
    });
    await supaFetch('rpc/guardar_tendido','POST',{ p: {
      fecha,
      letra,
      trazo_id: trazoSeleccionado.trazo.id,
      equipo: document.getElementById('td-equipo').value || null,
      completo,
      fecha_continuacion: (!completo && document.getElementById('td-continuacion').value) ? document.getElementById('td-continuacion').value : null,
      observaciones: document.getElementById('td-observaciones').value || null,
      rollos: rollosDatos,
    } });
    trazoSeleccionado.trazo.letra_corte = letra;
    tdGuardadoOk = true;

    mostrarAlerta('tendido','success',`Tendido guardado. ${n} rollo(s) renumerados (último tendido = bulto #1).`);
    setTimeout(() => { btn.textContent='Guardar tendido (invierte numeración)'; btn.disabled=false; volverNuevo(); }, 2200);
  } catch(e) {
    mostrarAlerta('tendido','error','Error: ' + e.message);
    btn.textContent = 'Guardar tendido (invierte numeración)';
    btn.disabled = false;
  }
}

// ══════════════════════════════════════════════════════════════════════
// BULTO (asistente)
