// Perfil (tutor y médico veterinario): datos, celular verificado, documentos aceptados y reportes generales.
import { html, DS, Icon, useState, useEffect, useRef, fechaHora, telBonito, soloDigitos, DOCUMENTO, REPORTE, OTRO_MOTIVO } from './lib.js';
import { api } from './api.js';
import { PageHead, useToast, anotarSinGuardar } from './shell.js';
import { Soporte } from './legal.js';

export function Caja({ titulo, sub, extra, children }) {
  return html`<section class="box">
    <div class="box-head"><div><h2>${titulo}</h2>${sub && html`<p class="small muted" style=${{ marginTop: 2 }}>${sub}</p>`}</div>${extra}</div>
    ${children}
  </section>`;
}

// Envuelve una acción: estado de espera y error visible.
// Si la acción sale bien devuelve su resultado, o `true` cuando no regresa nada: las funciones de la
// base que no devuelven datos (guardar, bloquear, aprobar…) llegan como `null` desde Supabase, y un
// `null` aquí hacía creer a la pantalla que la acción había fallado (no recargaba ni avisaba).
export function useAccion() {
  const [st, setSt] = useState({ ocupado: false, error: null });
  const correr = async (fn) => {
    setSt({ ocupado: true, error: null });
    try { const r = await fn(); setSt({ ocupado: false, error: null }); return r ?? true; }
    catch (e) { setSt({ ocupado: false, error: e.message || 'Algo salió mal. Intenta de nuevo.' }); return false; }
  };
  return [st, correr, () => setSt({ ocupado: false, error: null })];
}

// Guardar con confirmación en el mismo botón: "Guardando…" y luego "✓ Guardado" unos segundos.
// Mientras hay cambios sin guardar, la sección queda anotada para avisar si la persona intenta salir.
export function useGuardado(id, que, pendiente, guardar) {
  const [estado, setEstado] = useState(null);   // null | 'guardando' | 'listo'
  const t = useRef(null);
  const guardarAhora = async () => {
    clearTimeout(t.current);
    setEstado('guardando');
    const ok = await guardar();
    if (!ok) { setEstado(null); return false; }
    setEstado('listo');
    t.current = setTimeout(() => setEstado(null), 2200);
    return true;
  };
  useEffect(() => { anotarSinGuardar(id, pendiente && estado !== 'guardando', que, guardarAhora); });
  useEffect(() => () => { clearTimeout(t.current); anotarSinGuardar(id, false); }, []);
  return [estado, guardarAhora];
}

// hayAlgo: ya hay algo guardado (si no, el botón sin cambios dice "Guardar…" y no "Guardado")
export function BotonGuardar({ pendiente, estado, onClick, texto, listo, hayAlgo = true, children }) {
  let boton;
  if (estado === 'guardando') boton = html`<${DS.Button} disabled=${true}>Guardando…<//>`;
  else if (estado === 'listo') boton = html`<${DS.Button} className="btn-listo" onClick=${onClick}><${Icon} name="check" />${listo}<//>`;
  else if (!pendiente && hayAlgo) boton = html`<${DS.Button} variant="secondary" className="btn-sin-cambios" onClick=${onClick}><${Icon} name="check" />Guardado<//>`;
  else boton = html`<${DS.Button} variant=${pendiente ? 'primary' : 'secondary'} onClick=${onClick}>${texto}<//>`;
  return html`<div class="row guardar-row">${boton}
    ${pendiente && !estado && html`<span class="sin-guardar small" role="status"><span class="sin-guardar-punto" aria-hidden="true"></span>Tienes cambios sin guardar</span>`}
    ${children}</div>`;
}

// Celular: por ahora se verifica a mano. El tutor nos escribe por WhatsApp desde su número
// (con un mensaje ya escrito que incluye su correo) y en el Panel se marca como verificado.
// A los médicos veterinarios se les confirma en la videollamada de alta.
// Cuando haya código automático (ver README, "verificar el celular con código por WhatsApp"),
// api.pedirCodigo / api.verificarCodigo siguen disponibles.
const cfgApp = window.LV_CONFIG || {};
const SOPORTE_WA = String(cfgApp.verificarWhatsapp || cfgApp.soporteWhatsapp || '').replace(/\D/g, '');
const enlaceVerificar = (correo) => `https://wa.me/52${SOPORTE_WA}?text=${encodeURIComponent(`Hola, quiero verificar mi cuenta de LilieVET. Mi correo es ${correo}`)}`;

