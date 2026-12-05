// ══════════════════════════════════════════════════════════════════════
// ETIQUETAS DE TALLAS ESPECIALES (v3.71) — Brother TD-4210D, rollo GRANDE
// de 102 × 50 mm. Una etiqueta por alumno: en la bolsa van sus DOS uniformes
// completos (Javier, 4-dic-2026). Lleva los datos del formato del MINED:
// nombre, NIE, grado, código y nombre del centro, talla y cantidad de
// blusa/camisa, falda y pantalón, y el código de proveedor.
// El dibujo mide 788 × 351 puntos (203 dpi): el área que imprime ese rollo.
// El ayudante (v9) elige el papel por el tamaño de la imagen.
// ══════════════════════════════════════════════════════════════════════

const ESPQ_W = 788, ESPQ_H = 351;
const ESPQ_CANT = 2;            // dos uniformes completos por alumno
const ESPQ_AYUDANTE_MIN = 9;    // versión del ayudante que ya sabe el rollo grande

// «C16 / P a medida» → { camisa: '16', falda: '', pantalon: 'A MEDIDA' }
function espqTallas(txt) {
  const r = { camisa: '', falda: '', pantalon: '' };
  for (const parte of String(txt || '').split('/')) {
    const m = /^\s*(short|[CBPF])\s*(.*?)\s*$/i.exec(parte);
    if (!m) continue;
    const cual = m[1].toUpperCase(), val = m[2].toUpperCase();
    if (cual === 'C' || cual === 'B') r.camisa = val;
    else if (cual === 'F') r.falda = val;
    else if (cual === 'P') r.pantalon = val;
    else r.pantalon = 'SHORT ' + val;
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

// d = { nombre, nie, grado, codigoCe, centro, camisa, falda, pantalon, codigo }
function espqDibujar(d) {
  const cv = document.createElement('canvas');
  cv.width = ESPQ_W; cv.height = ESPQ_H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, ESPQ_W, ESPQ_H);
  g.fillStyle = '#000'; g.strokeStyle = '#000';
  const X0 = 3, Y0 = 3, X1 = ESPQ_W - 3, Y1 = ESPQ_H - 3;
  const XM = 474;                 // división: datos del alumno | tabla de prendas
  const XE = 136;                 // fin de la columna de rótulos
  const raya = (x0, y0, x1, y1, w = 2) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  g.lineWidth = 3; g.strokeRect(X0 + 0.5, Y0 + 0.5, X1 - X0 - 1, Y1 - Y0 - 1);
  raya(XM, Y0, XM, Y1, 3); raya(XE, Y0, XE, Y1);

  // Texto centrado en alto dentro de una celda, en uno o varios renglones.
  const celda = (txt, x, y, w, h, tam, opt = {}) => {
    const r = espqRenglones(g, txt, tam, w - 12, opt.lineas || 1, opt.minimo || 12);
    g.font = etqFuente(r.tam, opt.fino ? false : true);
    const alto = Math.round(r.tam * 1.12), total = alto * r.lineas.length;
    let yy = y + (h - total) / 2;
    for (const l of r.lineas) {
      const ancho = g.measureText(l).width;
      const xx = opt.centro ? x + (w - ancho) / 2 : x + 7;
      g.textBaseline = 'alphabetic';
      g.fillText(l, Math.round(xx), Math.round(yy + etqSube(r.tam)));
      yy += alto;
    }
  };

  // Izquierda: los datos del alumno, en el orden del formato.
  const filas = [
    ['Nombre del estudiante:', d.nombre, 76, 27, 2],
    ['NIE:', d.nie, 44, 28, 1],
    ['Grado y Sección:', d.grado, 44, 24, 1],
    ['Código del C.E:', d.codigoCe, 44, 28, 1],
    ['Centro Educativo:', d.centro, 90, 21, 3],
    ['Código Proveedor:', d.codigo, 0, 28, 1],
  ];
  let y = Y0;
  filas.forEach(([rotulo, valor, alto, tam, lineas], i) => {
    const h = alto || (Y1 - y);
    celda(rotulo, X0, y, XE - X0, h, 17, { lineas: 2, centro: true, minimo: 13 });
    celda(String(valor || '').toUpperCase(), XE, y, XM - XE, h, tam, { lineas });
    y += h;
    if (i < filas.length - 1) raya(X0, y, XM, y);
  });

  // Derecha: descripción, talla y cantidad.
  const XT = XM + 126, XC = XT + 108;      // columnas TALLA y CANTIDAD
  const HC = 46, HF = (Y1 - Y0 - HC) / 3;
  raya(XT, Y0, XT, Y1); raya(XC, Y0, XC, Y1);
  celda('DESCRIPCIÓN', XM, Y0, XT - XM, HC, 15, { centro: true });
  celda('TALLA', XT, Y0, XC - XT, HC, 17, { centro: true });
  celda('CANT.', XC, Y0, X1 - XC, HC, 17, { centro: true });
  [['BLUSA / CAMISA', d.camisa], ['FALDA', d.falda], ['PANTALÓN', d.pantalon]].forEach(([nom, talla], i) => {
    const yy = Y0 + HC + HF * i;
    raya(XM, yy, X1, yy);
    celda(nom, XM, yy, XT - XM, HF, 18, { lineas: 2, centro: true });
    if (!talla) return;
    const numero = /^\d+$/.test(talla);
    celda(talla, XT, yy, XC - XT, HF, numero ? 58 : 22, { lineas: numero ? 1 : 3, centro: true });
    celda(String(ESPQ_CANT), XC, yy, X1 - XC, HF, 50, { centro: true });
  });

  // Blanco y negro puro: la Brother no imprime grises.
  const img = g.getImageData(0, 0, ESPQ_W, ESPQ_H), p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    const v = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) < 160 ? 0 : 255;
    p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// ── Datos ────────────────────────────────────────────────────────────────
async function espqCargar(temporadaId) {
  try {
    return await supaFetch('talla_especial', 'GET', null, `?temporada_id=eq.${temporadaId}&estado=neq.excluido` +
      '&select=id,empresa,grado,nie,nombre,talla,etiqueta_impresa_en,escuela:escuela_id(codigo_cde,nombre)&order=nombre&limit=500');
  } catch (_) { return []; }
}
// Los alumnos de la empresa elegida en la pantalla de etiquetas.
function espqDe() {
  const p = etqProv();
  const emp = p ? ETQ_EMPRESA[p.codigo] : null;
  return (etq.esp || []).filter(r => r.empresa === emp);
}
function espqSePuede(r) { const t = espqTallas(r.talla); return !!(t.camisa || t.falda || t.pantalon); }
function espqDatos(r) {
  const p = etqProv() || {}, e = r.escuela || {};
  return { nombre: r.nombre, nie: r.nie, grado: r.grado, codigoCe: e.codigo_cde, centro: e.nombre, codigo: p.codigo_mined, ...espqTallas(r.talla) };
}
// ¿Se puede imprimir desde este aparato? Solo la compu del taller (ayudante v9).
function espqPuede() {
  const p = etqProv();
  if (!p || !p.codigo_mined) return { ok: false, motivo: 'Falta el código de proveedor: se pone en la pantalla anterior.' };
  if (!etqTieneImpresora()) return { ok: false, motivo: 'Estas etiquetas se imprimen desde la computadora del taller, la que tiene la impresora de etiquetas.' };
  if ((etqImp.version || 0) < ESPQ_AYUDANTE_MIN) return { ok: false, motivo: 'A la computadora del taller le falta la actualización para el rollo de 102 × 50 mm. Avísele a Javier.' };
  if (etqImpresoraMala()) return { ok: false, motivo: etqImp.mensaje || 'La impresora no está lista' };
  return { ok: true };
}

// ── Pantalla ─────────────────────────────────────────────────────────────
// Renglón al final de la lista de prendas: entra a las tallas especiales.
function espqEntradaHtml() {
  const lista = espqDe();
  if (!lista.length) return '';
  const faltan = lista.filter(r => !r.etiqueta_impresa_en && espqSePuede(r)).length;
  return `<button type="button" class="espq-entrada" onclick="espqAbrir()">
      <span><strong>Tallas especiales</strong><small>${etqNum(lista.length)} ${lista.length === 1 ? 'alumno' : 'alumnos'} · etiqueta grande, con nombre</small></span>
      <span class="${faltan ? 'falta' : 'ok'}">${faltan ? 'faltan ' + etqNum(faltan) : '✔'}</span>
    </button>`;
}
function espqAbrir() { etq.verEsp = true; etq.sel = null; etqRender(); window.scrollTo(0, 0); }
function espqCerrar() { etq.verEsp = false; etqRender(); window.scrollTo(0, 0); }

function espqHtml() {
  const p = etqProv() || {};
  const lista = espqDe();
  const hechas = lista.filter(r => r.etiqueta_impresa_en).length;
  const faltan = lista.filter(r => !r.etiqueta_impresa_en && espqSePuede(r));
  const sinTalla = lista.filter(r => !espqSePuede(r)).length;
  const pu = espqPuede();
  const imprimir = !faltan.length
    ? '<div class="etq-ok">✔ Ya salieron todas. Para repetir una, toque al alumno.</div>'
    : !pu.ok ? `<div class="alert alert-info" style="margin:8px 0">${etqEsc(pu.motivo)}</div>`
    : `<button type="button" class="etq-btn-imprimir" onclick="espqImprimir()" ${etq.ocupado ? 'disabled' : ''}>
        ${etqIco('imprimir')}<strong>${etq.ocupado ? 'Mandando…' : `Imprimir las ${etqNum(faltan.length)} que faltan`}</strong><small>rollo de 102 × 50 mm</small>
      </button>`;
  const porEscuela = new Map();
  for (const r of lista) {
    const k = (r.escuela || {}).nombre || 'Sin escuela';
    if (!porEscuela.has(k)) porEscuela.set(k, []);
    porEscuela.get(k).push(r);
  }
  const grupos = [...porEscuela.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([esc, als]) => `
    <div class="espq-esc">${etqEsc(esc)} <small>${etqNum(als.length)}</small></div>
    ${als.map(r => `<button type="button" class="espq-al" onclick="espqUna('${r.id}')">
        <span><strong>${etqEsc(r.nombre)}</strong><small>${etqEsc(r.grado || '')} · ${etqEsc(r.talla || 'sin talla')}</small></span>
        <span class="${r.etiqueta_impresa_en ? 'ok' : 'falta'}">${r.etiqueta_impresa_en ? '✔ impresa' : espqSePuede(r) ? 'falta' : 'sin talla'}</span>
      </button>`).join('')}`).join('');
  return `
    <div class="etq-top">
      <button type="button" class="etq-volver" onclick="espqCerrar()" aria-label="Volver a las prendas">${etqIco('volver')}</button>
      <strong>Tallas especiales</strong>
      <span class="etq-emp-chico">${etqEsc(ETQ_EMPRESA[p.codigo] || '')}</span>
    </div>
    <div class="etq-linea"><span><strong>${etqNum(hechas)}</strong> de ${etqNum(lista.length)} etiquetas · faltan <strong class="falta">${etqNum(faltan.length)}</strong>${sinTalla ? ` · ${etqNum(sinTalla)} sin talla` : ''}</span>
      <span class="etq-barra"><i style="width:${lista.length ? hechas * 100 / lista.length : 0}%"></i></span></div>
    <div class="etq-nota" style="margin:6px 0">Una etiqueta por alumno: en la bolsa van sus 2 uniformes completos. Salen en el <strong>rollo de 102 × 50 mm</strong>: hay que cambiar el rollo antes de imprimir y volver a poner el chico al terminar.</div>
    <div id="etq-vista" class="etq-vista" aria-label="Así sale la etiqueta"></div>
    <div id="etq-foco" class="etq-foco-caja"></div>
    ${imprimir}
    ${grupos}`;
}
// Muestra cómo sale: la primera que falta (o la primera de la lista).
function espqPintarVista() {
  const caja = document.getElementById('etq-vista');
  const lista = espqDe().filter(espqSePuede);
  const r = lista.find(x => !x.etiqueta_impresa_en) || lista[0];
  if (!caja || !r) return;
  const cv = espqDibujar(espqDatos(r));
  cv.className = 'espq-canvas';
  caja.appendChild(cv);
}

// ── Imprimir ─────────────────────────────────────────────────────────────
// Tocar a un alumno: imprime (o repite) solo la suya.
function espqUna(id) {
  const r = espqDe().find(x => x.id === id);
  if (!r) return;
  if (!espqSePuede(r)) { showToast('Este alumno todavía no tiene talla: no se imprime', 'warn'); return; }
  espqImprimir([id]);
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
  if (!(await confirmar(`${que}\n\n¿Ya está puesto el rollo de 102 × 50 mm en la impresora?`))) return;
  etq.ocupado = true; etqRender();
  let enviadas = 0;
  try {
    if (!(await etqRevisarImpresora())) throw new Error(etqMotivoNoLista());
    for (let i = 0; i < lista.length; i += 20) {
      const parte = lista.slice(i, i + 20);
      const png = parte.map(r => espqDibujar(espqDatos(r)).toDataURL('image/png').split(',')[1]);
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
