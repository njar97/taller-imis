// ══════════════════════════════════════════════════════════════════════
// ETIQUETAS DE TALLAS ESPECIALES (v3.71) — Brother TD-4210D, rollo GRANDE
// de 102 × 50 mm. Una etiqueta por alumno: en la bolsa van sus DOS uniformes
// completos (Javier, 4-dic-2026). Lleva los datos del formato del MINED
// (nombre, NIE, grado, código y nombre del centro, talla y cantidad de cada
// prenda, código de proveedor) pero acomodados para leerse de lejos: el
// formato era solo un ejemplo (Javier: «no es necesario calcarla»).
// El dibujo mide 788 × 351 puntos (203 dpi): el área que imprime ese rollo.
// El ayudante (v9) elige el papel por el tamaño de la imagen.
// ══════════════════════════════════════════════════════════════════════

const ESPQ_W = 788, ESPQ_H = 351;
const ESPQ_CANT = 2;            // dos uniformes completos por alumno
const ESPQ_AYUDANTE_MIN = 9;    // versión del ayudante que ya sabe el rollo grande

// «C16 / P a medida» → [{ prenda: 'CAMISAS', talla: '16' }, { prenda: 'PANTALONES', talla: 'A MEDIDA' }]
// En 2026 la blusa se entrega como camisa.
const ESPQ_PRENDA = { C: 'CAMISAS', B: 'CAMISAS', F: 'FALDAS', P: 'PANTALONES', SHORT: 'SHORTS' };
function espqTallas(txt) {
  const r = [];
  for (const parte of String(txt || '').split('/')) {
    const m = /^\s*(short|[CBPF])\s*(.*?)\s*$/i.exec(parte);
    if (m && m[2]) r.push({ prenda: ESPQ_PRENDA[m[1].toUpperCase()], talla: m[2].toUpperCase() });
  }
  return r;
}

// Parte un texto en renglones que quepan en el ancho; achica la letra hasta
// que entren en maxLineas. Devuelve { tam, lineas }.
function espqRenglones(ctx, txt, tam, ancho, maxLineas, minimo = 13) {
  const palabras = String(txt || '').trim().split(/\s+/).filter(Boolean);
  for (;; tam--) {
    ctx.font = etqFuente(tam, true);
    const lineas = []; let actual = '';
    for (const w of palabras) {
      const prueba = actual ? actual + ' ' + w : w;
      if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba;
      else { lineas.push(actual); actual = w; }
    }
    if (actual) lineas.push(actual);
    const cabe = lineas.length <= maxLineas && lineas.every(l => ctx.measureText(l).width <= ancho);
    if (cabe || tam <= minimo) return { tam, lineas: lineas.slice(0, maxLineas) };
  }
}

// d = { nombre, nie, grado, codigoCe, centro, prendas: [{ prenda, talla }], codigo }
// De arriba abajo: franja «TALLA ESPECIAL» + proveedor · el NOMBRE en grande ·
// NIE y grado · centro escolar · un cuadro por prenda (cantidad, prenda, talla).
function espqDibujar(d) {
  const cv = document.createElement('canvas');
  cv.width = ESPQ_W; cv.height = ESPQ_H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, ESPQ_W, ESPQ_H);
  g.fillStyle = '#000'; g.strokeStyle = '#000';
  g.textBaseline = 'alphabetic';
  const M = 12, ANCHO = ESPQ_W - 2 * M;
  // Renglones centrados en alto dentro de una franja; devuelve nada.
  const bloque = (txt, x, y, w, h, tam, opt = {}) => {
    const r = espqRenglones(g, txt, tam, w, opt.lineas || 1, opt.minimo || 14);
    g.font = etqFuente(r.tam, true);
    const alto = Math.round(r.tam * 1.08);
    let yy = y + (h - alto * r.lineas.length) / 2;
    for (const l of r.lineas) {
      const xx = opt.centro ? x + (w - g.measureText(l).width) / 2 : opt.der ? x + w - g.measureText(l).width : x;
      g.fillText(l, Math.round(xx), Math.round(yy + etqSube(r.tam)));
      yy += alto;
    }
  };

  // Franja negra de arriba
  const HF = 44;
  g.fillRect(0, 0, ESPQ_W, HF);
  g.fillStyle = '#fff';
  bloque('TALLA ESPECIAL', M, 0, 330, HF, 30);
  bloque('PROVEEDOR ' + (d.codigo || ''), ESPQ_W - M - 380, 0, 380, HF, 28, { der: true });
  g.fillStyle = '#000';

  // Nombre, lo más grande que quepa en dos renglones
  let y = HF + 4;
  bloque(String(d.nombre || '').toUpperCase(), M, y, ANCHO, 92, 48, { lineas: 2, minimo: 24 });
  y += 96;
  // NIE y grado
  bloque(`NIE ${d.nie || ''}   ·   ${String(d.grado || '').toUpperCase()}`, M, y, ANCHO, 34, 27);
  y += 34;
  // Centro escolar con su código
  g.fillRect(M, y + 2, ANCHO, 2);
  bloque(`${d.codigoCe || ''} · ${String(d.centro || '').toUpperCase()}`, M, y + 6, ANCHO, 54, 23, { lineas: 2, minimo: 15 });
  y += 64;

  // Prendas: un cuadro por cada una. Cantidad en negro, prenda y talla al lado.
  const prendas = d.prendas || [], n = Math.max(prendas.length, 1);
  const HP = ESPQ_H - y - 5, SEP = 10, WP = (ANCHO - SEP * (n - 1)) / n, WC = 74;
  prendas.forEach((p, i) => {
    const x = M + i * (WP + SEP);
    g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, WP - 3, HP - 3);
    g.fillRect(x, y, WC, HP);
    g.fillStyle = '#fff';
    bloque(String(ESPQ_CANT), x, y, WC, HP, 70, { centro: true });
    g.fillStyle = '#000';
    const xt = x + WC + 10, wt = WP - WC - 20;
    bloque(p.prenda, xt, y + 5, wt, 34, 27, { centro: true });
    const numero = /^\d+$/.test(p.talla);
    bloque(numero ? 'TALLA ' + p.talla : p.talla, xt, y + 38, wt, HP - 44, numero ? 54 : 42, { centro: true, minimo: 20 });
  });

  // Blanco y negro puro: la Brother no imprime grises.
  const img = g.getImageData(0, 0, ESPQ_W, ESPQ_H), px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) < 140 ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// ── Datos ────────────────────────────────────────────────────────────────
async function espqCargar(temporadaId) {
  // v3.82: también lo que hay en bodega y en producción, para el plan de empaque.
  supaFetch('vw_plan_produccion', 'GET', null, '?select=cod_prenda,talla_2026,bodega_libre,en_proceso')
    .then(r => { etq.espPlan = r || []; if (etq.verEsp) etqRender(); }).catch(() => {});
  // v3.85: lo que hay en bodega del año pasado (conteo), por código con talla y largo.
  supaFetch('vw_bodega_stock', 'GET', null, '?stock_actual=gt.0&select=cod_prenda,talla_key,stock_actual&limit=2000')
    .then(r => { etq.espViejo = r || []; if (etq.verEsp) etqRender(); }).catch(() => {});
  // v3.110: cajas de especiales ya sacadas (quién va en cuál).
  espqCajasCargar(temporadaId);
  // v3.83: de dónde salió cada prenda de los que ya se imprimieron.
  supaFetch('talla_especial_salida', 'GET', null, '?anulado=eq.false&select=id,talla_especial_id,cod_prenda,talla_2026,cantidad,origen,talla_key')
    .then(r => { etq.espSal = r || []; if (etq.verEsp) etqRender(); }).catch(() => {});
  try {
    return await supaFetch('talla_especial', 'GET', null, `?temporada_id=eq.${temporadaId}&estado=neq.excluido` +
      '&select=id,empresa,escuela_id,grado,nie,nombre,sexo,talla,cintura,cadera,largo_abajo,pecho,largo_arriba,etiqueta_impresa_en,hoja_foto,escuela:escuela_id(codigo_cde,nombre)&order=nombre&limit=500');
  } catch (_) { return []; }
}
// Los alumnos de la empresa elegida en la pantalla de etiquetas.
function espqDe() {
  const p = etqProv();
  const emp = p ? ETQ_EMPRESA[p.codigo] : null;
  return (etq.esp || []).filter(r => r.empresa === emp);
}
// v3.87: el reparto de bodega se hace con los alumnos de las TRES empresas a la vez (JAV, AME, IMIS),
// para que dos alumnos de distinta empresa no cuenten con la misma prenda.
function espqPlanTodo() {
  const ord = ETQ_ORDEN_EMP.map(c => ETQ_EMPRESA[c]);
  return espqPlan([...(etq.esp || [])].sort((a, b) => ord.indexOf(a.empresa) - ord.indexOf(b.empresa)));
}
function espqPend(emp) { return (etq.esp || []).filter(r => !r.etiqueta_impresa_en && (!emp || r.empresa === emp)).length; }
// Las dos opciones de Empaque, siempre arriba: bolsas normales y tallas especiales.
function espqPestanasHtml() {
  // v3.118: tercera opción, etiquetas K para marcar bultos (sale aunque no haya especiales).
  const hayEsp = (etq.esp || []).length > 0;
  const pend = hayEsp ? espqPend() : 0, plan = hayEsp ? espqPlanTodo() : new Map();
  const ya = (etq.esp || []).filter(r => !r.etiqueta_impresa_en && (plan.get(r.id) || {}).estado === 'ya').length;
  const nRev = typeof ek !== 'undefined' ? (ek.tandas || []).filter(t => t.revisar && !t.anulada).length : 0;
  const normal = !etq.verEsp && !etq.verK;
  // v3.126 (Javier, 23-dic): «Bultos (K)» ya no es pestaña de Empaque; se entra desde la cámara. Solo se ve mientras está abierta.
  return `<div class="espq-tabs${hayEsp && etq.verK ? ' tres' : ''}" role="group" aria-label="Qué se va a imprimir">
      <button type="button" class="espq-tab${normal ? ' sel' : ''}" aria-pressed="${normal}" onclick="${etq.verK ? 'ekCerrar()' : 'espqCerrar()'}"><strong>Bolsas normales</strong><small>2 prendas por bolsa</small></button>
      ${hayEsp ? `<button type="button" class="espq-tab esp${etq.verEsp ? ' sel' : ''}" aria-pressed="${!!etq.verEsp}" onclick="etq.verK = false; espqAbrir()"><strong>Tallas especiales</strong><small>${pend ? `faltan ${etqNum(pend)} alumnos · ${etqNum(ya)} ${ya === 1 ? 'listo' : 'listos'}` : '✔ ya salieron todas'}</small></button>` : ''}
      ${etq.verK ? `<button type="button" class="espq-tab k sel" aria-pressed="${!!etq.verK}" onclick="ekAbrir()"><strong>Bultos (K)</strong><small>${nRev ? `⚠ ${nRev} por revisar` : 'marcar bultos'}</small></button>` : ''}
    </div>`;
}
// Cambiar de empresa sin salir de las especiales.
// v3.98: al entrar no hay ninguna elegida (se ven y se buscan las tres); tocar la elegida la suelta.
function espqEmpresa(id) {
  etq.espTodas = !etq.espTodas && id === etq.emp;
  if (!etq.espTodas) { etq.emp = id; etq.espEmpAntes = id; try { localStorage.setItem('etq-empresa', id); } catch (_) { /* nada */ } }
  etqRender();
}
function espqVista() { return etq.espTodas ? (etq.esp || []) : espqDe(); }
function espqSePuede(r) { return espqTallas(r.talla).length > 0; }
function espqDatos(r) {
  const p = etq.provs.find(x => ETQ_EMPRESA[x.codigo] === r.empresa) || {}, e = r.escuela || {};
  return { nombre: r.nombre, nie: r.nie, grado: r.grado, codigoCe: e.codigo_cde, centro: e.nombre, codigo: p.codigo_mined, prendas: espqTallas(r.talla) };
}
// ¿Se puede imprimir desde este aparato? Solo la compu del taller (ayudante v9).
function espqPuede() {
  const p = etqProv();
  if (!p || !p.codigo_mined) return { ok: false, motivo: 'Falta el código de proveedor: se pone en la pantalla anterior.' };
  if (!etqPuedeMandar()) return { ok: false, motivo: etqMotivoNoLista() + '.' };
  // v3.89: desde el celular u otra compu va por la cola, como las bolsas normales.
  const lejos = !etqTieneImpresora();
  if ((Number(lejos ? etqRem.fila.version : etqImp.version) || 0) < ESPQ_AYUDANTE_MIN) return { ok: false, motivo: 'A la computadora del taller le falta la actualización para el rollo de 102 × 50 mm. Avísele a Javier.' };
  if (!lejos && etqImpresoraMala()) return { ok: false, motivo: etqImp.mensaje || 'La impresora no está lista' };
  return { ok: true };
}