function Celular({ perfil, onPerfil }) {
  const toast = useToast();
  const [tel, setTel] = useState(perfil.telefono);
  const [st, correr] = useAccion();
  const telOk = soloDigitos(tel).length === 10;
  const cambio = soloDigitos(tel) !== perfil.telefono;
  const esMvz = perfil.rol === 'mvz';
  const guardar = async () => {
    if (await correr(() => api.guardarTelefono(tel))) { await onPerfil(); toast(esMvz ? 'Celular guardado.' : 'Celular guardado. Ahora confírmalo por WhatsApp.'); }
  };
  return html`<${Caja} titulo="Celular" sub="Lo usamos para avisarte de tus consultas. La otra parte solo lo ve 24 horas antes de la consulta confirmada (o al confirmarse, si falta menos)."
      extra=${perfil.telefono_verificado ? html`<${DS.Badge} tone="verificado">Verificado<//>` : html`<${DS.Badge} tone="pendiente">Sin verificar<//>`}>
    <div class="stack">
      <${DS.Field} label="Celular a 10 dígitos" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength=${14} value=${tel} onChange=${(e) => setTel(e.target.value)} />
      ${cambio && html`<div class="row">
        <${DS.Button} onClick=${guardar} disabled=${st.ocupado || !telOk}>${st.ocupado ? 'Guardando…' : 'Guardar celular'}<//>
        ${perfil.telefono_verificado && html`<span class="small muted">Si cambias de número, hay que verificarlo otra vez.</span>`}
      </div>`}
      ${!cambio && !perfil.telefono_verificado && (esMvz
        ? html`<${DS.Notice} tone="info">Lo confirmamos en la videollamada de verificación de tu cuenta.<//>`
        : html`<${DS.Notice} tone="info" title="Confirma tu celular.">Mándanos el mensaje por WhatsApp desde este número. Se verifica al instante y te contestamos por ahí; después recarga esta página para solicitar consultas.<//>
          ${SOPORTE_WA && html`<div><a class="lv-btn lv-btn-primary" href=${enlaceVerificar(perfil.correo)} target="_blank" rel="noopener noreferrer">Enviar mensaje por WhatsApp</a></div>`}`)}
      ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
    </div>
  <//>`;
}

function Nombre({ perfil, onPerfil }) {
  const toast = useToast();
  const fijo = perfil.rol === 'mvz' && perfil.mvz && perfil.mvz.estado !== 'pendiente';
  const [n, setN] = useState(perfil.nombre);
  const [a, setA] = useState(perfil.apellidos);
  const [st, correr] = useAccion();
  const guardar = async () => { if (await correr(() => api.guardarNombre(n, a))) { await onPerfil(); toast('Datos guardados.'); } };
  return html`<${Caja} titulo="Tus datos">
    <div class="stack">
      <div class="field-row">
        <${DS.Field} label="Nombre" maxLength=${60} value=${n} disabled=${fijo} onChange=${(e) => setN(e.target.value)} />
        <${DS.Field} label="Apellidos" maxLength=${80} value=${a} disabled=${fijo} onChange=${(e) => setA(e.target.value)} />
      </div>
      <${DS.Field} label="Correo" value=${perfil.correo} disabled=${true} hint=${fijo ? 'Tu nombre ya se verificó contra tu cédula. Si hay que corregirlo, escríbenos.' : undefined} />
      ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
      ${!fijo && html`<div><${DS.Button} variant="secondary" onClick=${guardar} disabled=${st.ocupado || !n.trim() || !a.trim() || (n === perfil.nombre && a === perfil.apellidos)}>Guardar<//></div>`}
    </div>
  <//>`;
}

