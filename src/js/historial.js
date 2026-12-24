// ══════════════════════════════════════════════════════════════════════
function switchHistorial(tipo) {
  historialTipo = tipo;
  ['trazo','tendido','bulto'].forEach(t => {
    const btn = document.getElementById(`hist-btn-${t}`);
    if (btn) btn.className = (t === tipo ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm');
  });
  cargarHistorial(tipo);
}

async function cargarHistorial(tipo) {
  historialTipo = tipo;
  const container = document.getElementById('historial-content');
  container.innerHTML = '<div class="loading">Cargando...</div>';
  try {
    if (tipo === 'bulto') {
      const data = filtrarCortesVigentes(await supaFetch('vw_bulto_derivado','GET',null,'?order=fecha.desc,numero_rollo,letra_talla&limit=100'), 'fecha');
      const linkAnt = linkCortesAnteriores('bultos');
      if (!data.length) {
        container.innerHTML = `<div class="empty"><div class="empty-icon"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg></div>Sin bultos todavía</div>` + linkAnt;
        return;
      }
      // Agrupar por tendido
      const porTendido = {};
      data.forEach(b => {
        if (!porTendido[b.tendido_id]) porTendido[b.tendido_id] = { codigo: b.codigo_corte, fecha: b.fecha, bultos: [] };
        porTendido[b.tendido_id].bultos.push(b);
      });
      container.innerHTML = Object.entries(porTendido).map(([tid, g]) => `
        <div class="registro-item" onclick="verDetalle('tendido','${tid}')">
          <div class="registro-codigo">${g.codigo}</div>
          <div class="registro-meta">${g.fecha} · ${g.bultos.length} bulto(s)</div>
          <div class="tallas-inline">
            ${g.bultos.slice(0,10).map(b => `<span class="talla-pill ${b.tipo_salida==='sustitucion'?'par':''}">${b.codigo_bulto}</span>`).join('')}
            ${g.bultos.length>10?`<span class="text-muted">+${g.bultos.length-10} más</span>`:''}
          </div>
        </div>
      `).join('') + linkAnt;
      return;
    }

    const data = filtrarCortesVigentes(await supaFetch(tipo,'GET',null,'?order=creado_en.desc&limit=50'), 'fecha');
    const linkAnt = linkCortesAnteriores(tipo === 'trazo' ? 'trazos' : 'tendidos');
    if (!data.length) {
      container.innerHTML = `<div class="empty"><div class="empty-icon"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-caja"/></svg></div>Sin registros</div>` + linkAnt;
      return;
    }
    container.innerHTML = data.map(r => {
      let meta = '';
      if (tipo === 'trazo') meta = `${r.fecha} · Corte ${r.letra_corte||'—'} · ${r.capas||'?'} lienzos${r.tallas_tendido ? ' · ' + tallasTendidoBonito(r.tallas_tendido) : ''}${r.largo_cm ? ' · ' + (r.largo_cm/100).toFixed(2) + ' m' : ''}`;
      if (tipo === 'tendido') meta = `${r.fecha} · ${r.equipo||'sin equipo'} · Corte ${r.letra_corte||'—'}`;
      return `
        <div class="registro-item" onclick="verDetalle('${tipo}','${r.id}')">
          <div class="registro-codigo">${r.codigo_corte}</div>
          <div class="registro-meta">${meta}</div>
          <div class="registro-badges">
            <span class="rbadge rbadge-${tipo}">${tipo}</span>
            ${r.foto_url?'<span class="rbadge rbadge-foto"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-camara"/></svg></span>':''}
            ${r.video_url?'<span class="rbadge rbadge-video"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-video"/></svg></span>':''}
          </div>
        </div>
      `;
    }).join('') + linkAnt;
  } catch(e) {
    container.innerHTML = `<div class="alert alert-error">Error: ${e.message}</div>`;
  }
}

async function verDetalle(tipo, id) {
  detalleActual = { tipo, id };
  document.getElementById('detalle-overlay').classList.add('active');
  document.getElementById('det-contenido').innerHTML = '<div class="loading">Cargando...</div>';
  // Mostrar botones editar/eliminar solo para trazo y tendido
  const btnEditar = document.getElementById('det-btn-editar');
  const btnEliminar = document.getElementById('det-btn-eliminar');
  if (btnEditar && btnEliminar) {
    const muestra = (tipo === 'trazo' || tipo === 'tendido');
    btnEditar.style.display = muestra ? 'inline-flex' : 'none';
    btnEliminar.style.display = muestra ? 'inline-flex' : 'none';
  }
  try {
    if (tipo === 'trazo') {
      await renderFichaCorte(id);
    } else {
      // tendido
      const [tend] = await supaFetch('tendido','GET',null,`?id=eq.${id}`);
      const rollos = await supaFetch('tendido_rollo','GET',null,`?tendido_id=eq.${id}&order=numero_rollo`);
      const tallas = await supaFetch('tendido_talla_marcada','GET',null,`?tendido_id=eq.${id}&order=orden`);
      let bultos = [];
      try {
        bultos = await supaFetch('vw_bulto_derivado','GET',null,`?tendido_id=eq.${id}&order=numero_rollo,letra_talla`);
      } catch(e) {}
      document.getElementById('det-titulo').textContent = `Tendido ${tend.codigo_corte} · Corte ${tend.letra_corte||'—'}`;
      let totalCapas=0, totalPares=0;
      rollos.forEach(r => {
        const c = r.lienzos_salidos || 0;
        totalCapas += c;
        totalPares += Math.floor(c/2);
      });
      let html = `
        <div class="detalle-seccion">
          <div class="detalle-seccion-titulo">Datos</div>
          <div class="detalle-campo"><span>Fecha</span><span>${tend.fecha}</span></div>
          <div class="detalle-campo"><span>Equipo</span><span>${tend.equipo||'—'}</span></div>
          <div class="detalle-campo"><span>Total capas</span><span>${totalCapas}</span></div>
          <div class="detalle-campo"><span>Total pares</span><span>${totalPares}</span></div>
        </div>
        <div class="detalle-seccion">
          <div class="detalle-seccion-titulo">Tallas marcadas heredadas</div>
          ${tallas.map(t => `
            <div class="detalle-campo">
              <span><strong style="color:var(--azul)">${t.letra_local}</strong> · ${t.talla_key_original}${t.talla_key_complemento?' ↔ '+t.talla_key_complemento:''}</span>
              <span>${t.tipo}</span>
            </div>
          `).join('')}
        </div>
        <div class="detalle-seccion">
          <div class="detalle-seccion-titulo">Rollos</div>
          ${rollos.map(r => `
            <div class="rollo-card" style="margin-bottom:8px">
              <strong>Rollo / Bulto #${r.numero_rollo}</strong>${r.codigo_rollo?` · ${r.codigo_rollo}`:''}
              <div class="row3 mt8" style="font-size:12px">
                <div><div class="text-muted">Capas</div><strong>${r.lienzos_salidos||0}</strong></div>
                <div><div class="text-muted">Pares</div><strong>${Math.floor((r.lienzos_salidos||0)/2)}</strong></div>
                <div><div class="text-muted">Yardas</div><strong>${r.yardas_rollo||'—'}</strong></div>
              </div>
              ${r.observacion_tono?`<div class="text-muted mt8"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-alerta"/></svg> ${r.observacion_tono}</div>`:''}
            </div>
          `).join('')}
        </div>
      `;
      if (bultos.length) {
        const sust = bultos.filter(b => b.tipo_salida === 'sustitucion').length;
        html += `
          <div class="detalle-seccion">
            <div class="detalle-seccion-titulo">Bultos (${bultos.length}, ${sust} con sustitución)</div>
            <div class="tallas-inline">
              ${bultos.map(b => `<span class="talla-pill ${b.tipo_salida==='sustitucion'?'par':''}">${b.codigo_bulto}</span>`).join('')}
            </div>
          </div>
        `;
      } else {
        html += `<div class="detalle-seccion"><div class="alert alert-info">Bultos pendientes de capturar (use el asistente de Bulto).</div></div>`;
      }
      if (tend.observaciones_generales) html += `<div class="detalle-seccion"><div class="detalle-seccion-titulo">Observaciones</div><p>${tend.observaciones_generales}</p></div>`;
      if (tend.trazo_id) html += `<div class="detalle-seccion"><button class="btn btn-ghost btn-sm btn-block" onclick="verDetalle('trazo','${tend.trazo_id}')"><svg class="ico" aria-hidden="true" width="1em" height="1em"><use href="#i-carpeta"/></svg> Ver la ficha completa del corte (trazo → producción)</button></div>`;
      html += `<div id="seg-corte-box"></div>`;
      document.getElementById('det-contenido').innerHTML = html;
      renderSeguimientoCorte(document.getElementById('seg-corte-box'), { trazo_id: tend.trazo_id || null, tendido_id: id });
    }
  } catch(e) {
    document.getElementById('det-contenido').innerHTML = `<div class="alert alert-error">Error: ${e.message}</div>`;
  }
}

function cerrarDetalle() {
  document.getElementById('detalle-overlay').classList.remove('active');
  detalleActual = null;
}

// ══════════════════════════════════════════════════════════════════════
// ELIMINAR REGISTRO (con aviso de cascada)
// ══════════════════════════════════════════════════════════════════════
async function eliminarRegistro() {
  if (!detalleActual) return;
  const { tipo, id } = detalleActual;

  try {
    // Contar qué se va a borrar en cascada
    let aviso = '';
    if (tipo === 'trazo') {
      const tallas = await supaFetch('trazo_talla_marcada','GET',null,`?trazo_id=eq.${id}&select=id`);
      const tendidos = await supaFetch('tendido','GET',null,`?trazo_id=eq.${id}&select=id`);
      // Un trazo que ya se tendió no se elimina: se llevaría el tendido, sus rollos y sus bultos sin devolver la tela a bodega.
      if (tendidos.length) {
        alert('Este trazo ya se tendió: no se puede eliminar.\n\nSi de verdad hay que quitarlo, primero elimine su tendido en «Ya tendidos» (así la tela vuelve a bodega) y después el trazo.');
        return;
      }
      let nRollos = 0, nSalidas = 0, nTendTallas = 0;
      for (const t of tendidos) {
        const rollos = await supaFetch('tendido_rollo','GET',null,`?tendido_id=eq.${t.id}&select=id`);
        nRollos += rollos.length;
        const tms = await supaFetch('tendido_talla_marcada','GET',null,`?tendido_id=eq.${t.id}&select=id`);
        nTendTallas += tms.length;
        for (const r of rollos) {
          const sal = await supaFetch('tendido_rollo_salida','GET',null,`?tendido_rollo_id=eq.${r.id}&select=id`);
          nSalidas += sal.length;
        }
      }
      aviso = `⚠️ ELIMINAR TRAZO\n\nJunto con el trazo se borra:\n\n`
            + `• 1 trazo\n`
            + `• ${tallas.length} talla(s) marcada(s)\n`
            + `• ${tendidos.length} tendido(s) asociado(s)\n`
            + `• ${nRollos} rollo(s)\n`
            + `• ${nTendTallas} talla(s) heredada(s) en tendidos\n`
            + `• ${nSalidas} bulto(s) capturado(s)\n\n`
            + `Esta acción NO se puede deshacer. ¿Continuar?`;
    } else if (tipo === 'tendido') {
      // Con producción empezada no se borra: se llevaría los bultos, su avance y lo que ya entró a bodega.
      const enProd = await supaFetch('vw_produccion_estado','GET',null,`?tendido_id=eq.${id}&select=estado_manual,etapas_hechas&limit=2000`);
      const empezados = (enProd || []).filter(b => (b.estado_manual && b.estado_manual !== 'pendiente') || Number(b.etapas_hechas) > 0).length;
      if (empezados > 0) {
        alert(`Este tendido no se puede eliminar: ${empezados} de sus bultos ya están en costura o terminados.\n\nPrimero hay que revertir esos bultos en Producción.`);
        return;
      }
      const rollos = await supaFetch('tendido_rollo','GET',null,`?tendido_id=eq.${id}&select=id`);
      const tms = await supaFetch('tendido_talla_marcada','GET',null,`?tendido_id=eq.${id}&select=id`);
      let nSalidas = 0;
      for (const r of rollos) {
        const sal = await supaFetch('tendido_rollo_salida','GET',null,`?tendido_rollo_id=eq.${r.id}&select=id`);
        nSalidas += sal.length;
      }
      aviso = `⚠️ ELIMINAR TENDIDO\n\nJunto con el tendido se borra:\n\n`
            + `• 1 tendido\n`
            + `• ${rollos.length} rollo(s)\n`
            + `• ${tms.length} talla(s) heredada(s)\n`
            + `• ${nSalidas} bulto(s) capturado(s)\n\n`
            + `El trazo NO se borra.\n\nLas yardas vuelven a los rollos de bodega que se eligieron de la lista (en los tendidos viejos, A y B, hay que corregirlas a mano).\n\nEsta acción NO se puede deshacer. ¿Continuar?`;
    }

    if (!await confirmar(aviso)) return;

    // El tendido se elimina en un solo paso que también devuelve las yardas;
    // el trazo, con DELETE (la cascada se encarga del resto).
    if (tipo === 'tendido') await supaFetch('rpc/eliminar_tendido', 'POST', { p_id: id });
    else await supaFetch(tipo, 'DELETE', null, `?id=eq.${id}`);

    alert('✅ Registro eliminado.');
    cerrarDetalle();
    cargarHistorial(historialTipo);
  } catch(e) {
    alert('Error al eliminar: ' + e.message);
  }
}

// ══════════════════════════════════════════════════════════════════════
// EDITAR REGISTRO
// ══════════════════════════════════════════════════════════════════════
async function editarRegistro() {
  if (!detalleActual) return;
  const { tipo, id } = detalleActual;
  if (tipo === 'trazo') await editarTrazo(id);
  else if (tipo === 'tendido') await editarTendido(id);
}

// ── EDITAR TRAZO ─────────────────────────────────────────────────────
async function editarTrazo(id) {
  try {
    const [trazo] = await supaFetch('trazo','GET',null,`?id=eq.${id}`);
    const tallas = await supaFetch('trazo_talla_marcada','GET',null,`?trazo_id=eq.${id}&order=orden`);

    // Abrir la pestaña Trazo con datos precargados
    cerrarDetalle();
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('view-trazo').classList.add('active');
    window.scrollTo(0, 0);

    // Cargar catálogo primero
    await cargarCatalogoCustom();

    // Setear campos básicos
    document.getElementById('t-fecha').value = trazo.fecha || '';
    document.getElementById('t-letra-corte').value = trazo.letra_corte || '';
    document.getElementById('t-capas').value = trazo.capas || '';
    document.getElementById('t-yardas').value = trazo.yardas_estimadas || '';
    document.getElementById('t-observaciones').value = trazo.observaciones || '';
    document.getElementById('t-video-url').value = trazo.video_url || '';

    // Foto: mostrar la que ya tiene (antes salía vacía al editar)
    fotoBlob = null;
    const fIn = document.getElementById('t-foto-input');
    if (fIn) fIn.value = '';
    const fPrev = document.getElementById('t-foto-preview');
    const fLbl = document.getElementById('t-foto-label');
    if (trazo.foto_url) {
      fPrev.src = trazo.foto_url; fPrev.style.display = 'block';
      fLbl.textContent = 'Imagen actual del trazo · toque para cambiarla';
    } else {
      fPrev.removeAttribute('src'); fPrev.style.display = 'none';
      fLbl.textContent = 'Toca para tomar o adjuntar foto';
    }

    // Colores
    coloresSeleccionados = new Set(trazo.colores_tela || []);
    renderColorChips();

    // Limpiar tallas y recrear desde las existentes
    document.getElementById('t-tallas-container').innerHTML = '';
    tallasCount = 0;
    for (const t of tallas) {
      agregarTallaTrazo();
      const fid = tallasCount;
      const row = document.getElementById(`ttrazo-${fid}`);
      if (!row) continue;
      row.dataset.remotoId = t.id;   // al guardar se actualiza ESTA fila, no se borra y reinserta
      // Letra
      row.querySelector('[data-ttrazo-letra]').value = t.letra_local;
      // Prenda (disparar onchange para habilitar KEY)
      const selPrenda = row.querySelector('[data-ttrazo-prenda]');
      if (selPrenda) {
        selPrenda.value = t.cod_prenda || '';
        onPrendaTallaChange(fid);
      }
      // KEY
      const inpKey = row.querySelector('[data-ttrazo-key]');
      if (inpKey) inpKey.value = t.talla_key_original;
      // Tipo
      setTipoTalla(fid, t.tipo || 'completa');
      // Complemento
      if (t.tipo === 'par' && t.talla_key_complemento) {
        row.dataset.keyComplemento = t.talla_key_complemento;
        const info = row.querySelector('.complemento-info');
        if (info) info.textContent = `↔ complementa con ${t.talla_key_complemento}`;
        actualizarSugerenciasComplemento(fid);
        const sel = row.querySelector('[data-ttrazo-complemento]');
        if (sel) {
          // Si no está en las opciones, agregarla
          if (!Array.from(sel.options).some(o => o.value === `KEY::${t.talla_key_complemento}`)) {
            const opt = document.createElement('option');
            opt.value = `KEY::${t.talla_key_complemento}`;
            opt.textContent = t.talla_key_complemento;
            sel.appendChild(opt);
          }
          sel.value = `KEY::${t.talla_key_complemento}`;
        }
      }
    }

    // Cambiar el botón guardar para que sepa que es edición
    const btn = document.getElementById('btn-guardar-trazo');
    btn.textContent = '💾 Guardar cambios';
    btn.dataset.editandoId = id;
    btn.dataset.codigoViejo = trazo.codigo_corte || '';
    window._tallasViejasTrazo = tallas;   // para no perder «×8» (multiplicidad) al guardar
    btn.dataset.letraVieja = trazo.letra_corte || '';
    // Listener temporal: usamos onclick distinto
    btn.onclick = () => guardarEdicionTrazo(id);

    mostrarAlerta('trazo','success','Editando trazo. Haga cambios y guarde.');
  } catch(e) {
    alert('Error al cargar trazo: ' + e.message);
  }
}

async function guardarEdicionTrazo(id) {
  const fecha = document.getElementById('t-fecha').value;
  const letraCorte = (document.getElementById('t-letra-corte').value||'').toUpperCase().trim();
  const btn0 = document.getElementById('btn-guardar-trazo');
  const codigoViejo = btn0.dataset.codigoViejo || '';
  const letraVieja = btn0.dataset.letraVieja || '';
  if (!fecha) { mostrarAlerta('trazo','error','Fecha es obligatoria.'); return; }
  // Los trazos del plan («Plan T1»…) no traen letra: se la pone el tendido.
  if (!letraCorte && letraVieja) { mostrarAlerta('trazo','error','Letra del corte es obligatoria.'); return; }
  // El nombre solo sigue a la letra cuando era la misma letra; «Plan T1» no se pisa.
  const codigoNuevo = (!codigoViejo || codigoViejo === letraVieja) ? (letraCorte || codigoViejo) : codigoViejo;
  if (coloresSeleccionados.size === 0) { mostrarAlerta('trazo','error','Elija al menos un color.'); return; }

  const tallas = recolectarTallasTrazo();
  if (tallas.length === 0) { mostrarAlerta('trazo','error','Agregue al menos 1 talla.'); return; }
  const letras = tallas.map(t => t.letra);
  if (new Set(letras).size !== letras.length) { mostrarAlerta('trazo','error','Letras de tallas deben ser únicas.'); return; }

  const btn = document.getElementById('btn-guardar-trazo');
  btn.textContent = '⏳ Guardando...';
  btn.disabled = true;

  try {
    // Actualizar el trazo
    await supaUpdate('trazo', id, {
      fecha,
      codigo_corte: codigoNuevo,
      letra_corte: letraCorte || null,
      colores_tela: [...coloresSeleccionados],
      capas: parseInt(document.getElementById('t-capas').value) || null,
      yardas_estimadas: parseFloat(document.getElementById('t-yardas').value) || null,
      tallas_tendido: tallas.map(t=>t.key).join(', '),
      observaciones: document.getElementById('t-observaciones').value || null,
      video_url: document.getElementById('t-video-url').value.trim() || null,
    });

    // Si se eligió una imagen nueva, se sube con otro nombre (la vieja no se pisa)
    if (fotoBlob) {
      try {
        const url = await supaUploadFoto(fotoBlob, `${id}_${Date.now()}`);
        await supaUpdate('trazo', id, { foto_url: url });
      } catch (e) { mostrarAlerta('trazo', 'error', 'Se guardó el trazo, pero no la imagen: ' + e.message); }
      fotoBlob = null;
    }

    // Cada talla se actualiza en SU fila: así no se pierde lo que el formulario
    // no muestra (×8, prenda, largo, nota, «F16×8» de los trazos del plan).
    // Solo se inserta la talla nueva y se borra la que se quitó.
    const viejas = Array.isArray(window._tallasViejasTrazo) ? window._tallasViejasTrazo : [];
    const quedan = new Set();
    for (const t of tallas) {
      const fila = document.querySelector(`.talla-row[data-tt-id="${t.idLocal}"]`);
      const remotoId = fila && fila.dataset.remotoId;
      const v = remotoId ? viejas.find(x => x.id === remotoId) : null;
      const cambios = {
        letra_local: t.letra,
        talla_key_original: t.key,
        talla_key_complemento: (t.tipo === 'par' && t.complementoKey) ? t.complementoKey : null,
        tipo: t.tipo,
        orden: t.orden,
      };
      // La prenda solo se toca si el formulario trae una (si no la sabe mostrar, se conserva la guardada).
      if (t.prenda || !v) cambios.cod_prenda = t.prenda;
      if (v) {
        await supaUpdate('trazo_talla_marcada', v.id, cambios);
        quedan.add(v.id);
      } else {
        await supaFetch('trazo_talla_marcada','POST',{ ...cambios, trazo_id: id, multiplicidad: 1 });
      }
    }
    for (const x of viejas) {
      if (!quedan.has(x.id)) await supaFetch('trazo_talla_marcada','DELETE',null,`?id=eq.${x.id}`);
    }

    mostrarAlerta('trazo','success','✅ Cambios guardados.');
    // Restaurar botón y volver a estado normal
    setTimeout(() => { initTrazo(); volverNuevo(); }, 1500);
  } catch(e) {
    mostrarAlerta('trazo','error','Error: ' + e.message);
    btn.textContent = '💾 Guardar cambios';
    btn.disabled = false;
  }
}

// ── EDITAR TENDIDO ───────────────────────────────────────────────────
async function editarTendido(id) {
  try {
    const [tend] = await supaFetch('tendido','GET',null,`?id=eq.${id}`);
    const rollos = await supaFetch('tendido_rollo','GET',null,`?tendido_id=eq.${id}&order=numero_rollo`);
    const tallas = await supaFetch('tendido_talla_marcada','GET',null,`?tendido_id=eq.${id}&order=orden`);

    // Necesitamos el trazo asociado para cargar en trazoSeleccionado
    let trazoData = null;
    if (tend.trazo_id) {
      const [tz] = await supaFetch('trazo','GET',null,`?id=eq.${tend.trazo_id}`);
      trazoData = tz;
    }

    cerrarDetalle();
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('view-tendido').classList.add('active');
    window.scrollTo(0, 0);

    // Setear trazoSeleccionado (usado por onElegirTrazo)
    trazoSeleccionado = { trazo: trazoData || { codigo_corte: tend.codigo_corte, letra_corte: tend.letra_corte, id: tend.trazo_id }, tallas };

    // Simular UI del paso 1 (elegir trazo) ya resuelto
    const sel = document.getElementById('td-trazo-select');
    if (trazoData) {
      sel.innerHTML = `<option value="${trazoData.id}" selected>${trazoData.codigo_corte} · ${trazoData.fecha} (EDITANDO)</option>`;
      sel.value = trazoData.id;
    } else {
      sel.innerHTML = `<option value="" selected>${tend.codigo_corte} · ${tend.fecha} (EDITANDO - sin trazo asociado)</option>`;
    }
    sel.disabled = true;

    // Mostrar info del trazo
    document.getElementById('td-trazo-info').innerHTML = `
      <div class="trazo-card">
        <div class="trazo-code">${tend.codigo_corte} · Corte ${tend.letra_corte || '?'}</div>
        <div class="trazo-meta">${tallas.length} talla(s) heredada(s)</div>
        <div class="tallas-inline">
          ${tallas.map(t => `<span class="talla-pill ${t.tipo==='par'?'par':''}">${t.letra_local}: ${t.talla_key_original}${t.talla_key_complemento?' ↔ '+t.talla_key_complemento:''}${t.tipo==='par'?' (par)':''}</span>`).join('')}
        </div>
      </div>
    `;

    // Mostrar paso 2
    document.getElementById('td-paso-2').style.display = 'block';

    // Cargar datos del tendido
    document.getElementById('td-fecha').value = tend.fecha || '';
    document.getElementById('td-equipo').value = tend.equipo || '';
    document.getElementById('td-observaciones').value = tend.observaciones_generales || '';
    document.getElementById('td-completo').value = tend.completo_en_un_dia ? 'true' : 'false';
    document.getElementById('td-cont-field').style.display = tend.completo_en_un_dia ? 'none' : 'block';
    if (tend.fecha_continuacion) document.getElementById('td-continuacion').value = tend.fecha_continuacion;

    // Limpiar y recargar rollos (manteniendo numero_rollo)
    tdEditando = true;   // sin renglones automáticos ni recálculo de lo ya anotado
    tdCargarRollosBodega().then(() => tdRefrescarListas());   // para que un rollo agregado se pueda elegir de bodega
    document.getElementById('td-rollos-container').innerHTML = '';
    rollosCountTd = 0;
    for (const r of rollos) {
      agregarRolloTendido();
      const rid = rollosCountTd;
      const rowEl = document.getElementById(`trollo-${rid}`);
      if (!rowEl) continue;
      // Guardar el número de rollo original para no invertir numeración al guardar
      rowEl.dataset.numeroOriginal = r.numero_rollo;
      rowEl.dataset.rolloIdRemoto = r.id;
      // Mostrar número real en lugar de "orden"
      const rnumEl = rowEl.querySelector('.rollo-num');
      if (rnumEl) rnumEl.innerHTML = `Rollo / Bulto #${r.numero_rollo} <span class="text-muted" style="font-weight:400">(EDITANDO)</span>`;
      // Poblar campos
      rowEl.querySelectorAll('[data-trollo]').forEach(inp => {
        const f = inp.dataset.tfield;
        if (r[f] !== null && r[f] !== undefined) inp.value = r[f];
        // Lo anotado se respeta tal cual (también un sobrante vacío): no se recalcula al abrir.
        if (f === 'lienzos_salidos' || f === 'yardas_sobrantes') inp.dataset.manual = '1';
      });
      onCapasChange(rid);
    }

    recalcTotalesTendido();

    // Cambiar botón
    const btn = document.getElementById('btn-guardar-tendido');
    btn.textContent = '💾 Guardar cambios';
    btn.onclick = () => guardarEdicionTendido(id);

    mostrarAlerta('tendido','success','Editando tendido. Haga cambios y guarde.');
  } catch(e) {
    alert('Error al cargar tendido: ' + e.message);
  }
}

async function guardarEdicionTendido(id) {
  const fecha = document.getElementById('td-fecha').value;
  if (!fecha) { mostrarAlerta('tendido','error','Fecha obligatoria.'); return; }
  // Los renglones nuevos que quedaron vacíos no se guardan.
  const rollos = [...document.querySelectorAll('.rollo-card')].filter(c => c.dataset.rolloIdRemoto ||
    ['yardas_rollo','lienzos_salidos'].some(f => (c.querySelector(`[data-tfield="${f}"]`).value || '') !== ''));
  if (!rollos.length) { mostrarAlerta('tendido','error','Agregue al menos 1 rollo.'); return; }

  const btn = document.getElementById('btn-guardar-tendido');
  btn.textContent = '⏳ Guardando...';
  btn.disabled = true;

  try {
    const completo = document.getElementById('td-completo').value === 'true';
    await supaUpdate('tendido', id, {
      fecha,
      equipo: document.getElementById('td-equipo').value || null,
      completo_en_un_dia: completo,
      fecha_continuacion: (!completo && document.getElementById('td-continuacion').value) ? document.getElementById('td-continuacion').value : null,
      observaciones_generales: document.getElementById('td-observaciones').value || null,
    });

    // Actualizar rollos existentes, crear los nuevos
    // (En edición no invertimos numeración; respetamos la existente si hay, y asignamos nuevos para los agregados)
    const rolloElems = Array.from(rollos);
    let nextNumero = Math.max(0, ...rolloElems.map(el => parseInt(el.dataset.numeroOriginal || 0))) + 1;

    for (const el of rolloElems) {
      const remoteId = el.dataset.rolloIdRemoto;
      const numero = el.dataset.numeroOriginal ? parseInt(el.dataset.numeroOriginal) : nextNumero++;
      const campos = { tendido_id: id, numero_rollo: numero };
      el.querySelectorAll('[data-trollo]').forEach(inp => {
        const f = inp.dataset.tfield;
        const v = inp.value;
        campos[f] = ['yardas_rollo','lienzos_salidos','yardas_sobrantes'].includes(f) ? (v ? parseFloat(v) : null) : (v || null);
      });
      if (remoteId) {
        await supaUpdate('tendido_rollo', remoteId, campos);
      } else {
        // Rollo agregado al editar: si salió de la lista de bodega, se descuenta igual que en un tendido nuevo.
        const tela = el.dataset.telaId ? tdRollosBodega.find(r => r.id === el.dataset.telaId) : null;
        if (tela) { campos.tela_rollo_id = tela.id; campos.codigo_rollo = tdNombreRollo(tela); campos.color = String(tela.color || '').toUpperCase() || null; }
        else if (el.dataset.telaColor) campos.color = el.dataset.telaColor;
        const creado = await supaFetch('tendido_rollo','POST', campos);
        // Queda marcado como guardado: si algo falla después y se reintenta, no se crea dos veces.
        const nuevoId = Array.isArray(creado) && creado[0] ? creado[0].id : null;
        if (nuevoId) { el.dataset.rolloIdRemoto = nuevoId; el.dataset.numeroOriginal = numero; }
        if (tela) {
          const sob = Math.max(0, Number(campos.yardas_sobrantes) || 0);
          await supaUpdate('tela_rollo', tela.id, { yardas_disponibles: sob, estado: sob > 0 ? 'en_bodega' : 'agotado' });
        }
      }
    }

    tdGuardadoOk = true;   // lo de pantalla ya quedó guardado: al volver a Tendido no se pregunta
    mostrarAlerta('tendido','success','✅ Cambios guardados.');
    setTimeout(() => { tdSalirDeEdicion(); volverNuevo(); }, 1500);
  } catch(e) {
    mostrarAlerta('tendido','error','Error: ' + e.message);
    btn.textContent = '💾 Guardar cambios';
    btn.disabled = false;
  }
}

// ══════════════════════════════════════════════════════════════════════
// PRODUCCIÓN (Fase 1)