// ── Plan de empaque (v3.82, Javier 17-dic) ─────────────────────────────
// Por cada prenda del alumno: ¿sale de lo que ya estamos haciendo, de la bodega vieja o hay que hacerla aparte?
// Color como el lineamiento: bachillerato («Año») va de beige; parvularia, camisa celeste.
// v3.99 (Javier, 19-dic): la lista trae el grado de ESTE año y el uniforme es del que sigue:
// parvularia 6 sube a primer grado (camisa blanca, azul) y noveno sube a bachillerato (beige).
function espqCod(prenda, grado) {
  const g = String(grado || ''), bach = /año|noveno|\b9/i.test(g), parv = /parv/i.test(g) && !/6/.test(g);
  if (prenda === 'CAMISAS') return parv ? 'CC' : 'C';
  if (prenda === 'PANTALONES') return bach ? 'PB' : 'P';
  if (prenda === 'FALDAS') return bach ? 'FB' : parv ? 'FCE' : 'F';
  if (prenda === 'SHORTS') return 'S';
  return null;
}
const ESPQ_NOMBRE = { FCE: 'falda c/ elástico', C: 'camisa blanca', CC: 'camisa celeste', P: 'pantalón azul', PB: 'pantalón beige', F: 'falda azul', FB: 'falda beige', S: 'short' };
// v3.85: códigos de bodega vieja de esa prenda y talla (camisa también busca blusa), los de largo más parecido primero.
function espqViejo(cod, n, largo) {
  if (n == null) return [];
  const cods = cod === 'C' ? ['C', 'B'] : [cod];
  const lg = Number(String(largo || '').replace(/[^\d.]/g, '')) || null;
  const r = [];
  for (const x of etq.espViejo || []) {
    if (!cods.includes(x.cod_prenda)) continue;
    const resto = String(x.talla_key).slice(x.cod_prenda.length);
    if (!resto.startsWith(String(n))) continue;
    const m = /^(\d{2,3})?(\D.*)?$/.exec(resto.slice(String(n).length));
    if (!m) continue;
    r.push({ key: x.talla_key, cod: x.cod_prenda, talla: n, cant: Number(x.stock_actual) || 0, largo: m[1] ? Number(m[1]) : null });
  }
  r.sort((a, b) => (lg && a.largo && b.largo ? Math.abs(a.largo - lg) - Math.abs(b.largo - lg) : 0) || b.cant - a.cant);
  return r.slice(0, 3);
}
// v3.93 (Javier, 19-dic: «que marque qué prendas le van quedando pendientes»): la bolsa se llena por prenda.
// Cuántas de esa prenda ya están en la bolsa del alumno (0, 1 o 2): lo anotado en talla_especial_salida.
function espqEnBolsa(id, cod) {
  let n = 0;
  for (const x of etq.espSal || []) if (x.talla_especial_id === id && x.cod_prenda === cod) n += Number(x.cantidad) || 0;
  return Math.min(n, ESPQ_CANT);
}
// Devuelve, por alumno, sus prendas con cuántas hay en la bolsa y, para las que faltan, el destino:
// 'ya' (hay en bodega) · 'prod' (sale de producción) · 'vieja' (bodega vieja, medir) · 'cortar' · 'aparte' (a la medida).
function espqPlan(lista) {
  const saldo = new Map();
  for (const r of etq.espPlan || []) saldo.set(`${r.cod_prenda}|${r.talla_2026}`, { libre: Number(r.bodega_libre) || 0, proc: Number(r.en_proceso) || 0 });
  const out = new Map();
  for (const r of lista) {
    const prendas = espqTallas(r.talla).map(t => {
      const cod = espqCod(t.prenda, r.grado), n = /^\d+$/.test(t.talla) ? Number(t.talla) : null;
      const nombre = `${ESPQ_NOMBRE[cod] || t.prenda.toLowerCase()} ${t.talla.toLowerCase()}`;
      const hechas = espqEnBolsa(r.id, cod), faltan = ESPQ_CANT - hechas;
      const sal = (etq.espSal || []).find(x => x.talla_especial_id === r.id && x.cod_prenda === cod);
      const s = n != null ? saldo.get(`${cod}|T${n}`) : null;
      let dest;
      if (!faltan) dest = 'ya';
      else if (s) {
        if (s.libre >= faltan) { s.libre -= faltan; dest = 'ya'; }
        else if (s.libre + s.proc >= faltan) { s.proc -= faltan - s.libre; s.libre = 0; dest = 'prod'; }
        else dest = 'cortar';
      } else dest = n != null && n <= 30 ? 'vieja' : 'aparte';   // v3.84: el taller tiene tallas hasta la 30
      let viejos = [];
      if (n != null) {
        const lgo = ['P', 'PB', 'F', 'FB', 'FCE', 'S'].includes(cod) ? r.largo_abajo : null;
        // si no hay esa talla, la vecina del taller (17 por 18, 19 por 20…): igual se mide
        let v = espqViejo(cod, n, lgo);
        if (!v.length) v = espqViejo(cod, n - 1, lgo).concat(espqViejo(cod, n + 1, lgo)).slice(0, 3);
        viejos = v;
        if (faltan && v.length && dest === 'cortar') dest = 'vieja';
        // v3.86 (Javier): si no sale en el conteo, igual buscarla: puede que no se haya contado. Si no aparece, se corta.
      }
      return { nombre, que: ESPQ_NOMBRE[cod] || t.prenda.toLowerCase(), num: n != null ? String(n) : '', dest, cod, talla: n != null ? `T${n}` : null, viejos, hechas, faltan, anotada: !faltan, orig: sal ? espqDe2(sal.origen) : null, key: sal ? sal.talla_key : null };
    });
    const pend = prendas.filter(x => x.faltan), ds = pend.map(x => x.dest);
    const estado = !prendas.length ? 'sin' : !pend.length ? 'completo' : ds.includes('aparte') ? 'aparte' : ds.includes('cortar') ? 'cortar' : ds.includes('prod') ? 'prod' : ds.includes('vieja') ? 'buscar' : 'ya';
    out.set(r.id, { prendas, estado, hechas: prendas.reduce((a, x) => a + x.hechas, 0), total: prendas.length * ESPQ_CANT });
  }
  return out;
}
const ESPQ_EST = { ya: 'Empacar ya', prod: 'Espera producción', cortar: 'Falta cortar', buscar: 'Buscar y medir', aparte: 'A la medida', sin: 'Sin talla', completo: '✔ Bolsa completa' };
// v3.83: de dónde sale cada prenda. Bodega y producción se descuentan de la bodega; lo que se hace aparte, no.
const ESPQ_ORIGEN = { ya: 'bodega', prod: 'produccion', vieja: 'vieja', cortar: 'aparte', aparte: 'aparte' };
// v3.93: marcar cuántas de una prenda ya están en la bolsa (0, 1 o 2). Imprimir la etiqueta ya no marca nada:
// la bodega se descuenta acá, prenda por prenda. Cambiar el número anula lo anotado y lo vuelve a anotar.
// Guarda lo que cambió en la ventana del alumno: anula lo anotado de esa prenda y lo vuelve a anotar.
async function espqGuardar(id, st) {
  const quien = (typeof supaSession !== 'undefined' && supaSession && supaSession.user) ? supaSession.user.email : null;
  let cambios = 0;
  for (const c of st) {
    const x = c.x, key = c.o === 'vieja' ? c.key : null;
    if (c.n === x.hechas && (!c.n || (c.o === x.orig && (key || null) === (x.orig === 'vieja' ? x.key || null : null)))) continue;
    const viejas = (etq.espSal || []).filter(v => v.talla_especial_id === id && v.cod_prenda === x.cod);
    if (viejas.length) await supaFetch('talla_especial_salida', 'PATCH', { anulado: true, anulado_en: new Date().toISOString(), nota: 'Se cambió la cuenta de la bolsa' }, `?id=in.(${viejas.map(v => v.id).join(',')})`);
    if (c.n > 0) await supaFetch('talla_especial_salida', 'POST', { talla_especial_id: id, cod_prenda: x.cod, talla_2026: x.talla, cantidad: c.n, origen: c.o, talla_key: key, usuario: quien });
    cambios++;
  }
  return cambios;
}
// v3.89: manda por la cola del taller y espera a que salga. La base marca a los
// alumnos como impresos recién cuando el ayudante avisa que salió. Si en un
// minuto nadie lo toma, se retira (que no salga después con el otro rollo).
async function espqMandarCola(parte, nombre, png) {
  const id = crypto.randomUUID();
  await supaFetch('etiqueta_trabajo', 'POST', { id, primero: 1, nombre, png, especial_ids: parte.map(r => r.id), especial_salida: [] });
  etqTimbrar('trabajo nuevo', true);
  const inicio = Date.now();
  let estado = 'pendiente';
  while (Date.now() - inicio < 180000) {
    await new Promise(ok => setTimeout(ok, 2500));
    let f;
    try { f = (await supaFetch('etiqueta_trabajo', 'GET', null, `?id=eq.${id}&select=estado,mensaje`))[0]; } catch (_) { continue; }
    if (!f) continue;
    estado = f.estado;
    if (estado === 'impreso') {
      if (/no se anotó/.test(f.mensaje || '')) showToast(f.mensaje, 'warn', 12000);
      return;
    }
    if (estado === 'error' || estado === 'cancelado') throw new Error('No salió en el taller: ' + (f.mensaje || 'error'));
    if (estado === 'pendiente' && Date.now() - inicio > 60000 && await supaFetch('rpc/etiqueta_trabajo_cancelar_especial', 'POST', { p_id: id }).catch(() => false)) {
      throw new Error('La impresora del taller no lo tomó y se canceló');
    }
  }
  throw new Error(estado === 'imprimiendo' ? 'El taller lo está imprimiendo pero no ha confirmado: revise la impresora antes de repetir' : 'No se supo si salió: revise la impresora antes de repetir');
}