// Motivo de cancelación: opciones fijas + "Otro motivo". onCambio recibe el texto a guardar ('' si falta algo).
// otroObligatorio: con "Otro motivo" hay que escribir al menos 5 caracteres; si no, el texto es opcional.
export function ElegirMotivo({ opciones, onCambio, otroObligatorio = true }) {
  const [elegido, setElegido] = useState('');
  const [texto, setTexto] = useState('');
  const emitir = (e, t) => {
    if (e !== OTRO_MOTIVO) return onCambio(e);
    const limpio = t.trim();
    onCambio(otroObligatorio ? (limpio.length >= 5 ? limpio : '') : (limpio ? OTRO_MOTIVO + ': ' + limpio : OTRO_MOTIVO));
  };
  const elegir = (v) => { setElegido(v); emitir(v, texto); };
  return html`<div class="stack-sm">
    <span class="small"><b>¿Por qué cancelas?</b></span>
    <div class="row">${[...opciones, { label: OTRO_MOTIVO, valor: OTRO_MOTIVO }].map((o) => html`<${DS.Chip} key=${o.valor} checked=${elegido === o.valor} onChange=${() => elegir(o.valor)}>${o.label}<//>`)}</div>
    ${elegido === OTRO_MOTIVO && html`<${DS.Field} label=${otroObligatorio ? 'Escribe el motivo' : 'Cuéntanos (opcional)'} maxLength=${280} value=${texto}
      onChange=${(e) => { setTexto(e.target.value); emitir(OTRO_MOTIVO, e.target.value); }} />`}
  </div>`;
}

export function FormReporte({ solicitudId = null, tipos, onListo, titulo = 'Enviar un reporte' }) {
  const [tipo, setTipo] = useState(tipos[0]);
  const [detalle, setDetalle] = useState('');
  const [st, correr] = useAccion();
  const [listo, setListo] = useState(false);
  const enviar = async (e) => {
    e.preventDefault();
    if (await correr(() => api.reportar(solicitudId, tipo, detalle))) { setListo(true); setDetalle(''); onListo && onListo(); }
  };
  if (listo) return html`<${DS.Notice} tone="exito" title="Recibimos tu reporte.">Lo revisamos y te respondemos aquí mismo y por correo.<//>`;
  return html`<form class="stack" onSubmit=${enviar}>
    <strong class="section-title">${titulo}</strong>
    ${tipos.length > 1 && html`<${DS.Field} as="select" label="¿De qué se trata?" value=${tipo} onChange=${(e) => setTipo(e.target.value)} options=${tipos.map((t) => ({ value: t, label: REPORTE[t] }))} />`}
    <${DS.Field} as="textarea" label="Cuéntanos qué pasó" maxLength=${1000} value=${detalle} onChange=${(e) => setDetalle(e.target.value)}
      hint=${tipo === 'datos_personales' ? 'Dinos qué necesitas: conocer tus datos, corregirlos o eliminarlos (al menos 10 caracteres). No escribas datos de salud ni contraseñas.' : 'Entre 10 y 1,000 caracteres. No escribas contraseñas ni datos de tarjetas.'} />
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
    <div><${DS.Button} type="submit" variant="secondary" disabled=${st.ocupado || detalle.trim().length < 10}>${st.ocupado ? 'Enviando…' : 'Enviar reporte'}<//></div>
  </form>`;
}

// Finalidades opcionales del Aviso de Privacidad (4): se aceptan o no y se cambian aquí cuando quieras
function Novedades({ perfil, onPerfil }) {
  const toast = useToast();
  const [st, correr] = useAccion();
  const cambiar = async (e) => {
    const v = e.target.checked;
    if (await correr(() => api.guardarNovedades(v))) { toast(v ? 'Listo: te enviaremos novedades.' : 'Listo: ya no te enviaremos novedades.'); onPerfil && (await onPerfil().catch(() => {})); }
  };
  return html`<${Caja} titulo="Comunicaciones opcionales" sub="Negarte no afecta tu cuenta. También puedes darte de baja respondiendo BAJA por WhatsApp o escribiendo a hola@lilievet.com.">
    <label class="check"><input type="checkbox" checked=${!!perfil.novedades} disabled=${st.ocupado} onChange=${cambiar} />
      <span>Quiero recibir novedades, promociones y contenido sobre cuidado de mascotas, y que me contacten para entrevistas del piloto.</span></label>
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
  <//>`;
}

export function Perfil({ perfil, onPerfil }) {
  const [st, correr] = useAccion();
  return html`<div class="page page-narrow">
    <${PageHead} titulo="Perfil" sub=${perfil.rol === 'mvz' ? 'Tu cuenta de médico veterinario.' : 'Tu cuenta.'} />
    <${Nombre} perfil=${perfil} onPerfil=${onPerfil} />
    <${Celular} perfil=${perfil} onPerfil=${onPerfil} />
    <${Novedades} perfil=${perfil} onPerfil=${onPerfil} />
    <${Caja} titulo="Documentos que aceptaste" sub="Guardamos la fecha, la hora y la versión de cada aceptación.">
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Documento</th><th>Versión</th><th>Aceptado</th></tr></thead>
        <tbody>${perfil.aceptaciones.map((a, i) => html`<tr key=${i}><td>${DOCUMENTO[a.documento] || a.documento}</td><td class="nw">${a.version}</td><td class="nw">${fechaHora(a.aceptado_at)}</td></tr>`)}</tbody>
      </table></div>
    <//>
    <${Caja} titulo="Ayuda y datos personales">
      <div class="stack">
        <${FormReporte} tipos=${['otro', 'datos_personales']} titulo="Escríbenos" />
        <${Soporte} />
      </div>
    <//>
    <${Caja} titulo="Seguridad" sub="Si perdiste tu teléfono o entraste desde un equipo que no es tuyo.">
      <div class="stack-sm">
        ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
        <div class="row">
          <${DS.Button} variant="secondary" disabled=${st.ocupado} onClick=${() => correr(() => api.salirDeTodos())}><${Icon} name="logout" /> Cerrar sesión en todos mis dispositivos<//>
        </div>
      </div>
    <//>
  </div>`;
}
