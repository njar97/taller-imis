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
  // v3.83: de dónde salió cada prenda de los que ya se imprimieron.
  supaFetch('talla_especial_salida', 'GET', null, '?anulado=eq.false&select=id,talla_especial_id,cod_prenda,talla_2026,cantidad,origen,talla_key')
    .then(r => { etq.espSal = r || []; if (etq.verEsp) etqRender(); }).catch(() => {});
  try {
    return await supaFetch('talla_especial', 'GET', null, `?temporada_id=eq.${temporadaId}&estado=neq.excluido` +
      '&select=id,empresa,grado,nie,nombre,talla,cintura,cadera,largo_abajo,pecho,largo_arriba,etiqueta_impresa_en,escuela:escuela_id(codigo_cde,nombre)&order=nombre&limit=500');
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
  if (!(etq.esp || []).length) return '';
  const pend = espqPend(), plan = espqPlanTodo();
  const ya = (etq.esp || []).filter(r => !r.etiqueta_impresa_en && (plan.get(r.id) || {}).estado === 'ya').length;
  return `<div class="espq-tabs" role="group" aria-label="Qué se va a empacar">
      <button type="button" class="espq-tab${etq.verEsp ? '' : ' sel'}" aria-pressed="${!etq.verEsp}" onclick="espqCerrar()"><strong>Bolsas normales</strong><small>2 prendas por bolsa</small></button>
      <button type="button" class="espq-tab esp${etq.verEsp ? ' sel' : ''}" aria-pressed="${!!etq.verEsp}" onclick="espqAbrir()"><strong>Tallas especiales</strong><small>${pend ? `faltan ${etqNum(pend)} alumnos · ${etqNum(ya)} ${ya === 1 ? 'listo' : 'listos'}` : '✔ ya salieron todas'}</small></button>
    </div>`;
}
// Cambiar de empresa sin salir de las especiales.
function espqEmpresa(id) { etqElegirEmpresa(id); espqAbrir(); }
function espqSePuede(r) { return espqTallas(r.talla).length > 0; }
function espqDatos(r) {
  const p = etqProv() || {}, e = r.escuela || {};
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
function espqCod(prenda, grado) {
  const g = String(grado || ''), bach = /año/i.test(g), parv = /parv/i.test(g);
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
      const s = n != null ? saldo.get(`${cod}|T${n}`) : null;
      let dest;
      if (!faltan) dest = 'ya';
      else if (s) {
        if (s.libre >= faltan) { s.libre -= faltan; dest = 'ya'; }
        else if (s.libre + s.proc >= faltan) { s.proc -= faltan - s.libre; s.libre = 0; dest = 'prod'; }
        else dest = 'cortar';
      } else dest = n != null && n <= 30 ? 'vieja' : 'aparte';   // v3.84: el taller tiene tallas hasta la 30
      let viejos = [];
      if (faltan && (dest === 'vieja' || dest === 'cortar')) {
        const lgo = ['P', 'PB', 'F', 'FB', 'FCE', 'S'].includes(cod) ? r.largo_abajo : null;
        // si no hay esa talla, la vecina del taller (17 por 18, 19 por 20…): igual se mide
        let v = espqViejo(cod, n, lgo);
        if (!v.length) v = espqViejo(cod, n - 1, lgo).concat(espqViejo(cod, n + 1, lgo)).slice(0, 3);
        if (v.length) { dest = 'vieja'; viejos = v; }
        // v3.86 (Javier): si no sale en el conteo, igual buscarla: puede que no se haya contado. Si no aparece, se corta.
      }
      return { nombre, que: ESPQ_NOMBRE[cod] || t.prenda.toLowerCase(), num: n != null ? String(n) : '', dest, cod, talla: n != null ? `T${n}` : null, viejos, hechas, faltan, anotada: !faltan };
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
async function espqMarcar(id, cod, n) {
  if (etq.ocupado) return;
  const r = (etq.esp || []).find(x => x.id === id);
  if (!r || espqEnBolsa(id, cod) === n) return;
  etq.ocupado = true; etqRender();
  try {
    const viejas = (etq.espSal || []).filter(x => x.talla_especial_id === id && x.cod_prenda === cod);
    if (viejas.length) {
      await supaFetch('talla_especial_salida', 'PATCH', { anulado: true, anulado_en: new Date().toISOString(), nota: 'Se cambió la cuenta de la bolsa' },
        `?id=in.(${viejas.map(x => x.id).join(',')})`);
      etq.espSal = etq.espSal.filter(x => !viejas.includes(x));
      // lo que se devolvió vuelve a contar en bodega: se recalcula con datos frescos
      etq.espPlan = await supaFetch('vw_plan_produccion', 'GET', null, '?select=cod_prenda,talla_2026,bodega_libre,en_proceso').catch(() => etq.espPlan);
    }
    const x = ((espqPlanTodo().get(id) || {}).prendas || []).find(p => p.cod === cod);
    if (n > 0 && x) {
      await supaFetch('talla_especial_salida', 'POST', { talla_especial_id: id, cod_prenda: cod, talla_2026: x.talla, cantidad: n,
        origen: ESPQ_ORIGEN[x.dest] || 'aparte', talla_key: x.dest === 'vieja' ? espqCodElegido(id, x) : null,
        usuario: (typeof supaSession !== 'undefined' && supaSession && supaSession.user) ? supaSession.user.email : null });
    }
    const falta = ESPQ_CANT - n;
    showToast(`${r.nombre}: ${n} de ${ESPQ_CANT} ${x ? (ESPQ_PLURAL[cod] || x.que) : ''} en la bolsa${falta ? ` · falta${falta === 1 ? '' : 'n'} ${falta}` : ' ✔'}`, falta ? 'info' : 'success', 5000);
  } catch (e) {
    showToast('No se anotó: ' + e.message, 'error', 10000);
  } finally {
    etq.esp = await espqCargar(etq.temporadaId);
    etq.espSal = await supaFetch('talla_especial_salida', 'GET', null, '?anulado=eq.false&select=id,talla_especial_id,cod_prenda,talla_2026,cantidad,origen,talla_key').catch(() => etq.espSal);
    etq.ocupado = false; etqRender();
  }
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
function espqQueHacer(x) {
  if (x.anotada) return 'Ya está en la bolsa';
  if (x.dest === 'ya') return 'Agarrar de bodega';
  if (x.dest === 'prod') return 'Esperar: viene en producción';
  if (x.dest === 'cortar') return 'No hay: cortar talla ' + x.num;
  if (x.dest === 'aparte') return 'Hacer a la medida';
  if (!(x.viejos || []).length) return 'Buscar en lo viejo; si no hay, cortar';
  return 'Buscar en lo viejo: ' + x.viejos.map(v => `${v.cod === 'B' ? 'blusa ' : ''}talla ${v.talla}${v.largo ? ` largo ${v.largo}` : ''} (hay ${v.cant})`).join(' · ');
}
// v3.91 (Javier: «que las especiales sigan la lógica de las etiquetas normales»): lo que sale de lo viejo
// se descuenta del código que agarró Nelson (si no estaba contado, entra como encontrado); lo de plancha
// entra a bodega y baja de producción. Lo hace la base al anotar la salida.
function espqCodElegido(id, x) {
  const k = `${id}|${x.cod}`;
  if (etq.espCod && k in etq.espCod) return etq.espCod[k] || null;
  return (x.viejos && x.viejos[0]) ? x.viejos[0].key : null;
}
function espqElegirCod(id, cod, key) {
  etq.espCod = etq.espCod || {};
  etq.espCod[`${id}|${cod}`] = key;
  etqRender();
}
function espqCodHtml(r, x) {
  if (x.anotada || x.hechas || x.dest !== 'vieja' || !(x.viejos || []).length) return '';
  const el = espqCodElegido(r.id, x);
  const chip = (key, txt) => `<button type="button" class="etq-chip${el === key ? ' sel' : ''}" aria-pressed="${el === key}" onclick="event.stopPropagation();espqElegirCod('${r.id}','${x.cod}',${key ? `'${etqEsc(key)}'` : 'null'})">${txt}</button>`;
  return `<span class="espq-cual"><small>¿Cuál agarró? (se descuenta de ese)</small>
    ${x.viejos.map(v => chip(v.key, `${v.cod === 'B' ? 'blusa ' : ''}${v.talla}${v.largo ? ` largo ${v.largo}` : ''} <i>hay ${v.cant}</i>`)).join('')}
    ${chip(null, 'Otro')}</span>`;
}
// Lo que ya salió para tallas especiales, por prenda, talla y de dónde (para separarlo del conteo).
const ESPQ_ORIGEN_TXT = { bodega: 'bodega', produccion: 'plancha', vieja: 'año pasado', aparte: 'aparte' };
function espqSalidasHtml() {
  const sal = etq.espSal || [];
  if (!sal.length) return '';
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
  return `<details class="espq-salidas"><summary>Ya salieron para especiales: <b>${etqNum(total)}</b> prendas (ver por talla)</summary>
    <table><thead><tr><th>Prenda</th><th>Talla</th><th>De</th><th>Piezas</th></tr></thead><tbody>${filas}</tbody></table></details>`;
}
function espqBolsaHtml(r, x) {
  if (!x.cod) return '';
  const b = n => `<button type="button" class="${x.hechas === n ? 'sel' : ''}${n === ESPQ_CANT ? ' todo' : ''}" aria-pressed="${x.hechas === n}" ${etq.ocupado ? 'disabled' : ''} onclick="event.stopPropagation();espqMarcar('${r.id}','${x.cod}',${n})">${n === 0 ? 'Ninguna' : n === ESPQ_CANT ? `Las ${n} ✔` : `Solo ${n}`}</button>`;
  return `<span class="espq-bolsa" role="group" aria-label="Cuántas ya están en la bolsa"><small>¿Cuántas ya están en la bolsa?</small>${[0, 1, 2].map(b).join('')}</span>`;
}
// Lo que le falta a la bolsa de un alumno, corto: «2 pantalones azules 18 · 1 camisa blanca 16».
function espqFaltaTxt(pl) {
  return (pl.prendas || []).filter(x => x.faltan).map(x => `${x.faltan} ${x.que}${x.num ? ' ' + x.num : ''}`).join(' · ');
}
// Todo lo que falta meter en bolsa en esta empresa, por prenda y talla, con los nombres.
function espqPendientesHtml(lista, plan) {
  const g = new Map();
  for (const r of lista) for (const x of (plan.get(r.id) || { prendas: [] }).prendas) {
    if (!x.faltan) continue;
    const k = `${x.que}|${x.num || 'a medida'}`;
    if (!g.has(k)) g.set(k, { n: 0, quien: [] });
    g.get(k).n += x.faltan; g.get(k).quien.push(r.nombre);
  }
  if (!g.size) return '';
  const total = [...g.values()].reduce((a, v) => a + v.n, 0);
  const filas = [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })).map(([k, v]) => {
    const [que, t] = k.split('|');
    return `<tr><td>${etqEsc(que)}</td><td>${etqEsc(t)}</td><td><b>${etqNum(v.n)}</b></td><td><small>${v.quien.map(etqEsc).join(' · ')}</small></td></tr>`;
  }).join('');
  return `<details class="espq-salidas espq-pend"><summary>Falta meter en bolsa: <b>${etqNum(total)}</b> prendas (ver cuáles)</summary>
    <table><thead><tr><th>Prenda</th><th>Talla</th><th>Faltan</th><th>De quién</th></tr></thead><tbody>${filas}</tbody></table></details>`;
}
function espqFichaHtml(r, pl) {
  const prendas = pl.prendas.map(x => {
    const med = espqMedidasDe(r, x.cod);
    return `<div class="espq-prenda ${x.anotada ? 'lista' : x.dest}">
        <span class="espq-num${x.num ? '' : ' medida'}">${x.num ? `<small>talla</small>${etqEsc(x.num)}` : 'A la medida'}</span>
        <span class="espq-info"><strong>${ESPQ_CANT} ${etqEsc(ESPQ_PLURAL[x.cod] || x.que)}</strong>
          <em>${etqEsc(espqQueHacer(x))}</em>
          ${espqCodHtml(r, x)}
          ${espqBolsaHtml(r, x)}
          ${med.length ? `<span class="espq-med">${med.map(m => `<span>${m[0]} <b>${etqEsc(m[1])}</b></span>`).join('')}</span>`
            : x.num ? '<small>Sin medidas: va por talla</small>' : '<small>Faltan las medidas</small>'}
        </span>
      </div>`;
  }).join('');
  const pu = espqPuede();
  const boton = !espqSePuede(r) ? '<div class="etq-aviso">Falta la talla: todavía no se imprime.</div>'
    : `<button type="button" class="etq-btn-imprimir" onclick="espqImprimir(['${r.id}'])" ${etq.ocupado || !pu.ok ? 'disabled' : ''}>
        ${etqIco('imprimir')}<strong>${etq.ocupado ? 'Mandando…' : r.etiqueta_impresa_en ? 'Imprimir otra vez' : 'Imprimir etiqueta'}</strong></button>
       ${pu.ok ? '' : `<div class="espq-motivo">${etqEsc(pu.motivo)}</div>`}`;
  return `<div class="espq-ficha" id="espq-ficha">${prendas}${boton}
    <button type="button" class="espq-corregir" onclick="espqCorregir('${r.id}')">Corregir talla o medidas</button></div>`;
}
// v3.93: una sola entrada a la vista (Empaque). Corregir la talla lleva a la lista de Contratos, ya buscando al alumno.
function espqCorregir(id) {
  const r = (etq.esp || []).find(x => x.id === id);
  if (r) window._espBusca = r.nombre || '';
  document.body.classList.remove('modo-paso');
  espIr(etq.emp);
}
// ── Pantalla ─────────────────────────────────────────────────────────────
function espqAbrir() { etq.verEsp = true; etq.espSel = null; etq.sel = null; etqRender(); window.scrollTo(0, 0); }
function espqCerrar() { etq.verEsp = false; etqRender(); window.scrollTo(0, 0); }

function espqHtml() {
  const p = etqProv() || {};
  const lista = espqDe();
  const hechas = lista.filter(r => r.etiqueta_impresa_en).length;
  const plan = espqPlanTodo();
  const listo = r => (plan.get(r.id) || {}).estado === 'ya';
  const faltan = lista.filter(r => !r.etiqueta_impresa_en && espqSePuede(r) && listo(r));
  const cuenta = e => lista.filter(r => !(plan.get(r.id) || {}).hechas && (plan.get(r.id) || {}).estado === e).length;
  const completas = lista.filter(r => (plan.get(r.id) || {}).estado === 'completo').length;
  const medias = lista.filter(r => (plan.get(r.id) || {}).hechas && (plan.get(r.id) || {}).estado !== 'completo').length;
  const sinTalla = lista.filter(r => !espqSePuede(r)).length;
  const pu = espqPuede();
  const imprimir = !faltan.length
    ? `<div class="espq-plan">Toque un nombre: ahí sale qué agarrar, qué medir y el botón de imprimir.</div>`
    : !pu.ok ? `<div class="alert alert-info" style="margin:8px 0">${etqEsc(pu.motivo)}</div>`
    : `<button type="button" class="etq-btn-imprimir" onclick="espqImprimir()" ${etq.ocupado ? 'disabled' : ''}>
        ${etqIco('imprimir')}<strong>${etq.ocupado ? 'Mandando…' : `Imprimir los ${etqNum(faltan.length)} listos para empacar`}</strong><small>rollo de 102 × 50 mm · solo los que tienen todo en bodega · después se marca cada prenda al meterla</small>
      </button>`;
  const porEscuela = new Map();
  for (const r of lista) {
    const k = (r.escuela || {}).nombre || 'Sin escuela';
    if (!porEscuela.has(k)) porEscuela.set(k, []);
    porEscuela.get(k).push(r);
  }
  const grupos = [...porEscuela.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([esc, als]) => `
    <div class="espq-esc">${etqEsc(esc)} <small>${etqNum(als.length)}</small></div>
    ${als.map(r => {
      const pl = plan.get(r.id) || { prendas: [], estado: 'sin' }, sel = etq.espSel === r.id;
      return `<button type="button" class="espq-al${sel ? ' sel' : ''}" aria-expanded="${sel}" onclick="espqUna('${r.id}')">
        <span><strong>${etqEsc(r.nombre)}</strong><small>${etqEsc(r.grado || '')} · ${etqEsc(r.talla || 'sin talla')}${r.etiqueta_impresa_en ? ' · etiqueta impresa' : ''}</small>${pl.hechas && pl.estado !== 'completo' ? `<small class="espq-falta-txt">Falta: ${etqEsc(espqFaltaTxt(pl))}</small>` : ''}</span>
        <span class="${pl.estado === 'completo' ? 'ok' : 'falta'} espq-est-${pl.hechas ? 'medias' : pl.estado}">${pl.estado === 'completo' ? ESPQ_EST.completo : pl.hechas ? `En bolsa ${pl.hechas} de ${pl.total}` : ESPQ_EST[pl.estado] || 'falta'}</span>
      </button>${sel ? espqFichaHtml(r, pl) : ''}`;
    }).join('')}`).join('');
  const empresas = etq.provs.map(x => { const n = espqPend(ETQ_EMPRESA[x.codigo]);
    return `<button type="button" class="${x.id === etq.emp ? 'activa' : ''}" aria-pressed="${x.id === etq.emp}" onclick="espqEmpresa('${x.id}')">${etqEsc(ETQ_EMPRESA[x.codigo] || x.codigo)}${n ? ` · ${etqNum(n)}` : ' ✔'}</button>`; }).join('');
  return `
    ${espqPestanasHtml()}
    <div class="etq-top">
      <strong>Tallas especiales</strong>
      <span class="etq-seg" role="group" aria-label="Proveedor">${empresas}</span>
    </div>
    <div class="etq-linea"><span><strong>${etqNum(hechas)}</strong> de ${etqNum(lista.length)} etiquetas · faltan <strong class="falta">${etqNum(lista.length - hechas)}</strong>${sinTalla ? ` · ${etqNum(sinTalla)} sin talla` : ''}</span>
      <span class="etq-barra"><i style="width:${lista.length ? hechas * 100 / lista.length : 0}%"></i></span></div>
    <div class="espq-plan espq-bolsas"><strong>Bolsas:</strong> completas <b class="ok">${etqNum(completas)}</b> · a medias <b class="falta">${etqNum(medias)}</b> · sin empezar <b>${etqNum(lista.length - completas - medias)}</b></div>
    ${espqPendientesHtml(lista, plan)}
    <div class="espq-plan"><strong>Sin empezar:</strong> empacar ya <b>${etqNum(cuenta('ya'))}</b> · esperan producción <b>${etqNum(cuenta('prod'))}</b> · buscar y medir <b>${etqNum(cuenta('buscar'))}</b> · falta cortar <b>${etqNum(cuenta('cortar'))}</b> · a la medida <b>${etqNum(cuenta('aparte'))}</b></div>
    ${espqSalidasHtml()}
    <div id="etq-foco" class="etq-foco-caja"></div>
    ${imprimir}
    ${grupos}`;
}
// ── Imprimir ─────────────────────────────────────────────────────────────
// Tocar a un alumno: abre (o cierra) su ficha. El botón de imprimir está adentro.
function espqUna(id) {
  etq.espSel = etq.espSel === id ? null : id;
  etqRender();
  const f = document.getElementById('espq-ficha');
  if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
  if (!(await confirmar(`${que}\n\n¿Ya está puesto el rollo grande (102 × 50 mm) en la impresora del taller?`))) return;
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