// ── Ficha del alumno (v3.88, Javier 17-dic: «de qué talla la voy a agarrar y qué medida tomo en cuenta, breve») ──
// Las medidas que tocan a esa prenda: camisa = pecho y largo; abajo = cintura, cadera y largo.
function espqMedidasDe(r, cod) {
  const m = cod === 'C' || cod === 'CC' ? [['Pecho', r.pecho], ['Largo', r.largo_arriba]]
    : [['Cintura', r.cintura], ['Cadera', r.cadera], ['Largo', r.largo_abajo]];
  return m.filter(x => x[1]);
}
const ESPQ_PLURAL = { FCE: 'faldas c/ elástico', C: 'camisas blancas', CC: 'camisas celestes', P: 'pantalones azules', PB: 'pantalones beige', F: 'faldas azules', FB: 'faldas beige', S: 'shorts' };
// v3.91 (Javier: «que las especiales sigan la lógica de las etiquetas normales»): lo que sale de lo viejo
// se descuenta del código que agarró Nelson (si no estaba contado, entra como encontrado); lo de plancha
// entra a bodega y baja de producción. Lo hace la base al anotar la salida.
// v3.94 (Javier, 19-dic: «una ventana como cuando se imprimen las etiquetas, y que lo que se ponga se descuente
// de las existencias»): al tocar un alumno se abre su ventana. Por prenda: de dónde se agarró y cuántas van en la
// bolsa. Nada se anota hasta tocar «Guardar».
// v3.96 (Javier): solo dos orígenes. Lo anotado antes como bodega o aparte se muestra como plancha.
const ESPQ_DE = { produccion: 'Plancha', vieja: 'Año pasado' };
const espqDe2 = o => o === 'vieja' ? 'vieja' : 'produccion';
// v3.97 (Javier, 19-dic: «un botón que me muestre la página o la foto de donde fue extraída la información»).
// La foto está en un espacio privado: se pide un enlace que dura 10 minutos. Tocar la foto la agranda; «Girar» la endereza.
async function espqVerHoja(r) {
  let url = null;
  try {
    const tok = (typeof authTokenFresh === 'function' ? await authTokenFresh() : null) || authToken();
    const res = await fetch(`${SUPA_URL}/storage/v1/object/sign/tallas-especiales/${encodeURIComponent(r.hoja_foto)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: `Bearer ${tok}` }, body: JSON.stringify({ expiresIn: 600 }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.signedURL) url = `${SUPA_URL}/storage/v1${j.signedURL}`;
  } catch (_) {}
  if (!url) { showToast('No se pudo abrir la hoja. Revise el internet y pruebe otra vez.', 'error', 7000); return; }
  const ov = document.createElement('div');
  ov.className = 'espq-hoja'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="espq-hoja-barra"><strong>${etqEsc(r.nombre)}</strong><button type="button" data-a="girar">Girar</button><button type="button" data-a="cerrar">Cerrar</button></div>
    <div class="espq-hoja-caja"><img alt="Hoja de medidas" src="${etqEsc(url)}"></div>`;
  const img = ov.querySelector('img'), caja = ov.querySelector('.espq-hoja-caja');
  let giro = 0, grande = false;
  const poner = () => {
    const lado = giro % 180 !== 0, w = caja.clientWidth * (grande ? 2.5 : 1);
    // girada: el ancho que se ve es el alto de la foto
    const k = img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : 1;
    const ancho = lado ? w / k : w, alto = ancho * k;
    img.style.width = ancho + 'px';
    img.style.transform = `rotate(${giro}deg)`;
    img.style.margin = lado ? `${(ancho - alto) / 2}px ${(alto - ancho) / 2}px` : '0';
  };
  img.onload = poner;
  img.onclick = () => { grande = !grande; poner(); };
  ov.addEventListener('click', e => {
    const a = (e.target.closest('button') || {}).dataset;
    if (!a) return;
    if (a.a === 'cerrar') ov.remove();
    if (a.a === 'girar') { giro = (giro + 90) % 360; poner(); }
  });
  document.body.appendChild(ov);
}
function espqDialogo(id) {
  const r = (etq.esp || []).find(x => x.id === id), pl = espqPlanTodo().get(id);
  if (!r || !pl || document.querySelector('.espq-dlg')) return;
  const st = pl.prendas.filter(x => x.cod).map(x => ({ x, n: x.hechas, o: x.hechas && x.orig ? x.orig : espqDe2(ESPQ_ORIGEN[x.dest]),
    key: null }));   // v3.96: sin códigos de lo viejo (Javier: «no funcionan, se pierden en producción»)
  const ov = document.createElement('div');
  ov.className = 'dlg-app-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  const pu = espqPuede();
  let ocupado = false;
  const cambio = c => c.n !== c.x.hechas || (c.n > 0 && (c.o !== c.x.orig || (c.o === 'vieja' && (c.key || null) !== (c.x.key || null))));
  // Lo que queda en existencias después de esta bolsa.
  const queda = c => {
    const x = c.x;
    if (!c.n) return '';
    const f = (etq.espPlan || []).find(p => p.cod_prenda === x.cod && p.talla_2026 === x.talla);
    if (!f) return '';
    // v3.96: plancha y año pasado descuentan de la existencia de esa talla (lo viejo con código, ya no).
    const hay = (Number(f.bodega_libre) || 0) + (x.orig && !x.key ? x.hechas : 0);
    if (hay >= c.n) return `Hay ${etqNum(hay)} · quedan <strong>${etqNum(hay - c.n)}</strong>`;
    return c.o === 'produccion' ? 'Entra de plancha a bodega y sale.' : `<span class="mal">La app solo tiene ${etqNum(Math.max(hay, 0))}.</span>`;

  };
  const pintar = () => {
    const prendas = st.map((c, i) => {
      const x = c.x, med = espqMedidasDe(r, x.cod);
      const chip = (sel, attr, txt) => `<button type="button" class="etq-chip${sel ? ' sel' : ''}" aria-pressed="${sel}" ${attr}>${txt}</button>`;
      return `<div class="espq-dp">
        <div class="espq-dp-cab"><b>${x.num ? etqEsc(x.num) : 'A medida'}</b><span><strong>${ESPQ_CANT} ${etqEsc(ESPQ_PLURAL[x.cod] || x.que)}</strong>${med.length ? `<small>${med.map(m => `${m[0]} ${etqEsc(m[1])}`).join(' · ')}</small>` : x.num ? '' : '<small>Faltan las medidas</small>'}</span></div>
        <div class="espq-cual"><small>De dónde</small>${Object.keys(ESPQ_DE).map(k => chip(c.o === k, `data-i="${i}" data-o="${k}"`, ESPQ_DE[k])).join('')}</div>
        <div class="espq-bolsa"><button type="button" class="${c.n ? '' : 'sel'}" aria-pressed="${!c.n}" data-i="${i}" data-n="0">Sin empacar</button><button type="button" class="todo${c.n ? ' sel' : ''}" aria-pressed="${!!c.n}" data-i="${i}" data-n="${c.n || ESPQ_CANT}">Empacado</button></div>
        ${c.n ? `<div class="espq-cual"><small>Cuántas</small>${[1, 2].map(n => chip(c.n === n, `data-i="${i}" data-n="${n}"`, n)).join('')}</div>` : ''}
        ${queda(c) ? `<div class="etq-ct-res">${queda(c)}</div>` : ''}
      </div>`;
    }).join('');
    const hay = st.some(cambio);
    ov.innerHTML = `<div class="dlg-app etq-ct espq-dlg">
        <button type="button" class="etq-ct-x" aria-label="Cerrar">✕</button>
        <div class="dlg-app-tit">${etqEsc(r.nombre)}</div>
        <div class="dlg-app-msg">${etqEsc(r.grado || '')}${r.etiqueta_impresa_en ? ' · etiqueta impresa' : ''}</div>
        ${prendas || '<div class="etq-aviso">Falta la talla.</div>'}
        <div class="dlg-app-botones espq-dlg-bot">
          <button type="button" class="btn btn-primary dlg-app-btn" data-a="guardar" ${hay && !ocupado ? '' : 'disabled'}>${ocupado ? 'Guardando…' : 'Guardar'}</button>
          ${espqSePuede(r) ? `<button type="button" class="btn btn-ghost dlg-app-btn" data-a="imprimir" ${pu.ok && !ocupado ? '' : 'disabled'}>${hay ? 'Guardar e imprimir etiqueta' : r.etiqueta_impresa_en ? 'Imprimir otra vez' : 'Imprimir etiqueta'}</button>` : ''}
        </div>
        ${pu.ok ? '' : `<div class="etq-ct-pie">${etqEsc(pu.motivo)}</div>`}
        ${r.hoja_foto ? '<button type="button" class="btn btn-ghost dlg-app-btn espq-ver-hoja" data-a="hoja">Ver la hoja de medidas</button>' : '<div class="etq-ct-pie">Sin hoja guardada: la foto de sus medidas no está en la app.</div>'}
        <button type="button" class="espq-corregir" data-a="corregir">Corregir talla o medidas</button>
      </div>`;
  };
  const cerrar = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); };
  function onKey(e) { if (e.key === 'Escape' && !ocupado) { e.preventDefault(); e.stopPropagation(); cerrar(); } }
  const guardar = async (imprimir) => {
    ocupado = true; pintar();
    let n = 0;
    try { n = await espqGuardar(id, st); }
    catch (e) { showToast('No se anotó: ' + e.message, 'error', 10000); }
    etq.esp = await espqCargar(etq.temporadaId);
    etq.espSal = await supaFetch('talla_especial_salida', 'GET', null, '?anulado=eq.false&select=id,talla_especial_id,cod_prenda,talla_2026,cantidad,origen,talla_key').catch(() => etq.espSal);
    cerrar(); etqRender();
    if (n) showToast('Anotado y descontado', 'success', 4000);
    if (imprimir) espqImprimir([id]);
  };
  ov.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || ocupado) return;
    if (b.classList.contains('etq-ct-x')) return cerrar();
    const d = b.dataset, c = d.i != null ? st[Number(d.i)] : null;
    if (d.a === 'guardar') return guardar(false);
    if (d.a === 'imprimir') return guardar(true);
    if (d.a === 'hoja') return espqVerHoja(r);
    if (d.a === 'corregir') { cerrar(); return espqCorregir(id); }
    if (!c) return;
    if (d.o) c.o = d.o; else if (d.k != null) c.key = d.k || null; else if (d.n != null) c.n = Number(d.n);
    pintar();
  });
  document.addEventListener('keydown', onKey, true);
  pintar();
  document.body.appendChild(ov);
}
// Lo que ya salió para tallas especiales, por prenda, talla y de dónde (para separarlo del conteo).
const ESPQ_ORIGEN_TXT = { bodega: 'bodega', produccion: 'plancha', vieja: 'año pasado', aparte: 'aparte' };
// v3.98: el resumen y «de dónde salieron» van en un solo renglón que se abre.
function espqSalidasHtml(resumen) {
  const sal = etq.espSal || [];
  if (!sal.length) return `<div class="espq-salidas">${resumen}</div>`;
  const g = new Map();
  for (const x of sal) {
    const k = `${x.cod_prenda}|${x.talla_2026 || ''}|${x.origen}`;
    g.set(k, (g.get(k) || 0) + (Number(x.cantidad) || 0));
  }
  const filas = [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })).map(([k, n]) => {
    const [cod, t, o] = k.split('|');
    return `<tr><td>${etqEsc(ESPQ_NOMBRE[cod] || cod)}</td><td>${etqEsc(t.replace('T', '') || 'a medida')}</td><td>${etqEsc(ESPQ_ORIGEN_TXT[o] || o)}</td><td><b>${etqNum(n)}</b></td></tr>`;
  }).join('');
  const total = sal.reduce((a, x) => a + (Number(x.cantidad) || 0), 0);
  return `<details class="espq-salidas"><summary>${resumen}</summary>
    <small>Ya en bolsa, las tres listas: <b>${etqNum(total)}</b> prendas</small>
    <table><thead><tr><th>Prenda</th><th>Talla</th><th>De</th><th>Piezas</th></tr></thead><tbody>${filas}</tbody></table></details>`;
}
// Lo que le falta a la bolsa de un alumno, corto: «2 pantalones azules 18 · 1 camisa blanca 16».
function espqFaltaTxt(pl) {
  return (pl.prendas || []).filter(x => x.faltan).map(x => `${x.faltan} ${x.que}${x.num ? ' ' + x.num : ''}`).join(' · ');
}
// v3.93: una sola entrada a la vista (Empaque). Corregir la talla lleva a la lista de Contratos, ya buscando al alumno.
function espqCorregir(id) {
  const r = (etq.esp || []).find(x => x.id === id);
  if (r) window._espBusca = r.nombre || '';
  document.body.classList.remove('modo-paso');
  espIr(etq.emp);
}
// ── Pantalla ─────────────────────────────────────────────────────────────
function espqAbrir() { if (!etq.verEsp) etq.espEmpAntes = etq.emp; etq.verEsp = true; etq.espTodas = true; etq.espSel = null; etq.sel = null; etqRender(); window.scrollTo(0, 0); }
function espqCerrar() { etq.verEsp = false; etq.verK = false; etq.espBusca = ''; if (etq.espEmpAntes) etq.emp = etq.espEmpAntes; etq.espEmpAntes = null; etqRender(); window.scrollTo(0, 0); }

