// ── EQUIPOS NAVIDAD ──
// Cada local arma su equipo para la temporada de diciembre. Backend:
// croma-backend /api/navidad-equipos (SQLite). Reglas que valida el backend
// (el front solo las anticipa para avisar antes):
//   - un empleado está en un solo equipo por temporada;
//   - encargado edita solo su local; admin/horarios, todos; jefe/operador, solo lectura;
//   - se pueden sumar personas "a prueba" que no están en la hoja EMPLEADOS.
// Depende de globals de index.html: HORARIOS_BACKEND_URL, getTokenPanel,
// sesionRol, sesionSucursal, toast, copiarAlPortapapeles, descargarImagen.

var nvdTemporada  = String(new Date().getFullYear());
var nvdDatos      = null;   // respuesta del GET
var nvdEmpleados  = null;   // [{nombre, sucursal}] de /api/horarios-semanales/empleados/todos (cacheado)
var nvdModal      = null;   // { modo:'alta'|'editar', sucursal, miembro, tipo:'existente'|'nuevo', elegido }

function nvdEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c];
  });
}
function nvdClave(nombre) {
  return String(nombre || '').replace(/^\d+\s+/, '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
// Mismo criterio de nombre visible que el resto del panel: sin el número de legajo inicial.
function nvdNombre(nombre) { return String(nombre || '').replace(/^\d+\s+/, '').trim(); }

function nvdFetch(metodo, path, body) {
  var opts = { method: metodo, headers: { 'Authorization': 'Bearer ' + getTokenPanel() } };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  return fetch(HORARIOS_BACKEND_URL + '/api/navidad-equipos' + path, opts).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(data) { return { status: r.status, data: data }; });
  });
}
function nvdMensajeError(res) {
  if (res && res.status === 401) return 'Tu sesión venció. Volvé a ingresar.';
  if (res && res.status === 403) return (res.data && res.data.error) || 'No tenés permiso para esta acción.';
  if (res && res.data && res.data.error && res.status >= 400 && res.status < 500) return res.data.error;
  return 'No se pudo completar la operación. Intentá de nuevo.';
}

function nvdPuedeEditar(sucursal) {
  if (!nvdDatos) return false;
  if (nvdDatos.editables === 'todas') return true;
  return (nvdDatos.editables || []).indexOf(sucursal) >= 0;
}

async function cargarNavidad() {
  var cont = document.getElementById('nvdGrid');
  if (!nvdDatos) cont.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Cargando equipos...</p></div>';
  try {
    var res = await nvdFetch('GET', '/?temporada=' + encodeURIComponent(nvdTemporada));
    if (res.status !== 200 || !res.data.ok) throw new Error(nvdMensajeError(res));
    nvdDatos = res.data;
    renderNavidad();
  } catch (e) {
    cont.innerHTML = '<div class="nvd-vacio">' + nvdEsc(e.message || 'No se pudieron cargar los equipos.') + '</div>';
  }
}

