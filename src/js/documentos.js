// ══════════════════════════════════════════════════════════════════════
// DOCUMENTOS ESCANEADOS POR ESCUELA (v3.97)
// Javier, 19-dic: «déjalas en la app en un lugar donde puedan ir · incluso
// todos los documentos escaneados». Tabla documento_escuela + bucket PRIVADO
// documentos-escuela: se abren con enlaces firmados que duran una hora.
// La base decide qué ve cada quien (contratos y actas, solo admin).
// ══════════════════════════════════════════════════════════════════════
const DOC_TIPOS = [
  { id: 'orden',        tit: 'Orden de pedido' },
  { id: 'empaque',      tit: 'Lista de empaque de la tela' },
  { id: 'acta',         tit: 'Acta de recepción de la tela' },
  { id: 'constancia',   tit: 'Constancia de retiro' },
  { id: 'adjudicacion', tit: 'Nota de adjudicación' },
  { id: 'contrato',     tit: 'Contrato' },
];
const docEstado = { docs: [], escuelas: [], urls: {}, abierta: null, firmadoEn: 0 };

function docEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function docFirmar(rutas) {
  if (!rutas.length) return {};
  const token = typeof authTokenFresh === 'function' ? await authTokenFresh() : authToken();
  const res = await fetch(`${SUPA_URL}/storage/v1/object/sign/documentos-escuela`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': `Bearer ${token || SUPA_KEY}` },
    body: JSON.stringify({ expiresIn: 3600, paths: rutas }),
  });
  if (!res.ok) throw new Error('no se pudieron abrir los documentos');
  const r = {};
  (await res.json()).forEach(x => { if (x.signedURL) r[x.path] = `${SUPA_URL}/storage/v1${x.signedURL}`; });
  return r;
}

// v3.99 (Javier, 19-dic: «eso también podría ir en el contrato»): la misma carga
// sirve a Contratos › Documentos y a la ficha de cada escuela.
function docListos() { return docEstado.firmadoEn > 0 && Date.now() - docEstado.firmadoEn < 50 * 60000; }
let _docCarga = null;
function docCargar() {
  if (docListos()) return Promise.resolve();
  if (!_docCarga) _docCarga = _docCargarYa().finally(() => { _docCarga = null; });
  return _docCarga;
}
async function _docCargarYa() {
  const docs = await supaFetch('documento_escuela', 'GET', null, '?select=escuela_id,tipo,pagina,archivo&order=tipo,pagina');
  const ids = [...new Set(docs.map(d => d.escuela_id))];
  const [escuelas, urls] = ids.length ? await Promise.all([
    supaFetch('escuela', 'GET', null, `?id=in.(${ids.join(',')})&select=id,nombre,codigo_cde&order=nombre`),
    docFirmar(docs.map(d => d.archivo)),
  ]) : [[], {}];
  Object.assign(docEstado, { docs, escuelas, urls, firmadoEn: Date.now() });
}

async function initDocumentos() {
  const cont = document.getElementById('doc-contenido');
  if (!cont) return;
  // Los enlaces vencen en una hora: se renuevan a los 50 minutos.
  if (docListos()) { docPintar(); return; }
  cont.innerHTML = '<div class="text-muted" style="padding:20px;text-align:center">Cargando...</div>';
  try {
    await docCargar();
    docPintar();
  } catch (e) {
    cont.innerHTML = `<div class="alert alert-error">No se pudieron cargar los documentos: ${docEsc(e.message)}
      <button type="button" class="btn btn-ghost btn-sm" onclick="initDocumentos()">Reintentar</button></div>`;
  }
}

function docAbrir(id, det) {
  if (det.open) docEstado.abierta = id;
  else if (docEstado.abierta === id) docEstado.abierta = null;
}

// Las hojas de una escuela, por tipo de documento.
function docGruposHtml(e) {
  const hoja = (d, tit, n) => {
    const u = docEstado.urls[d.archivo];
    if (!u) return '';
    return `<a class="doc-hoja" href="${docEsc(u)}" target="_blank" rel="noopener"><img loading="lazy" src="${docEsc(u)}" alt="${docEsc(tit)}"><span>${n > 1 ? 'Hoja ' + d.orden : 'Abrir'}</span></a>`;
  };
  const suyos = docEstado.docs.filter(d => d.escuela_id === e.id);
  return DOC_TIPOS.map(t => {
      const hs = suyos.filter(d => d.tipo === t.id).map((d, i) => ({ ...d, orden: i + 1 }));
      if (!hs.length) return '';
      return `<div class="doc-grupo"><h3>${t.tit}</h3><div class="doc-hojas">${hs.map(d => hoja(d, `${t.tit} · ${e.nombre}`, hs.length)).join('')}</div></div>`;
    }).join('');
}
// Una escuela plegada con sus hojas adentro.
function docEscuelaHtml(e) {
    const suyos = docEstado.docs.filter(d => d.escuela_id === e.id);
    return `<details class="doc-escuela" ${docEstado.abierta === e.id ? 'open' : ''} ontoggle="docAbrir('${e.id}', this)">
      <summary><span class="tj-ico tj-azul">${ico('escuela')}</span><span><strong>${docEsc(e.nombre)}</strong><small>Código ${docEsc(e.codigo_cde)} · ${suyos.length} ${suyos.length === 1 ? 'hoja' : 'hojas'}</small></span></summary>
      ${docGruposHtml(e)}</details>`;
}
// Dentro de Contratos: pinta lo que hay o pide las hojas y vuelve a pintar.
function docEnContratosHtml(ids, suelta) {
  if (!docListos()) {
    if (docEstado.error) return `<div class="alert alert-error">No se pudieron cargar las hojas. <button type="button" class="btn btn-ghost btn-sm" onclick="docReintentar()">Reintentar</button></div>`;
    docCargar().catch(e => { docEstado.error = e.message || 'error'; }).then(() => renderRegistroCantidad());
    return '<div class="text-muted" style="padding:14px;text-align:center">Cargando las hojas...</div>';
  }
  const es = docEstado.escuelas.filter(e => ids.includes(e.id));
  if (!es.length) return `<div class="rc-sub" style="padding:8px 2px">${suelta ? 'Esta escuela no tiene hojas escaneadas.' : 'Este proveedor no tiene hojas escaneadas.'}</div>`;
  return suelta ? docGruposHtml(es[0]) : es.map(docEscuelaHtml).join('');
}
function docReintentar() { docEstado.error = null; renderRegistroCantidad(); }

function docPintar() {
  const cont = document.getElementById('doc-contenido');
  if (!cont) return;
  const escuelas = docEstado.escuelas.map(docEscuelaHtml).join('');
  cont.innerHTML = `<div class="card" style="padding:14px">
    <div style="font-size:17px;font-weight:700;margin-bottom:10px">Documentos</div>
    ${escuelas || '<div class="text-muted" style="padding:12px">Todavía no hay documentos.</div>'}</div>`;
}