// v3.98 (Javier, 19-dic: «me hace falta un buscador, sin hacer más larga la pantalla»).
// Busca en lo que se está viendo (sin lista elegida, las TRES a la vez): nombre, NIE, grado, escuela y talla («pantalón 18», «parvularia 18»).
// v3.102 (Javier, 20-dic): también por medida («125», «cintura 125», «largo 60») y sin importar tildes ni signos.
function espqMedidas(r) {
  const m = { cintura: [r.cintura], cadera: [r.cadera], pecho: [r.pecho], largo: [r.largo_abajo, r.largo_arriba] };
  const out = {};
  for (const [k, vals] of Object.entries(m)) {
    out[k] = [];
    for (const v of vals) for (const n of String(v == null ? '' : v).match(/\d+(?:[.,]\d+)?/g) || []) {
      out[k].push(n.replace(',', '.'), n.split(/[.,]/)[0]);
    }
  }
  return out;
}
function espqBuscados(txt) {
  const q = etqSinTilde(txt).replace(/\b(camisa|blusa|pantalon|falda|short)(?:e?s)?\s+(\d+)\b/g,
    (_, p, n) => (p === 'blusa' ? 'camisa' : p) + '=' + n)
    .replace(/\b(cintura|cadera|pecho|largo)s?\s*:?\s*(\d+(?:[.,]\d+)?)/g, (_, k, n) => k + '~' + n.replace(',', '.'));
  const pal = q.split(/[^a-z0-9ñ=~.]+/).map(w => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
  if (!pal.length) return [];
  // v3.103 (Javier, 20-dic): al buscar, SIEMPRE en las tres listas (no se sabe de qué proveedor es).
  return (etq.esp || []).filter(r => {
    const med = espqMedidas(r);
    const tallas = espqTallas(r.talla).map(t => ({ p: etqSinTilde(t.prenda).replace(/e?s$/, ''), n: t.talla.toLowerCase() }));
    const e = r.escuela || {};
    const texto = etqSinTilde([r.nombre, r.grado, e.nombre].join(' ')).split(/[^a-z0-9ñ]+/);
    const nums = [String(r.nie || ''), String(e.codigo_cde || '')];
    return pal.every(w => {
      if (w.includes('~')) { const [k, n] = w.split('~'); return (med[k] || []).includes(n); }
      if (w.includes('=')) { const [p, n] = w.split('='); return tallas.some(t => t.p === p && t.n === n); }
      const cod = /^([cbpf])(\d+)$/.exec(w);   // «p18», «c20»
      if (cod) { const p = { c: 'camisa', b: 'camisa', p: 'pantalon', f: 'falda' }[cod[1]]; return tallas.some(t => t.p === p && t.n === cod[2]); }
      if (/^\d+(?:\.\d+)?$/.test(w)) return tallas.some(t => t.n === w) || texto.includes(w) || Object.values(med).some(a => a.includes(w)) || (w.length > 2 && nums.some(n => n.startsWith(w)));
      return texto.some(x => x.startsWith(w)) || tallas.some(t => t.p.startsWith(w.replace(/(?<=.{4})e?s$/, '')) || t.n.split(' ').some(x => x.startsWith(w)));
    });
  });
}
function espqBuscar(txt) {
  etq.espBusca = txt;
  const c = document.getElementById('espq-lista');
  if (c) c.innerHTML = espqListaHtml();
}
function espqBuscarAbrir() {
  const r = espqBuscados(etq.espBusca || '');
  if (r.length === 1) espqUna(r[0].id);
}
function espqBuscarLimpiar() { etq.espBusca = ''; etq.espTodas = true; etqRender(); }

// v3.110 (Javier, 21-dic: «compactá el listado… que salgan primero las pendientes y las empacadas abajo»):
// una línea por alumno (nombre + sus prendas: verde en bolsa, ámbar a medias, gris falta), las pendientes
// arriba por escuela y las completas en un apartado plegado al final.
function espqPrendasMini(pl) {
  return (pl.prendas || []).map(x => {
    const cls = !x.faltan ? 'ok' : x.hechas ? 'med' : 'no';
    const et = `${x.cod || '?'}${x.num || '·med'}`;
    return `<i class="espq-pm ${cls}" title="${etqEsc(x.nombre)}: ${x.hechas} de ${ESPQ_CANT}">${etqEsc(et)}${x.faltan && x.hechas ? '½' : ''}</i>`;
  }).join('');
}
function espqFilaHtml(r, plan) {
  const pl = plan.get(r.id) || { prendas: [], estado: 'sin' }, sel = etq.espSel === r.id;
  const caja = espqCajaDe(r.id);
  return `<button type="button" class="espq-al espq-al-c${sel ? ' sel' : ''}" aria-expanded="${sel}" onclick="espqUna('${r.id}')">
        <span class="espq-al-n">${etqEsc(r.nombre)}</span>
        <span class="espq-al-p">${pl.prendas.length ? espqPrendasMini(pl) : '<i class="espq-pm no">sin talla</i>'}${caja ? `<i class="espq-pm caja">C${caja.numero}</i>` : ''}</span>
      </button>`;
}
// v3.111 (Javier, 21-dic: «vamos a poner niños y niñas aparte»): dentro de cada escuela, niños y niñas separados.
function espqPorSexo(als) {
  const ninos = als.filter(r => /^h/i.test(r.sexo || '')), ninas = als.filter(r => /^m/i.test(r.sexo || ''));
  const otros = als.filter(r => !ninos.includes(r) && !ninas.includes(r));
  const g = [['Niños', ninos], ['Niñas', ninas], ['Sin dato', otros]].filter(x => x[1].length);
  return g.length > 1 ? g : [['', als]];
}
function espqAlumnosHtml(lista, plan, conEmpresa) {
  const grupos = filas => {
    const porEscuela = new Map();
    for (const r of filas) {
      const k = ((r.escuela || {}).nombre || 'Sin escuela') + (conEmpresa ? ' · ' + r.empresa : '');
      if (!porEscuela.has(k)) porEscuela.set(k, []);
      porEscuela.get(k).push(r);
    }
    return [...porEscuela.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([esc, als]) => `
    <div class="espq-esc">${etqEsc(esc)} <small>${etqNum(als.length)}</small></div>
    ${espqPorSexo(als).map(([t, xs]) => `${t ? `<div class="espq-sexo">${t} <small>${etqNum(xs.length)}</small></div>` : ''}${xs.map(r => espqFilaHtml(r, plan)).join('')}`).join('')}`).join('');
  };
  const comp = r => (plan.get(r.id) || {}).estado === 'completo';
  const pend = lista.filter(r => !comp(r)), listas = lista.filter(comp);
  return (pend.length ? grupos(pend) : '<div class="etq-nota" style="padding:8px 0">✔ No falta ninguna bolsa.</div>') +
    (listas.length ? `
    <details class="espq-comp"${etq.espVerComp ? ' open' : ''} ontoggle="etq.espVerComp = this.open">
      <summary>✔ Completas: <b>${etqNum(listas.length)}</b> ${listas.length === 1 ? 'alumno' : 'alumnos'}</summary>
      ${grupos(listas)}
    </details>` : '');
}
// Conteo general: por prenda y talla, cuántas piden, cuántas ya están en bolsa y cuántas faltan.
function espqConteoHtml(lista, plan) {
  const g = new Map();
  for (const r of lista) for (const x of (plan.get(r.id) || {}).prendas || []) {
    const k = `${x.cod || '?'}|${x.num || 'a medida'}`;
    const o = g.get(k) || { cod: x.cod, que: x.que, num: x.num, piden: 0, bolsa: 0 };
    o.piden += ESPQ_CANT; o.bolsa += x.hechas; g.set(k, o);
  }
  const filas = [...g.values()].sort((a, b) => String(a.que).localeCompare(String(b.que), 'es') || (Number(a.num) || 99) - (Number(b.num) || 99));
  const tot = filas.reduce((s, o) => ({ piden: s.piden + o.piden, bolsa: s.bolsa + o.bolsa }), { piden: 0, bolsa: 0 });
  return `<details class="espq-salidas espq-conteo"${etq.espVerConteo ? ' open' : ''} ontoggle="etq.espVerConteo = this.open">
    <summary>Conteo general: faltan <b class="falta">${etqNum(tot.piden - tot.bolsa)}</b> de ${etqNum(tot.piden)} prendas</summary>
    <table><thead><tr><th>Prenda</th><th>Talla</th><th>Piden</th><th>En bolsa</th><th>Faltan</th></tr></thead><tbody>
    ${filas.map(o => `<tr${o.piden - o.bolsa ? '' : ' class="ok"'}><td>${etqEsc(o.que)}</td><td>${etqEsc(o.num || 'a medida')}</td><td>${etqNum(o.piden)}</td><td>${etqNum(o.bolsa)}</td><td><b>${o.piden - o.bolsa ? etqNum(o.piden - o.bolsa) : '✔'}</b></td></tr>`).join('')}
    </tbody></table></details>`;
}

function espqHtml() {
  const empresas = etq.provs.map(x => { const n = espqPend(ETQ_EMPRESA[x.codigo]);
    return `<button type="button" class="${!etq.espTodas && x.id === etq.emp ? 'activa' : ''}" aria-pressed="${!etq.espTodas && x.id === etq.emp}" onclick="espqEmpresa('${x.id}')">${etqEsc(ETQ_EMPRESA[x.codigo] || x.codigo)}<i>${n ? ` · ${etqNum(n)}` : ' ✔'}</i></button>`; }).join('');
  return `
    ${espqPestanasHtml()}
    <div class="etq-buscar espq-buscar">
      <span class="etq-buscar-caja">${etqIco('buscar')}
        <input type="search" id="espq-busca" value="${etqEsc(etq.espBusca || '')}" placeholder="Buscar alumno" autocomplete="off" enterkeyhint="go"
          aria-label="Buscar alumno por nombre, escuela, grado, talla o medida" oninput="espqBuscar(this.value)" onkeydown="if (event.key === 'Enter') espqBuscarAbrir()"></span>
      <span class="etq-seg" role="group" aria-label="Proveedor">${empresas}</span>
    </div>
    <div id="etq-foco" class="etq-foco-caja"></div>
    <div id="espq-lista">${espqListaHtml()}</div>`;
}
// Lo de abajo del buscador: se repinta solo al escribir.
// v3.112 (Javier, 21-dic: «el filtro por escuela de la caja me hubiera gustado también al buscar los nombres»):
// marcar una o varias escuelas; la lista, el conteo y el buscador quedan solo con esas.
function espqEscLeer() { if (!Array.isArray(etq.espEsc)) { try { etq.espEsc = JSON.parse(localStorage.getItem('espq-esc') || '[]'); } catch (_) { etq.espEsc = []; } } return etq.espEsc; }
function espqEscKey(r) { return r.escuela_id || (r.escuela || {}).codigo_cde || 'sin'; }
function espqEscDe(base) {
  const m = new Map();
  for (const r of base) {
    const k = espqEscKey(r);
    if (!m.has(k)) m.set(k, { id: k, nombre: (r.escuela || {}).nombre || 'Sin escuela', n: 0 });
    m.get(k).n++;
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));
}
// Solo cuentan las marcadas que estén en lo que se ve; si ninguna está, se ve todo.
function espqEscActivas(base) { const ks = new Set(base.map(espqEscKey)); return espqEscLeer().filter(k => ks.has(k)); }
function espqEscFiltrar(l, base) { const a = new Set(espqEscActivas(base || l)); return a.size ? l.filter(r => a.has(espqEscKey(r))) : l; }
function espqEscGuardar() { try { localStorage.setItem('espq-esc', JSON.stringify(etq.espEsc)); } catch (_) { /* sin espacio */ } }
function espqEscMarcar(k, si) { const s = new Set(espqEscLeer()); si ? s.add(k) : s.delete(k); etq.espEsc = [...s]; espqEscGuardar(); espqListaRepintar(); }
function espqEscTodas() { etq.espEsc = []; espqEscGuardar(); espqListaRepintar(); }
function espqEscMenu(abrir) { etq.espEscAbierto = abrir == null ? !etq.espEscAbierto : abrir; espqListaRepintar(); }
function espqListaRepintar() { const c = document.getElementById('espq-lista'); if (c) c.innerHTML = espqListaHtml(); }
function espqEscFiltroHtml(base) {
  const escs = espqEscDe(base), act = espqEscActivas(base);
  if (escs.length < 2) return '';
  const txt = !act.length ? 'Todas las escuelas' : act.length === 1 ? (escs.find(e => e.id === act[0]) || {}).nombre : `${act.length} escuelas`;
  return `<div class="tp-esc-w espq-escf"><button type="button" class="tp-esc${act.length ? ' sel' : ''}" aria-expanded="${!!etq.espEscAbierto}" onclick="espqEscMenu()">${etqEsc(txt)} ▾</button>
    ${etq.espEscAbierto ? `<div class="tp-esc-menu">${escs.map(e => `<label><input type="checkbox"${act.includes(e.id) ? ' checked' : ''} onchange="espqEscMarcar('${etqEsc(e.id)}', this.checked)"> ${etqEsc(e.nombre)} <small>${etqNum(e.n)}</small></label>`).join('')}
      <div><button type="button" class="tp-esc-todas" onclick="espqEscTodas()">Todas</button><button type="button" class="tp-esc-listo" onclick="espqEscMenu(false)">Listo</button></div></div>` : ''}</div>`;
}
function espqListaHtml() {
  if ((etq.espBusca || '').trim()) {
    const todos = espqBuscados(etq.espBusca), filtro = espqEscFiltroHtml(etq.esp || []);
    const r = espqEscFiltrar(todos, etq.esp || []);
    if (!r.length) return filtro + `<div class="etq-nota" style="padding:10px 0">No hay ningún alumno así${todos.length ? ' en las escuelas marcadas' : ' en ninguna de las tres listas'}. <button type="button" class="etq-chip" onclick="${todos.length ? 'espqEscTodas()' : 'espqBuscarLimpiar()'}">Ver todos</button></div>`;
    return filtro + espqAlumnosHtml(r, espqPlanTodo(), true);
  }
  const base = espqVista(), lista = espqEscFiltrar(base);
  const hechas = lista.filter(r => r.etiqueta_impresa_en).length;
  const plan = espqPlanTodo();
  const listo = r => (plan.get(r.id) || {}).estado === 'ya';
  const faltan = lista.filter(r => !r.etiqueta_impresa_en && espqSePuede(r) && listo(r));
  const completas = lista.filter(r => (plan.get(r.id) || {}).estado === 'completo').length;
  const medias = lista.filter(r => (plan.get(r.id) || {}).hechas && (plan.get(r.id) || {}).estado !== 'completo').length;
  const sinTalla = lista.filter(r => !espqSePuede(r)).length;
  const pu = espqPuede();
  // Imprimir varias de un solo: solo con una lista elegida (cada lista lleva su código de proveedor).
  const imprimir = !faltan.length || etq.espTodas
    ? ''
    : !pu.ok ? `<div class="alert alert-info" style="margin:8px 0">${etqEsc(pu.motivo)}</div>`
    : `<button type="button" class="etq-btn-imprimir" onclick="espqImprimir()" ${etq.ocupado ? 'disabled' : ''}>
        ${etqIco('imprimir')}<strong>${etq.ocupado ? 'Mandando…' : `Imprimir los ${etqNum(faltan.length)} listos para empacar`}</strong><small>rollo de 102 × 50 mm</small>
      </button>`;
  return `
    ${espqEscFiltroHtml(base)}
    ${espqSalidasHtml(`Etiquetas <b>${etqNum(hechas)}</b> de ${etqNum(lista.length)} · Completas <b class="ok">${etqNum(completas)}</b> · A medias <b class="falta">${etqNum(medias)}</b>${sinTalla ? ` · ${etqNum(sinTalla)} sin talla` : ''}`)}
    ${espqConteoHtml(lista, plan)}
    ${etq.espTodas ? '' : `<button type="button" class="btn btn-ghost espq-caja-btn" onclick="espqCajaAbrir()">${etqIco('caja')} Hoja de caja${(etq.espCajas || []).filter(c => c.proveedor_id === etq.emp).length ? ` · van ${etqNum((etq.espCajas || []).filter(c => c.proveedor_id === etq.emp).length)}` : ''}</button>`}
    ${imprimir}
    ${espqAlumnosHtml(lista, plan, etq.espTodas)}`;
}
// ── Imprimir ─────────────────────────────────────────────────────────────
// Tocar a un alumno: abre (o cierra) su ficha. El botón de imprimir está adentro.
// La etiqueta lleva el código de la lista del alumno: se usa esa, aunque se estén viendo las tres.
function espqUna(id) {
  const r = (etq.esp || []).find(x => x.id === id);
  const p = r && etq.provs.find(x => ETQ_EMPRESA[x.codigo] === r.empresa);
  if (p && p.id !== etq.emp) {
    etq.emp = p.id;
    etqRender();
  }
  espqDialogo(id);
}
// Sin lista: todas las que faltan. Directo al ayudante de la compu del taller,
// de a 20. Lo que se mandó queda anotado (etiqueta_impresa_en).
async function espqImprimir(ids) {
  if (etq.ocupado) return;
  const lista = espqDe().filter(r => espqSePuede(r) && (ids ? ids.includes(r.id) : !r.etiqueta_impresa_en));
  if (!lista.length) return;
  const pu = espqPuede();
  if (!pu.ok) { showToast(pu.motivo + ' No se mandó nada.', 'warn', 9000); return; }
  const que = lista.length === 1
    ? `Se va a imprimir la etiqueta de ${lista[0].nombre}${lista[0].etiqueta_impresa_en ? ' (ya se había impreso: esta es una repetición)' : ''}.`
    : `Se van a imprimir ${lista.length} etiquetas de tallas especiales.`;
  if (!(await confirmar(`${que}\n\n¿Seguimos?`))) return;
  if (!(await etqRolloOk('grande'))) return;   // v3.100: solo pregunta por el rollo si lo último fue con el chico
  etq.ocupado = true; etqRender();
  let enviadas = 0;
  try {
    const lejos = !etqTieneImpresora();
    if (lejos ? !etqRemotoListo() : !(await etqRevisarImpresora())) throw new Error(etqMotivoNoLista());
    for (let i = 0; i < lista.length; i += 20) {
      const parte = lista.slice(i, i + 20);
      const png = parte.map(r => espqDibujar(espqDatos(r)).toDataURL('image/png').split(',')[1]);
      if (lejos) { await espqMandarCola(parte, `Tallas especiales ${i + 1}-${i + parte.length}`, png); enviadas += parte.length; continue; }
      const resp = await fetch(ETQ_AYUDANTE_IMPRIMIR, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: `Tallas especiales ${i + 1}-${i + parte.length}`, png }), ...ETQ_MODOS[etqImp.modo || 0],
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok || !j.ok) throw new Error(j.mensaje || 'La computadora del taller no pudo imprimir');
      enviadas += parte.length;
      await supaFetch('talla_especial', 'PATCH',
        { etiqueta_impresa_en: new Date().toISOString() },
        `?id=in.(${parte.map(r => r.id).join(',')})`);
    }
    showToast(`${enviadas === 1 ? 'Mandada 1 etiqueta' : 'Mandadas ' + enviadas + ' etiquetas'}. Al terminar, vuelva a poner el rollo chico.`, 'success', 9000);
  } catch (e) {
    showToast(`${e.message}. ${enviadas ? `Se mandaron solo ${enviadas} de ${lista.length}.` : 'No se mandó ninguna.'}`, 'error', 12000);
  } finally {
    etq.esp = await espqCargar(etq.temporadaId);
    etq.ocupado = false; etqRender();
  }
}