function renderNavidad() {
  var d = nvdDatos;
  var selT = document.getElementById('nvdTemporada');
  if (selT && !selT.options.length) {
    var y = new Date().getFullYear();
    [y - 1, y, y + 1].forEach(function(a) {
      var o = document.createElement('option'); o.value = String(a); o.textContent = 'Temporada ' + a; selT.appendChild(o);
    });
  }
  if (selT) selT.value = nvdTemporada;
  document.getElementById('nvdTitulo').textContent = 'Equipos Navidad ' + d.temporada;

  var porSuc = {};
  d.miembros.forEach(function(m) { (porSuc[m.sucursal] = porSuc[m.sucursal] || []).push(m); });
  var nuevos = d.miembros.filter(function(m) { return m.es_nuevo; }).length;
  document.getElementById('nvdResumen').innerHTML =
    '<b>' + d.miembros.length + '</b> personas en <b>' + d.locales.length + '</b> locales' +
    (nuevos ? ' · <b>' + nuevos + '</b> a prueba' : '');

  // El local propio primero (encargado), el resto en el orden oficial.
  var locales = d.locales.slice();
  if (sesionSucursal) {
    locales.sort(function(a, b) { return (b.nombre === sesionSucursal) - (a.nombre === sesionSucursal); });
  }

  document.getElementById('nvdGrid').innerHTML = locales.map(function(l) {
    var miembros = porSuc[l.nombre] || [];
    var editable = nvdPuedeEditar(l.nombre);
    var color = 'var(--suc-' + l.id + ', ' + (l.color || '#333') + ')';
    var filas = miembros.length ? miembros.map(function(m) {
      return '<li class="nvd-miembro">' +
        '<div class="nvd-m-main">' +
          '<span class="nvd-m-nombre">' + nvdEsc(nvdNombre(m.empleado)) + '</span>' +
          (m.puesto ? '<span class="nvd-chip">' + nvdEsc(m.puesto) + '</span>' : '') +
          (m.es_nuevo ? '<span class="nvd-chip nvd-chip-prueba">A prueba</span>' : '') +
        '</div>' +
        ((m.telefono || m.nota) ? '<div class="nvd-m-extra">' +
          (m.telefono ? '<span>' + nvdEsc(m.telefono) + '</span>' : '') +
          (m.nota ? '<span>' + nvdEsc(m.nota) + '</span>' : '') + '</div>' : '') +
        (editable ? '<div class="nvd-m-acciones nvd-no-captura">' +
          '<button class="nvd-icon-btn" data-nvd-editar="' + m.id + '" title="Editar" aria-label="Editar">✎</button>' +
          '<button class="nvd-icon-btn nvd-icon-danger" data-nvd-quitar="' + m.id + '" title="Quitar del equipo" aria-label="Quitar">×</button>' +
        '</div>' : '') +
      '</li>';
    }).join('') : '<li class="nvd-vacio-local">Todavía no cargaron el equipo.</li>';

    return '<section class="nvd-card" id="nvdCard_' + l.id + '" style="--nvd-color:' + color + '">' +
      '<header class="nvd-card-head">' +
        '<div><div class="nvd-card-temp">Navidad ' + nvdEsc(d.temporada) + '</div>' +
        '<h3 class="nvd-card-titulo">' + nvdEsc(l.nombre) + '</h3></div>' +
        '<span class="nvd-card-count">' + miembros.length + '</span>' +
      '</header>' +
      '<ul class="nvd-lista">' + filas + '</ul>' +
      '<footer class="nvd-card-foot nvd-no-captura">' +
        (editable ? '<button class="nvd-btn nvd-btn-primary" data-nvd-agregar="' + nvdEsc(l.nombre) + '">+ Agregar</button>' : '<span class="nvd-solo-lectura">Solo lectura</span>') +
        '<button class="nvd-btn" data-nvd-whatsapp="' + nvdEsc(l.id) + '" ' + (miembros.length ? '' : 'disabled') + '>Copiar para WhatsApp</button>' +
      '</footer>' +
    '</section>';
  }).join('');
}

function nvdMiembroPorId(id) {
  return (nvdDatos && nvdDatos.miembros || []).filter(function(m) { return String(m.id) === String(id); })[0] || null;
}