// ── Hojas de caja de tallas especiales (v3.110, Javier 21-dic) ─────────────
// Las cajas las arma el taller: una escuela grande sola o varias chicas juntas por proveedor.
// La app propone (alumnos con bolsa completa que todavía no van en caja, hasta 90 unidades)
// y todo se puede cambiar antes de sacarla. Va a la Kyocera como las cajas normales.
const ESPQ_CAJA_MAX = 90;   // MINED: cajas de 90 piezas como máximo
async function espqCajasCargar(temporadaId) {
  try {
    etq.espCajas = await supaFetch('especial_caja', 'GET', null, `?temporada_id=eq.${temporadaId}&anulada=eq.false&select=id,proveedor_id,numero,detalle,alumnos,piezas,veces,creado_en&order=numero`);
  } catch (_) { etq.espCajas = []; }
  if (etq.verEsp && !document.querySelector('.espq-caja-dlg')) etqRender();
}
function espqCajaDe(alumnoId) { return (etq.espCajas || []).find(c => (c.alumnos || []).includes(alumnoId)) || null; }
function espqCajaProv() { return etqProv() || {}; }
// Escuelas de la lista elegida con sus alumnos completos sin caja.
function espqCajaEscuelas() {
  const emp = ETQ_EMPRESA[espqCajaProv().codigo], plan = espqPlanTodo(), m = new Map();
  for (const r of etq.esp || []) {
    if (r.empresa !== emp) continue;
    const e = r.escuela || {}, k = r.escuela_id || e.codigo_cde || e.nombre;
    if (!m.has(k)) m.set(k, { id: k, nombre: e.nombre || 'Sin escuela', codigo: e.codigo_cde || '', total: 0, libres: [], medias: [] });
    const o = m.get(k), pl = plan.get(r.id) || {};
    o.total++;
    if (espqCajaDe(r.id)) continue;
    if (pl.estado === 'completo') o.libres.push({ id: r.id, piezas: pl.hechas || 0, sexo: r.sexo === 'Mujer' ? 'M' : 'H' });
    else o.medias.push(r.nombre);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
// La idea del taller (Javier, 21-dic): escuela grande sola; las chicas juntas, por proveedor.
// «Grande» = sus bolsas completas sin caja llegan a ESPQ_CAJA_GRANDE unidades.
const ESPQ_CAJA_GRANDE = 40;
const espqLibresU = e => e.libres.reduce((s, a) => s + a.piezas, 0);
function espqCajaIdea(escs) {
  const grandes = escs.filter(e => espqLibresU(e) >= ESPQ_CAJA_GRANDE).sort((a, b) => espqLibresU(b) - espqLibresU(a));
  if (grandes.length) return new Set([grandes[0].id]);
  return new Set(escs.filter(e => e.libres.length).map(e => e.id));
}
// Propuesta: alumnos libres de las escuelas elegidas, en orden, hasta 90 unidades.
// Si no cabe en una caja, se reparte parejo (96 → 48 y 48, no 88 y 8).
function espqCajaProponer(escs, marcadas) {
  const filas = [], ids = [];
  let u = 0;
  const elegidas = escs.filter(e => marcadas.has(e.id));
  const tot = elegidas.reduce((s, e) => s + espqLibresU(e), 0);
  let tope = tot > ESPQ_CAJA_MAX ? Math.ceil(tot / Math.ceil(tot / ESPQ_CAJA_MAX)) : ESPQ_CAJA_MAX;
  // v3.116 (Javier, 21-dic): una escuela que no cabe en una caja se parte en
  // varones y niñas, no por orden: primero los varones (si caben), luego las niñas.
  let solo = null;
  if (tot > ESPQ_CAJA_MAX && elegidas.length === 1) {
    const e = elegidas[0], uH = e.libres.filter(a => a.sexo === 'H').reduce((s, a) => s + a.piezas, 0);
    if (uH > 0 && uH <= ESPQ_CAJA_MAX) solo = 'H';
    else if (uH === 0) solo = 'M';
    if (solo) tope = ESPQ_CAJA_MAX;
  }
  for (const e of elegidas) {
    let al = 0, uu = 0;
    const van = [];
    for (const a of e.libres) {
      if (solo && a.sexo !== solo) continue;
      if (u + a.piezas > tope) break;
      ids.push(a.id); van.push(a); al++; uu += a.piezas; u += a.piezas;
    }
    // Si la escuela va partida y la caja lleva un solo sexo, la hoja lo dice.
    const sx = van.length && van.every(a => a.sexo === van[0].sexo) ? van[0].sexo : null;
    const partida = al < e.libres.length || al < e.total;
    filas.push({ nombre: e.nombre.toUpperCase(), codigo: e.codigo, alumnos: al, unidades: uu, ...(sx && partida && elegidas.length === 1 ? { sexo: sx } : {}) });
  }
  const sig = Math.max(0, ...(etq.espCajas || []).filter(c => c.proveedor_id === espqCajaProv().id).map(c => c.numero)) + 1;
  return { numero: sig, unidades: u, bolsas: ids.length, escuelas: filas, alumnos: ids };
}
// La hoja (carta acostada, 150 dpi = 1650 × 1275), mismo diseño que las cajas normales.
// Todo el texto parejo: cada línea se achica sola si no cabe.
function espqCajaPng(d, p) {
  const DPI = 150, mm = v => v * DPI / 25.4, pt = v => v * DPI / 72;
  const cv = document.createElement('canvas'); cv.width = 1650; cv.height = 1275;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
  const X = mm(10), Y = mm(10), W = mm(259), H = mm(195), B = mm(2.2), ancho = W - 2 * B - mm(12);
  g.fillRect(X, Y, W, B); g.fillRect(X, Y + H - B, W, B); g.fillRect(X, Y, B, H); g.fillRect(X + W - B, Y, B, H);
  const NEGRA = '"Arial Black", "Arial Bold", Arial, sans-serif', ARIAL = 'Arial, Helvetica, sans-serif';
  const f = (peso, tam, fam) => { g.font = `${peso} ${tam}px ${fam}`; };
  // piezas en una línea, centradas; se achican juntas hasta caber
  const linea = (piezas, y0, alto, alinear) => {
    let k = 1, tot = 0;
    const medir = () => { tot = 0; piezas.forEach((q, i) => { f(q.peso, pt(q.tam) * k, q.fam); q.m = g.measureText(q.t); tot += q.m.width + (i ? pt(14) * k : 0); }); };
    medir();
    for (let n = 0; n < 90 && tot > ancho; n++) { k *= 0.96; medir(); }
    const alta = piezas.reduce((a, q) => q.m.actualBoundingBoxAscent > a.m.actualBoundingBoxAscent ? q : a, piezas[0]);
    const base = y0 + alto / 2 + (alta.m.actualBoundingBoxAscent - alta.m.actualBoundingBoxDescent) / 2;
    let x = alinear === 'der' ? X + W - B - mm(6) - tot : X + (W - tot) / 2;
    piezas.forEach((q, i) => { if (i) x += pt(14) * k; f(q.peso, pt(q.tam) * k, q.fam); g.fillText(q.t, x, base); x += q.m.width; });
  };
  const raya = y => g.fillRect(X + B, y - mm(0.25), W - 2 * B, mm(0.5));
  let y = Y + B;
  const fila = (alto, fn) => { const h = mm(alto); fn(y, h); y += h; raya(y); };
  // v3.113 (Javier, 21-dic): lo que importa es QUÉ ESCUELA va y cuánto por escuela; el total, chico.
  fila(28, (y0, h) => linea([{ t: 'TALLAS ESPECIALES', peso: 900, tam: 80, fam: NEGRA }], y0, h));
  const escs = (d.escuelas || []).filter(e => e.nombre || e.codigo);
  // v3.116 (Javier, 21-dic: «se ve feo»): cada escuela en su renglón como tabla:
  // a la izquierda el nombre (1 o 2 líneas) y su código; a la derecha, en su
  // casilla, el número grande y abajo qué es (BOLSAS / VARONES / NIÑAS) y las unidades.
  const queEs = e => { const n = Number(e.alumnos) === 1;
    return e.sexo === 'H' ? (n ? 'VARÓN' : 'VARONES') : e.sexo === 'M' ? (n ? 'NIÑA' : 'NIÑAS') : (n ? 'BOLSA' : 'BOLSAS'); };
  fila(100, (y0, h) => {
    const n = Math.max(escs.length, 1), rowH = h / n, colW = mm(64);
    const xc = X + W - B - colW, xL = X + B + mm(6), anchoL = xc - mm(6) - xL;
    // partir cada nombre en 1, 2 o 3 renglones, lo que deje la letra más grande,
    // y usar UNA letra para todas las escuelas
    const tMax = n === 1 ? pt(78) : pt(42);
    f(900, 100, NEGRA);
    const partir = (pal, L) => { // reparto parejo de palabras en L renglones (prueba todos los cortes)
      let mejor = null;
      const rec = (desde, quedan, acc) => {
        if (quedan === 1) { const ls = [...acc, pal.slice(desde).join(' ')], w = Math.max(...ls.map(t => g.measureText(t).width));
          if (!mejor || w < mejor.w) mejor = { ls, w }; return; }
        for (let k = desde + 1; k <= pal.length - quedan + 1; k++) rec(k, quedan - 1, [...acc, pal.slice(desde, k).join(' ')]);
      };
      rec(0, L, []); return mejor;
    };
    const partes = escs.map(e => {
      const pal = String(e.nombre || '').split(/\s+/).filter(Boolean);
      let mejor = null;
      for (let L = 1; L <= Math.min(3, pal.length || 1); L++) {
        const m = partir(pal.length ? pal : [''], L);
        const t = Math.min(tMax, anchoL / (m.w / 100 || 1), rowH * 0.86 / (L * 1.12 + 0.8));
        if (!mejor || t > mejor.t * 1.25) mejor = { t, ls: m.ls };
      }
      return mejor;
    });
    const tam = Math.min(...partes.map(q => q.t));
    partes.forEach((q, k) => { partes[k] = q.ls; });
    const tCod = Math.max(tam * 0.5, pt(16));
    g.fillRect(xc - mm(0.2), y0, mm(0.4), h);
    escs.forEach((e, k) => {
      const yt = y0 + rowH * k;
      if (k) g.fillRect(X + B, yt - mm(0.2), W - 2 * B, mm(0.4));
      // izquierda: nombre + código, centrados en el alto del renglón
      const ls = partes[k], altoB = ls.length * tam * 1.12 + tCod * 1.5;
      let yb = yt + (rowH - altoB) / 2;
      f(900, tam, NEGRA);
      ls.forEach(t => { yb += tam * 1.12; g.fillText(t, xL, yb - tam * 0.18); });
      f(700, tCod, ARIAL); g.fillText(e.codigo ? `C.E. ${e.codigo}` : '', xL, yb + tCod * 1.3);
      // derecha: número grande, qué es y unidades
      const cx = xc + colW / 2, tNum = Math.min(rowH * 0.46, pt(120)), tQ = Math.min(tNum * 0.3, pt(30)), tU = tQ * 0.72;
      const altoD = tNum * 0.95 + tQ * 1.3 + tU * 1.3;
      let yd = yt + (rowH - altoD) / 2 + tNum * 0.95;
      const centro = (t, peso, tm, fam, yy) => { f(peso, tm, fam); let w = g.measureText(t).width;
        if (w > colW - mm(6)) { tm *= (colW - mm(6)) / w; f(peso, tm, fam); w = g.measureText(t).width; } g.fillText(t, cx - w / 2, yy); };
      centro(String(e.alumnos || 0), 900, tNum, NEGRA, yd);
      yd += tQ * 1.3; centro(queEs(e), 900, tQ, NEGRA, yd);
      yd += tU * 1.3; centro(`${e.unidades || 0} UNIDADES`, 700, tU, ARIAL, yd);
    });
  });
  fila(20, (y0, h) => linea([{ t: etqCajaNombre(p), peso: 700, tam: 36, fam: ARIAL }], y0, h));
  fila(24, (y0, h) => linea([{ t: 'CÓDIGO PROVEEDOR', peso: 700, tam: 15, fam: ARIAL }, { t: p.codigo_mined || '', peso: 900, tam: 72, fam: NEGRA }], y0, h));
  // pie: número de caja a la izquierda; el total, chico a la derecha
  { const yb = y + (Y + H - B - y) / 2 + pt(10);
    f(900, pt(28), NEGRA); g.fillText(`CAJA ${d.numero}`, X + B + mm(6), yb);
    const t = `TOTAL ${d.bolsas || 0} ${Number(d.bolsas) === 1 ? 'BOLSA' : 'BOLSAS'} · ${d.unidades || 0} UNIDADES`;
    f(700, pt(18), ARIAL); g.fillText(t, X + W - B - mm(6) - g.measureText(t).width, yb); }
  return cv;
}
function espqCajaAbrir() {
  if (document.querySelector('.espq-caja-dlg')) return;
  const p = espqCajaProv();
  if (!p.id) return;
  const escs = espqCajaEscuelas();
  // v3.112 (Javier, 21-dic: «que ya venga precargada la idea que tenemos»): la caja viene armada sola.
  const marcadas = espqCajaIdea(escs);
  let d = espqCajaProponer(escs, marcadas), ocupado = false, tocado = false, verMas = false, verHechas = false;
  const ov = document.createElement('div');
  ov.className = 'dlg-app-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  const hechas = () => (etq.espCajas || []).filter(c => c.proveedor_id === p.id);
  const num = v => Math.max(0, parseInt(v, 10) || 0);
  // v3.112 (Javier, 21-dic: «la hoja de la caja de especiales la quiero más simple»):
  // escuelas, la hoja y UN botón. Cambiar datos y las cajas ya sacadas van plegados.
  const pintar = () => {
    const lib = escs.reduce((s, e) => s + e.libres.length, 0), hh = hechas();
    ov.innerHTML = `<div class="dlg-app etq-ct espq-dlg espq-caja-dlg">
      <button type="button" class="etq-ct-x" aria-label="Cerrar">✕</button>
      <div class="dlg-app-tit">Caja de especiales · ${etqEsc(ETQ_EMPRESA[p.codigo] || p.codigo)}</div>
      <div class="espq-cj-escs">${escs.map(e => `<label><input type="checkbox" data-e="${etqEsc(e.id)}"${marcadas.has(e.id) ? ' checked' : ''}>
        <span>${etqEsc(e.nombre)}</span><b>${etqNum(e.libres.length)}</b></label>`).join('') || '<div class="etq-nota">Esta lista no tiene alumnos.</div>'}</div>
      ${!lib ? '<div class="etq-aviso">Todavía no hay bolsas completas sin caja.</div>' : ''}
      ${d.escuelas.length ? '' : '<div class="etq-nota espq-cj-ayuda">Marque la escuela o las escuelas que van en esta caja.</div>'}
      <div class="espq-cj-vista"></div>
      ${d.unidades > ESPQ_CAJA_MAX ? `<div class="etq-aviso">Pasa de ${ESPQ_CAJA_MAX} unidades por caja.</div>` : ''}
      ${d.escuelas.length ? `<div class="dlg-app-botones espq-dlg-bot">
        <button type="button" class="btn btn-primary dlg-app-btn" data-a="kyocera" ${ocupado ? 'disabled' : ''}>${ocupado ? 'Mandando…' : `Sacar caja ${d.numero} en la Kyocera`}</button>
      </div>
      <details class="espq-cj-mas"${verMas ? ' open' : ''}><summary>Cambiar datos o imprimir aquí</summary>
        <div class="espq-cj-campos">
          <label>Caja n.º<input type="number" min="1" max="999" inputmode="numeric" data-c="numero" value="${d.numero}"></label>
          <label>Unidades<input type="number" min="0" inputmode="numeric" data-c="unidades" value="${d.unidades}"></label>
          <label>Bolsas<input type="number" min="0" inputmode="numeric" data-c="bolsas" value="${d.bolsas}"></label>
        </div>
        <div class="espq-cj-filas">${d.escuelas.map((e, i) => `<div class="espq-cj-fila">
          <input type="text" data-f="${i}" data-k="nombre" value="${etqEsc(e.nombre)}" aria-label="Escuela">
          <input type="text" data-f="${i}" data-k="codigo" value="${etqEsc(e.codigo)}" aria-label="Código" inputmode="numeric">
          <input type="number" data-f="${i}" data-k="alumnos" value="${e.alumnos}" aria-label="Alumnos" min="0">
          <input type="number" data-f="${i}" data-k="unidades" value="${e.unidades}" aria-label="Unidades" min="0">
        </div>`).join('')}<div class="espq-cj-pie"><span>Escuela</span><span>Código</span><span>Alumnos</span><span>Unid.</span></div></div>
        <button type="button" class="btn btn-ghost dlg-app-btn" data-a="aqui" ${ocupado ? 'disabled' : ''}>Imprimir en este aparato</button>
      </details>` : ''}
      ${hh.length ? `<details class="espq-cj-mas espq-cj-hechas"${verHechas ? ' open' : ''}><summary>Cajas ya sacadas: ${etqNum(hh.length)}</summary>${hh.map(c => {
        const dd = c.detalle || {};
        return `<div class="espq-cj-hecha"><span><b>Caja ${c.numero}</b> · ${etqNum(dd.unidades)} u. · ${etqEsc((dd.escuelas || []).map(x => x.nombre).join(', '))}</span>
          <button type="button" data-a="otra" data-id="${c.id}">Otra vez</button><button type="button" data-a="borrar" data-id="${c.id}" data-n="${c.numero}">Borrar</button></div>`; }).join('')}</details>` : ''}
    </div>`;
    const vista = ov.querySelector('.espq-cj-vista');
    if (d.escuelas.length) { const cv = espqCajaPng(d, p); cv.className = 'espq-cj-canvas'; vista.appendChild(cv); }
  };
  const repintarVista = () => {
    const vista = ov.querySelector('.espq-cj-vista');
    if (!vista) return;
    vista.innerHTML = '';
    if (d.escuelas.length) { const cv = espqCajaPng(d, p); cv.className = 'espq-cj-canvas'; vista.appendChild(cv); }
  };
  const cerrar = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); etqRender(); };
  function onKey(e) { if (e.key === 'Escape' && !ocupado) { e.preventDefault(); e.stopPropagation(); cerrar(); } }
  const anotar = async () => {
    const r = await supaFetch('rpc/especial_caja_sacar', 'POST', {
      p_temporada: etq.temporadaId, p_proveedor: p.id, p_numero: d.numero || null,
      p_detalle: { unidades: d.unidades, bolsas: d.bolsas, escuelas: d.escuelas }, p_alumnos: d.alumnos, p_piezas: d.unidades });
    await espqCajasCargar(etq.temporadaId);
    return r;
  };
  const kyocera = async (caja, det) => {
    if (!await etqKyoRevisar()) throw new Error(etqKyoTexto().txt + ' Encienda la Kyocera y use «Otra vez».');
    await supaFetch('caja_trabajo', 'POST', { especial_caja_id: caja.id, nombre: `Caja ${det.numero} tallas especiales`,
      png: espqCajaPng(det, p).toDataURL('image/png').split(',')[1] });
    etqTimbrar('hoja de caja', true);
    showToast(`Caja ${det.numero} mandada a la Kyocera`, 'success', 6000);
  };
  const aqui = det => {
    const w = window.open('', '_blank');
    if (!w) { showToast('El navegador bloqueó la ventana de impresión: permita ventanas emergentes para esta página', 'warn', 8000); return; }
    const src = espqCajaPng(det, p).toDataURL('image/png');
    w.document.write(`<!doctype html><title>Caja ${det.numero} tallas especiales</title><style>@page{size:letter landscape;margin:0}body{margin:0}img{width:279.4mm;height:215.9mm;display:block}</style><img src="${src}">`);
    w.document.close(); w.focus();
    setTimeout(() => { try { w.print(); } catch (_) { /* a mano */ } }, 600);
  };
  ov.addEventListener('toggle', ev => {
    if (ev.target.classList.contains('espq-cj-hechas')) verHechas = ev.target.open;
    else if (ev.target.classList.contains('espq-cj-mas')) verMas = ev.target.open;
  }, true);
  ov.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.e != null) {
      t.checked ? marcadas.add(t.dataset.e) : marcadas.delete(t.dataset.e);
      d = espqCajaProponer(escs, marcadas); tocado = false; pintar();
    }
  });
  ov.addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.c) d[t.dataset.c] = num(t.value);
    else if (t.dataset.f != null) {
      const e = d.escuelas[Number(t.dataset.f)];
      e[t.dataset.k] = t.dataset.k === 'alumnos' || t.dataset.k === 'unidades' ? num(t.value) : t.value;
      if (t.dataset.k === 'unidades') d.unidades = d.escuelas.reduce((s, x) => s + num(x.unidades), 0);
      if (t.dataset.k === 'alumnos') d.bolsas = d.escuelas.reduce((s, x) => s + num(x.alumnos), 0);
      const u = ov.querySelector('[data-c="unidades"]'), b = ov.querySelector('[data-c="bolsas"]');
      if (u) u.value = d.unidades; if (b) b.value = d.bolsas;
    }
    tocado = true;
    repintarVista();
  });
  ov.addEventListener('click', async ev => {
    const b = ev.target.closest('button');
    if (!b || ocupado) return;
    if (b.classList.contains('etq-ct-x')) return cerrar();
    const a = b.dataset.a;
    if (a === 'kyocera' || a === 'aqui') {
      ocupado = true; pintar();
      let caja = null;
      try { caja = await anotar(); showToast(`Caja ${caja.numero} anotada`, 'success'); }
      catch (e) { showToast('No se anotó la caja: ' + e.message, 'error', 9000); ocupado = false; pintar(); return; }
      const det = { ...d, numero: caja.numero };
      if (a === 'aqui') aqui(det);
      else { try { await kyocera(caja, det); } catch (e) { showToast('La caja quedó anotada pero no se mandó: ' + e.message, 'error', 10000); } }
      ocupado = false;
      const nuevas = espqCajaEscuelas(); escs.length = 0; escs.push(...nuevas);
      marcadas.clear(); espqCajaIdea(escs).forEach(k => marcadas.add(k));
      d = espqCajaProponer(escs, marcadas); pintar();
      return;
    }
    const c = (etq.espCajas || []).find(x => x.id === b.dataset.id);
    if (a === 'otra' && c) {
      ocupado = true; pintar();
      try { await supaFetch('rpc/especial_caja_reimprimir', 'POST', { p_id: c.id }); await kyocera(c, { ...c.detalle, numero: c.numero }); }
      catch (e) { showToast('No se pudo: ' + e.message, 'error', 9000); }
      ocupado = false; pintar();
    }
    if (a === 'borrar' && c) {
      if (!confirm(`¿Borrar la caja ${c.numero}? Sus alumnos quedan libres para otra caja.`)) return;
      ocupado = true; pintar();
      try { await supaFetch('rpc/especial_caja_borrar', 'POST', { p_id: c.id }); await espqCajasCargar(etq.temporadaId); showToast(`Caja ${c.numero} borrada`, 'success'); }
      catch (e) { showToast('No se borró: ' + e.message, 'error'); }
      ocupado = false;
      const nuevas = espqCajaEscuelas(); escs.length = 0; escs.push(...nuevas);
      if (!tocado) d = espqCajaProponer(escs, marcadas);
      pintar();
    }
  });
  document.addEventListener('keydown', onKey, true);
  pintar();
  document.body.appendChild(ov);
}