// ── Copiar imagen del equipo (mismo mecanismo que compartirHorario) ──
async function nvdCopiarWhatsApp(idLocal, btn) {
  var el = document.getElementById('nvdCard_' + idLocal);
  if (!el || typeof html2canvas === 'undefined') return;
  if (btn) btn.disabled = true;
  el.classList.add('nvd-capturando');
  try {
    var canvas = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false });
    el.classList.remove('nvd-capturando');
    var copiado = await copiarAlPortapapeles(canvas);
    if (copiado) {
      toast('📋 Imagen copiada — pegala en WhatsApp Web con Ctrl+V', 'success');
    } else {
      descargarImagen(canvas, 'equipo_navidad_' + idLocal + '_' + nvdDatos.temporada + '.png');
      toast('📥 Imagen descargada — adjuntala en WhatsApp', 'success');
    }
  } catch (e) {
    el.classList.remove('nvd-capturando');
    toast('No se pudo generar la imagen: ' + e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function nvdQuitar(id) {
  var m = nvdMiembroPorId(id);
  if (!m) return;
  if (!confirm('¿Quitar a ' + nvdNombre(m.empleado) + ' del equipo de ' + m.sucursal + '?')) return;
  var res = await nvdFetch('DELETE', '/miembros/' + encodeURIComponent(id));
  if (res.status !== 200) { toast(nvdMensajeError(res)); return; }
  toast('Quitado del equipo', 'success');
  cargarNavidad();
}

// ── Modal alta / edición ──
async function nvdAsegurarEmpleados() {
  if (nvdEmpleados) return nvdEmpleados;
  try {
    var r = await fetch(HORARIOS_BACKEND_URL + '/api/horarios-semanales/empleados/todos', {
      headers: { 'Authorization': 'Bearer ' + getTokenPanel() }
    }).then(function(x) { return x.json(); });
    if (r && r.ok) nvdEmpleados = r.empleados || [];
  } catch (e) { /* se muestra el aviso en la lista */ }
  return nvdEmpleados;
}

function nvdAbrirModal(estado) {
  nvdModal = estado;
  var m = estado.miembro;
  var esAlta = estado.modo === 'alta';
  document.getElementById('nvdModalTitulo').textContent = esAlta ? 'Agregar al equipo' : 'Editar integrante';
  document.getElementById('nvdModalSuc').textContent = esAlta ? estado.sucursal : (m.sucursal + ' · ' + nvdNombre(m.empleado));
  document.getElementById('nvdTabs').style.display = esAlta ? '' : 'none';
  document.getElementById('nvdPanelExistente').style.display = 'none';
  document.getElementById('nvdPanelNuevo').style.display = 'none';
  document.getElementById('nvdPuesto').innerHTML = '<option value="">Sin especificar</option>' +
    (nvdDatos.puestos || []).map(function(p) { return '<option>' + nvdEsc(p) + '</option>'; }).join('');
  document.getElementById('nvdPuesto').value = m ? m.puesto : '';
  document.getElementById('nvdTelefono').value = m ? m.telefono : '';
  document.getElementById('nvdNota').value = m ? m.nota : '';
  document.getElementById('nvdNombreNuevo').value = '';
  document.getElementById('nvdBuscar').value = '';
  document.getElementById('nvdModalError').textContent = '';
  if (esAlta) nvdSetTipo('existente');
  document.getElementById('nvdModal').classList.add('open');
  if (esAlta) setTimeout(function() { document.getElementById('nvdBuscar').focus(); }, 50);
}
function nvdCerrarModal() {
  document.getElementById('nvdModal').classList.remove('open');
  nvdModal = null;
}

function nvdSetTipo(tipo) {
  nvdModal.tipo = tipo;
  nvdModal.elegido = null;
  document.querySelectorAll('#nvdTabs [data-nvd-tipo]').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-nvd-tipo') === tipo);
  });
  document.getElementById('nvdPanelExistente').style.display = tipo === 'existente' ? '' : 'none';
  document.getElementById('nvdPanelNuevo').style.display = tipo === 'nuevo' ? '' : 'none';
  if (tipo === 'existente') { nvdRenderBuscador(); nvdAsegurarEmpleados().then(nvdRenderBuscador); }
  else setTimeout(function() { document.getElementById('nvdNombreNuevo').focus(); }, 30);
}

function nvdRenderBuscador() {
  var lista = document.getElementById('nvdListaEmp');
  if (!nvdModal || nvdModal.tipo !== 'existente') return;
  if (!nvdEmpleados) { lista.innerHTML = '<li class="nvd-li-info">Cargando empleados...</li>'; return; }
  var q = nvdClave(document.getElementById('nvdBuscar').value);
  var tomados = {};
  nvdDatos.miembros.forEach(function(m) { tomados[nvdClave(m.empleado)] = m.sucursal; });
  var vistos = {};
  var items = nvdEmpleados.filter(function(e) {
    var k = nvdClave(e.nombre);
    if (!k || vistos[k]) return false;
    vistos[k] = true;
    return !q || k.indexOf(q) >= 0;
  });
  // Primero los del propio local, después el resto.
  items.sort(function(a, b) {
    var pa = a.sucursal === nvdModal.sucursal ? 0 : 1, pb = b.sucursal === nvdModal.sucursal ? 0 : 1;
    return pa - pb || nvdNombre(a.nombre).localeCompare(nvdNombre(b.nombre));
  });
  if (!items.length) {
    lista.innerHTML = '<li class="nvd-li-info">No hay coincidencias. Si es alguien que están probando, usá "Nuevo a prueba".</li>';
    return;
  }
  lista.innerHTML = items.slice(0, 60).map(function(e) {
    var tomadoEn = tomados[nvdClave(e.nombre)];
    var elegido = nvdModal.elegido && nvdClave(nvdModal.elegido) === nvdClave(e.nombre);
    return '<li><button type="button" class="nvd-emp' + (elegido ? ' sel' : '') + '" data-nvd-emp="' + nvdEsc(e.nombre) + '"' + (tomadoEn ? ' disabled' : '') + '>' +
      '<span>' + nvdEsc(nvdNombre(e.nombre)) + '</span>' +
      '<small>' + (tomadoEn ? 'Ya en ' + nvdEsc(tomadoEn) : nvdEsc(e.sucursal || '')) + '</small>' +
    '</button></li>';
  }).join('');
}

async function nvdGuardar() {
  var err = document.getElementById('nvdModalError');
  err.textContent = '';
  var extra = {
    puesto: document.getElementById('nvdPuesto').value,
    telefono: document.getElementById('nvdTelefono').value.trim(),
    nota: document.getElementById('nvdNota').value.trim(),
  };
  var btn = document.getElementById('nvdGuardar');
  var res;
  if (nvdModal.modo === 'editar') {
    btn.disabled = true;
    res = await nvdFetch('PATCH', '/miembros/' + nvdModal.miembro.id, extra);
  } else {
    var nombre = nvdModal.tipo === 'nuevo' ? document.getElementById('nvdNombreNuevo').value.trim().replace(/\s+/g, ' ') : nvdModal.elegido;
    if (!nombre) { err.textContent = nvdModal.tipo === 'nuevo' ? 'Escribí nombre y apellido.' : 'Elegí un empleado de la lista.'; return; }
    var yaEn = nvdDatos.miembros.filter(function(m) { return nvdClave(m.empleado) === nvdClave(nombre); })[0];
    if (yaEn) { err.textContent = nvdNombre(yaEn.empleado) + ' ya está en el equipo de ' + yaEn.sucursal + '.'; return; }
    btn.disabled = true;
    res = await nvdFetch('POST', '/miembros', {
      temporada: nvdDatos.temporada, sucursal: nvdModal.sucursal, empleado: nombre,
      es_nuevo: nvdModal.tipo === 'nuevo', puesto: extra.puesto, telefono: extra.telefono, nota: extra.nota,
    });
  }
  btn.disabled = false;
  if (res.status !== 200 && res.status !== 201) { err.textContent = nvdMensajeError(res); return; }
  toast(nvdModal.modo === 'editar' ? 'Cambios guardados' : 'Agregado al equipo', 'success');
  nvdCerrarModal();
  cargarNavidad();
}

// ── Eventos (delegados, una sola vez) ──
(function() {
  var grid = document.getElementById('nvdGrid');
  if (!grid) return;
  grid.addEventListener('click', function(ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-nvd-agregar')) nvdAbrirModal({ modo: 'alta', sucursal: b.getAttribute('data-nvd-agregar') });
    else if (b.hasAttribute('data-nvd-editar')) { var m = nvdMiembroPorId(b.getAttribute('data-nvd-editar')); if (m) nvdAbrirModal({ modo: 'editar', miembro: m }); }
    else if (b.hasAttribute('data-nvd-quitar')) nvdQuitar(b.getAttribute('data-nvd-quitar'));
    else if (b.hasAttribute('data-nvd-whatsapp')) nvdCopiarWhatsApp(b.getAttribute('data-nvd-whatsapp'), b);
  });
  document.getElementById('nvdTemporada').addEventListener('change', function() {
    nvdTemporada = this.value; nvdDatos = null; cargarNavidad();
  });
  document.getElementById('nvdTabs').addEventListener('click', function(ev) {
    var b = ev.target.closest('[data-nvd-tipo]');
    if (b && nvdModal) nvdSetTipo(b.getAttribute('data-nvd-tipo'));
  });
  document.getElementById('nvdBuscar').addEventListener('input', function() { if (nvdModal) { nvdModal.elegido = null; nvdRenderBuscador(); } });
  document.getElementById('nvdListaEmp').addEventListener('click', function(ev) {
    var b = ev.target.closest('[data-nvd-emp]');
    if (!b || b.disabled || !nvdModal) return;
    nvdModal.elegido = b.getAttribute('data-nvd-emp');
    nvdRenderBuscador();
  });
  document.getElementById('nvdGuardar').addEventListener('click', nvdGuardar);
  document.getElementById('nvdCancelar').addEventListener('click', nvdCerrarModal);
  document.getElementById('nvdModalCerrar').addEventListener('click', nvdCerrarModal);
  document.getElementById('nvdModal').addEventListener('click', function(ev) { if (ev.target === this) nvdCerrarModal(); });
  document.addEventListener('keydown', function(ev) { if (ev.key === 'Escape' && nvdModal) nvdCerrarModal(); });
})();
