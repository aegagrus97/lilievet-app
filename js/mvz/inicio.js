// Solicitudes del médico veterinario: aceptar o rechazar, consultas confirmadas con contacto, cancelar y reagendar.
import { html, Contacto, DS, Icon, useState, useEffect, SERVICIO, ESPECIE, HORAS, bloqueTxt, ventana, falta, telBonito, money, hoyISO, fechaHora, mascotaTxt, MOTIVOS_MVZ, MOTIVOS_DOMICILIO, SIN_ADVERTENCIA } from '../lib.js';
import { api } from '../api.js';
import { PageHead, useDatos, ir, useToast, ErrorCarga, Cargando } from '../shell.js';
import { Caja, useAccion, FormReporte, ElegirMotivo } from '../cuenta.js';

const H = 36e5;

// Lo que falta para aparecer ante los tutores
export function pendientesAlta(perfil) {
  const m = perfil.mvz;
  return [
    ['Número de cédula profesional', !!m.cedula, 'servicios'],
    ['Al menos un precio', !!(m.precio_consulta || m.precio_vacunacion || m.precio_desparasitacion), 'servicios'],
    ['Aceptar compartir tu celular con tutores confirmados', m.comparte_telefono, 'servicios'],
    ['Zonas donde atiendes', m.zonas.length > 0, 'agenda'],
    ['Horario semanal', m.horario.length > 0, 'agenda'],
  ];
}

// Plazo para contactar al médico después de completar su información. Lo decide LilieVET (dic 2026).
const DIAS_CONTACTO = 3;

// Avance del alta, arriba de Agenda y Servicios mientras la cuenta no está aprobada.
// Se actualiza solo al guardar (el perfil se recarga) y lleva a lo que falta.
export function AvanceAlta({ perfil, aqui }) {
  const m = perfil.mvz;
  if (!m || m.estado !== 'pendiente') return null;
  const lista = pendientesAlta(perfil);
  const listos = lista.filter((x) => x[1]).length;
  const falta = lista.filter((x) => !x[1]);
  if (!falta.length) return html`<div class="avance-alta ok" role="status">
    <p class="avance-t"><${Icon} name="check" />Tu información está completa</p>
    <p class="small">Te contactamos por WhatsApp o llamada en máximo ${DIAS_CONTACTO} días hábiles para agendar la videollamada. <a href="#/solicitudes">Ver tu alta</a></p>
  </div>`;
  const sig = falta.find((x) => x[2] !== aqui) || falta[0];
  return html`<div class="avance-alta" role="status">
    <div class="spread">
      <div><p class="avance-t">Tu alta: ${listos} de ${lista.length} listos</p>
        <p class="small">Te falta: ${falta.map((x) => x[0]).join(' · ')}</p></div>
      ${sig[2] !== aqui && html`<${DS.Button} size="sm" variant="secondary" onClick=${() => ir(sig[2])}>Completar<//>`}
    </div>
    <div class="lv-steps-bars" role="progressbar" aria-valuemin="0" aria-valuemax=${lista.length} aria-valuenow=${listos}>
      ${lista.map((x, i) => html`<i key=${i} class=${i < listos ? 'on' : undefined}></i>`)}</div>
  </div>`;
}


function Alta({ perfil }) {
  const m = perfil.mvz;
  const lista = pendientesAlta(perfil);
  const completo = lista.every((x) => x[1]);
  const corregir = !!m.cedula_por_corregir;
  const paso = completo ? 2 : 1;
  const faltan = lista.filter((x) => !x[1]).length;
  return html`<div class="page page-narrow">
    <${PageHead} titulo="Tu alta" sub="Tu cuenta todavía no está activa: los tutores aún no ven tu perfil ni pueden agendar contigo." />
    ${corregir && m.estado !== 'suspendido' && html`<${DS.Notice} tone="error" title="Te pedimos corregir tu número de cédula.">
      No pudimos verificarla en el Registro Nacional de Profesionistas. Escríbela de nuevo en Servicios y guarda los cambios. <a href="#/servicios">Corregir cédula</a><//>`}
    ${m.estado === 'suspendido'
      ? html`<${DS.Notice} tone="error" title="Tu cuenta está en pausa.">Por ahora no recibes solicitudes. Escríbenos para revisarla.<//>`
      : html`<${DS.Steps} total=${3} current=${paso} label=${completo ? 'Videollamada de verificación' : 'Completa tu información'} />
        ${completo
          ? html`<${DS.Notice} tone="info" title="Recibimos tu información. Ahora nos toca a nosotros.">
              En máximo ${DIAS_CONTACTO} días hábiles te escribimos por WhatsApp o te llamamos al ${telBonito(perfil.telefono)} para agendar una videollamada breve,
              donde confirmamos tu identidad y tu cédula. Ten a la mano tu identificación oficial y tu cédula profesional: solo las vemos en la videollamada, no guardamos copia.<//>`
          : html`<${DS.Notice} tone="alerta" title=${`Te ${faltan === 1 ? 'falta 1 dato' : `faltan ${faltan} datos`} para seguir.`}>
              Cuando termines, en máximo ${DIAS_CONTACTO} días hábiles te contactamos por WhatsApp o llamada para agendar la videollamada de verificación.<//>`}`}
    <section class="box stack-sm">
      <h3 class="alta-h"><span class=${'alta-n' + (completo ? ' ok' : '')}>${completo ? html`<${Icon} name="check" />` : '1'}</span>Completa tu información</h3>
      <ul class="checklist">
        ${lista.map(([txt, ok, a]) => html`<li key=${txt} class=${ok ? 'ok' : 'falta'}><${Icon} name=${ok ? 'check' : 'alert'} /><div><b class="small" style=${{ fontWeight: 600 }}>${txt}</b></div>
          ${!ok && html`<${DS.Button} size="sm" variant="secondary" onClick=${() => ir(a)}>Completar<//>`}</li>`)}
      </ul>
    </section>
    <section class="box stack-sm">
      <h3 class="alta-h"><span class="alta-n">2</span>Videollamada de verificación</h3>
      <div class="spread"><p class="small muted">Te contactamos por WhatsApp o llamada en máximo ${DIAS_CONTACTO} días hábiles después de completar tu información, para agendarla. Dura unos minutos.</p>
        <${DS.Badge} tone=${completo ? 'en-camino' : 'neutral'}>${completo ? 'En revisión' : 'Después del paso 1'}<//></div>
    </section>
    <section class="box stack-sm">
      <h3 class="alta-h"><span class="alta-n">3</span>Tu perfil se activa</h3>
      <div class="spread"><p class="small muted">Te avisamos por correo y en la app. Desde ese momento los tutores pueden ver tu perfil y mandarte solicitudes.</p>
        <${DS.Badge} tone="neutral">Al aprobarte<//></div>
    </section>
    <p class="small muted">Mientras tanto puedes ajustar tu horario, zonas y precios cuando quieras; se publican hasta que tu cuenta esté activa.
      Los mensajes sobre tu alta llegan a tu correo y a <a href="#/avisos">Avisos</a>. ¿Dudas? <a href="mailto:hola@lilievet.com">hola@lilievet.com</a></p>
  </div>`;
}

function Reagendar({ s, onListo }) {
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('10');
  const [st, correr] = useAccion();
  const enviar = async () => {
    const inicia = new Date(`${fecha}T${String(hora).padStart(2, '0')}:00:00-06:00`).toISOString();
    if (await correr(() => api.proponerReagenda(s.id, inicia))) onListo();
  };
  return html`<div class="sub-box stack-sm">
    <p><b>Proponer otro horario</b></p>
    <p class="small muted">${s.estado === 'por_pagar' ? 'El tutor todavía no paga: si acepta el cambio, paga la cuota para el nuevo horario. ' : 'Si puedes, acuérdalo antes con el tutor. '}Él lo acepta en la app y la consulta se mueve. El horario se puede cambiar una sola vez y dentro de los 30 días siguientes a la fecha original.</p>
    <div class="field-row">
      <${DS.Field} label="Día" type="date" min=${hoyISO()} value=${fecha} onChange=${(e) => setFecha(e.target.value)} />
      <${DS.Field} as="select" label="Bloque" value=${hora} onChange=${(e) => setHora(e.target.value)} options=${HORAS.map((h) => ({ value: String(h), label: bloqueTxt(h) }))} />
    </div>
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
    <div><${DS.Button} size="sm" disabled=${st.ocupado || !fecha} onClick=${enviar}>Enviar propuesta<//></div>
  </div>`;
}

function Oferta({ s, precio, recargar }) {
  const toast = useToast();
  const [st, correr] = useAccion();
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const min = Math.round((new Date(s.oferta.vence_at) - Date.now()) / 60000);
  const responder = async (acepta) => {
    const r = await correr(() => api.responderSolicitud(s.id, acepta));
    if (r) { toast(r.resultado === 'aceptada' ? 'Aceptada. Avisamos al tutor para que pague la cuota.' : r.resultado === 'vencida' ? 'El tiempo para responder ya había vencido.' : 'Solicitud rechazada.', { sparks: r.resultado === 'aceptada' }); recargar(); }
  };
  return html`<article class="lv-req lv-req-nueva" style=${{ maxWidth: 'none' }}>
    <div class="lv-req-head"><${DS.Badge} tone="nuevo">Nueva<//>
      <span class=${'lv-req-timer' + (min <= 10 ? ' lv-req-timer-low' : '')}>Te quedan <b>${falta(s.oferta.vence_at)}</b> para responder</span></div>
    <div><h3 class="lv-req-title">${SERVICIO[s.servicio]} · ${mascotaTxt(s).toLowerCase()}</h3>
      ${s.motivo && html`<p class="lv-req-detail" style=${{ color: 'var(--ink)' }}><b>Lo que cuenta el tutor:</b> ${s.motivo}</p>`}
      <p class="lv-req-detail">Verás el nombre, el celular y el domicilio del tutor 24 horas antes de la consulta confirmada (o al confirmarse, si falta menos).</p></div>
    <div class="lv-req-rows">
      <div class="lv-req-row"><${Icon} name="clock" /><span>${ventana(s.inicia_at, s.termina_at)}</span></div>
      <div class="lv-req-row"><${Icon} name="pin" /><span>${s.colonia}, ${s.alcaldia}</span></div>
    </div>
    ${precio && html`<p class="lv-req-earn">Cobras directo al tutor: <b>${money(precio)}</b>${s.servicio === 'consulta' ? '' : ' o más, según lo que apliques'}</p>`}
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
    <div class="lv-req-foot">
      <${DS.Button} variant="secondary" disabled=${st.ocupado} onClick=${() => responder(false)}>Rechazar<//>
      <${DS.Button} disabled=${st.ocupado} onClick=${() => responder(true)}>Aceptar<//>
    </div>
  </article>`;
}

// Al llegar, el médico escribe el código que le da el tutor: queda la prueba de la visita
function Llegada({ s, recargar }) {
  const toast = useToast();
  const [codigo, setCodigo] = useState('');
  const [st, correr] = useAccion();
  const [mal, setMal] = useState(false);
  const registrar = async () => {
    setMal(false);
    const r = await correr(() => api.registrarLlegada(s.id, codigo));
    if (!r) return;
    if (r.ok === false) { setMal(true); return; }
    toast('Llegada registrada.'); recargar();
  };
  if (s.llegada_at) return html`<p class="small muted">Registraste tu llegada el ${fechaHora(s.llegada_at)}.</p>`;
  if (!s.puede_registrar_llegada) return s.estado === 'confirmada' ? html`<p class="small muted">Al llegar, pídele al tutor su <b>código de visita</b> de 4 números y escríbelo aquí. Es tu prueba de que acudiste.</p>` : null;
  return html`<div class="sub-box stack-sm">
    <p class="small"><b>Registra tu llegada.</b> Pídele al tutor su código de visita (4 números) y escríbelo aquí. Es tu prueba de que acudiste si hay un reclamo.</p>
    <div class="row" style=${{ alignItems: 'flex-end' }}>
      <${DS.Field} label="Código de visita" inputMode="numeric" maxLength=${4} value=${codigo} onChange=${(e) => { setCodigo(e.target.value.replace(/\D/g, '').slice(0, 4)); setMal(false); }} />
      <${DS.Button} size="sm" disabled=${st.ocupado || codigo.length !== 4} onClick=${registrar}>${st.ocupado ? 'Revisando…' : 'Registrar llegada'}<//>
    </div>
    ${mal && html`<${DS.Notice} tone="error">El código no coincide. Pídeselo de nuevo al tutor.<//>`}
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
  </div>`;
}

// Reporte del tutor (no se presentó / reembolso): el médico cuenta su versión antes de que el Panel decida
function VersionReporte({ r, recargar }) {
  const toast = useToast();
  const [texto, setTexto] = useState('');
  const [st, correr] = useAccion();
  const enviar = async () => { if (await correr(() => api.responderReporteMvz(r.id, texto))) { toast('Enviamos tu versión. La revisamos antes de decidir.'); recargar(); } };
  const tipo = r.tipo === 'inasistencia_mvz' ? 'El tutor reportó que no te presentaste.' : 'El tutor pidió un reembolso.';
  return html`<div class="sub-box stack-sm">
    <p class="small"><b>${tipo}</b> "${r.detalle}"</p>
    ${r.version_medico
      ? html`<p class="small"><b>Tu versión</b> (enviada el ${fechaHora(r.version_medico_at)}): ${r.version_medico}</p><p class="small muted">La revisamos antes de decidir.</p>`
      : Date.now() > new Date(r.created_at).getTime() + 48 * H
        ? html`<p class="small muted">Ya pasó el plazo de 48 horas para enviar tu versión. Lo revisamos con la información que tenemos.</p>`
      : html`<p class="small">Cuéntanos qué pasó antes del ${fechaHora(new Date(new Date(r.created_at).getTime() + 48 * H))}. Lo revisamos antes de decidir.</p>
        <${DS.Field} as="textarea" label="Tu versión" maxLength=${1000} value=${texto} onChange=${(e) => setTexto(e.target.value)}
          hint=${texto.trim().length < 10 ? `Escribe al menos 10 caracteres para poder enviarla (llevas ${texto.trim().length}).` : 'Máximo 1,000 caracteres.'} />
        ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
        <div class="row"><${DS.Button} size="sm" disabled=${st.ocupado || texto.trim().length < 10} onClick=${enviar}>Enviar mi versión<//></div>`}
  </div>`;
}

function Consulta({ s, recargar, advertencias = 0, onPerfil }) {
  const toast = useToast();
  const [modo, setModo] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [st, correr] = useAccion();
  const c = s.contacto;
  const empezo = Date.now() >= new Date(s.inicia_at).getTime();
  // Carta 12.2 (e): solo cuenta como inasistencia cancelar una consulta confirmada con menos de 24 h
  const cuentaComoInasistencia = s.estado === 'confirmada' && new Date(s.inicia_at).getTime() - Date.now() < 24 * H;
  const puedeCambiar = ['por_pagar', 'confirmada'].includes(s.estado) && s.reagendas < 1 && !s.reagenda_propuesta_at && !empezo && !s.llegada_at;
  const cancelar = async () => { if (await correr(() => api.cancelarComoMvz(s.id, motivo))) { toast('Consulta cancelada. Avisamos al tutor.'); recargar(); onPerfil && onPerfil().catch(() => {}); } };
  // Cláusula 7.3: ya está en el domicilio y no puede atender por causa del tutor o de la mascota: no se reembolsa
  // (el código de visita no es obligatorio; si lo registró, sirve de prueba si el tutor reclama)
  const puedeCerrarAqui = ['confirmada', 'realizada'].includes(s.estado) && Date.now() >= new Date(s.inicia_at).getTime() - H && Date.now() <= new Date(s.termina_at).getTime() + 6 * H;
  const cerrarAqui = async () => { if (await correr(() => api.cerrarEnDomicilio(s.id, motivo))) { toast('Consulta cerrada. Avisamos al tutor.'); recargar(); } };
  const responder = async (acepta) => { if (await correr(() => api.responderReagenda(s.id, acepta))) { toast(acepta ? 'Nuevo horario confirmado. Avisamos al tutor.' : 'Se conserva el horario actual. Avisamos al tutor.'); recargar(); } };
  const badge = { por_pagar: ['pendiente', 'Esperando pago del tutor'], confirmada: ['verificado', 'Confirmada'], realizada: ['completado', 'Realizada'] }[s.estado] || ['neutral', 'Cerrada'];
  return html`<article class="box stack">
    <div class="spread" style=${{ alignItems: 'flex-start' }}>
      <div><h3 class="section-title">${SERVICIO[s.servicio]} · ${c?.mascota || ESPECIE[s.especie].toLowerCase()}</h3>
        <p style=${{ marginTop: 2 }}>${ventana(s.inicia_at, s.termina_at)}</p><p class="small muted">${s.colonia}, ${s.alcaldia}</p>
        <p class="small muted">${mascotaTxt(s)}</p></div>
      <${DS.Badge} tone=${badge[0]}>${badge[1]}<//>
    </div>
    ${s.motivo && html`<p class="small"><b>Lo que cuenta el tutor:</b> ${s.motivo}</p>`}
    ${s.estado === 'por_pagar' && html`<p class="small muted">Cuando el tutor pague la cuota de servicio, la consulta queda confirmada. Sus datos (nombre, celular y domicilio) aparecen aquí 24 horas antes de la consulta, o al confirmarse si falta menos. Si no paga a tiempo, el horario se libera solo.</p>`}
    ${s.estado === 'confirmada' && !c && html`<p class="small muted">Consulta confirmada. Los datos del tutor aparecen aquí el ${fechaHora(new Date(new Date(s.inicia_at).getTime() - 24 * H))}, 24 horas antes de la consulta.</p>`}
    ${c && html`<dl class="datos sub-box">
      <dt>Tutor</dt><dd>${c.nombre}</dd>
      <dt>Celular</dt><dd><${Contacto} tel=${c.telefono} /></dd>
      <dt>Domicilio</dt><dd>${c.calle_numero}, ${s.colonia}, ${s.alcaldia}, C.P. ${c.cp}</dd>
      ${c.referencias && html`<dt>Referencias</dt><dd>${c.referencias}</dd>`}
      <dt>Cobras</dt><dd>${money(s.precio_servicio)}${s.servicio === 'consulta' ? '' : ' o más'}, directo al tutor</dd>
    </dl>`}
    ${c && html`<p class="small muted">Usa estos datos solo para atender esta consulta. Se ocultan tres días después.</p>`}
    ${['confirmada', 'realizada'].includes(s.estado) && html`<${Llegada} s=${s} recargar=${recargar} />`}
    ${(s.reportes_tutor || []).filter((r) => r.estado === 'abierto').map((r) => html`<${VersionReporte} key=${r.id} r=${r} recargar=${recargar} />`)}
    ${(s.reportes_tutor || []).length > 0 && !(s.reportes_tutor || []).some((r) => r.estado === 'abierto') && html`<p class="small muted">${s.reportes_tutor.length > 1 ? 'Los reportes del tutor sobre esta consulta ya se resolvieron.' : 'El reporte del tutor sobre esta consulta ya se resolvió.'}</p>`}
    ${s.reagenda_propuesta_at && s.reagenda_por !== 'tutor' && html`<${DS.Notice} tone="info">Propusiste mover la consulta a: ${ventana(s.reagenda_propuesta_at, new Date(new Date(s.reagenda_propuesta_at).getTime() + 2 * H))}. Falta que el tutor responda.<//>`}
    ${s.reagenda_propuesta_at && s.reagenda_por === 'tutor' && html`<${DS.Notice} title="El tutor pide otro horario.">
      ${ventana(s.reagenda_propuesta_at, new Date(new Date(s.reagenda_propuesta_at).getTime() + 2 * H))}. Lo eligió entre tus horarios libres. Si no te acomoda, se conserva el horario actual.
      <div class="row" style=${{ marginTop: 8 }}>
        <${DS.Button} size="sm" disabled=${st.ocupado} onClick=${() => responder(true)}>Aceptar cambio<//>
        <${DS.Button} size="sm" variant="secondary" disabled=${st.ocupado} onClick=${() => responder(false)}>Conservar horario<//>
      </div><//>`}
    ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
    ${modo === 'reagendar' && html`<${Reagendar} s=${s} onListo=${() => { setModo(null); toast('Propuesta enviada al tutor.'); recargar(); }} />`}
    ${modo === 'cancelar' && html`<div class="sub-box stack-sm">
      <p><b>¿Cancelar esta consulta?</b></p><p class="small">${s.estado === 'por_pagar'
        ? 'El tutor todavía no ha pagado, así que no se le cobra nada. Le avisamos que cancelaste para que pueda pedir otra consulta.'
        : 'Al tutor se le reembolsa la cuota de servicio completa.'}${puedeCambiar ? ' Si puedes atender otro día, mejor propón otro horario.' : ''}</p>
      <${ElegirMotivo} opciones=${s.estado === 'confirmada' ? MOTIVOS_MVZ : MOTIVOS_MVZ.slice(1)} onCambio=${setMotivo} />
      <p class="small muted">El tutor verá el motivo.</p>
      ${motivo && cuentaComoInasistencia && !SIN_ADVERTENCIA.includes(motivo) && html`<${DS.Notice} tone="error">${advertencias + 1 >= 3
        ? html`<b>Con esta cancelación tu cuenta se suspende.</b> Faltan menos de 24 horas, así que sería tu tercera inasistencia en 3 meses.`
        : html`Faltan menos de 24 horas, así que esta cancelación cuenta como <b>inasistencia ${advertencias + 1} de 3</b> (últimos 3 meses). A la tercera tu cuenta se suspende.`}<//>`}
      <div class="row"><${DS.Button} size="sm" disabled=${st.ocupado || motivo.trim().length < 5} onClick=${cancelar}>Sí, cancelar<//><${DS.Button} size="sm" variant="secondary" onClick=${() => setModo(null)}>No<//></div>
    </div>`}
    ${modo === 'reporte' && html`<div class="sub-box"><${FormReporte} solicitudId=${s.id} tipos=${['tutor_ausente', 'otro']} onListo=${recargar} /></div>`}
    ${modo === 'no_atendi' && html`<div class="sub-box stack-sm">
      <p class="small"><b>¿Por qué no fue posible atender?</b></p>
      <div class="row">${MOTIVOS_DOMICILIO.map((m) => html`<${DS.Chip} key=${m} checked=${motivo === m} onChange=${() => setMotivo(m)}>${m}<//>`)}</div>
      <p class="small muted">Según la cláusula 7.3 de los Términos, en estos casos la cuota del tutor no se reembolsa y no cuenta como inasistencia. El tutor verá el motivo y puede enviar un reporte si no está de acuerdo${s.llegada_at ? '; tu llegada registrada con el código sirve de prueba' : '. Si aún no registras el código de visita, regístralo antes: es tu prueba si el tutor reclama'}. Si es por otra razón, usa “Reportar un problema”.</p>
      ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
      <div class="row"><${DS.Button} size="sm" disabled=${st.ocupado || !MOTIVOS_DOMICILIO.includes(motivo)} onClick=${cerrarAqui}>Cerrar sin atender<//><${DS.Button} size="sm" variant="secondary" onClick=${() => setModo(null)}>Volver<//></div>
    </div>`}
    ${!modo && ['por_pagar', 'confirmada', 'realizada'].includes(s.estado) && html`<div class="row">
      ${puedeCambiar && html`<${DS.Button} size="sm" variant="secondary" onClick=${() => setModo('reagendar')}>Proponer otro horario<//>`}
      ${s.estado !== 'realizada' && !s.llegada_at && !empezo && html`<${DS.Button} size="sm" variant="ghost" onClick=${() => { setMotivo(''); setModo('cancelar'); }}>Cancelar consulta<//>`}
      ${puedeCerrarAqui && html`<${DS.Button} size="sm" variant="secondary" onClick=${() => { setMotivo(''); setModo('no_atendi'); }}>No fue posible atender<//>`}
      ${empezo && s.estado !== 'por_pagar' && html`<${DS.Button} size="sm" variant="ghost" onClick=${() => setModo('reporte')}>Reportar un problema<//>`}
    </div>`}
  </article>`;
}

export function SolicitudesMvz({ perfil, onPerfil, onConteos }) {
  const { datos, error, recargar } = useDatos(() => api.solicitudesMvz(), []);
  useEffect(() => { const t = setInterval(recargar, 60000); return () => clearInterval(t); }, [recargar]);
  useEffect(() => { onPerfil && onPerfil().catch(() => {}); }, []);
  const ofertas = (datos || []).filter((s) => s.oferta?.estado === 'pendiente' && s.estado === 'buscando');
  // Pendientes del médico: solicitudes nuevas y peticiones de cambio de horario del tutor
  const cambios = (datos || []).filter((s) => s.reagenda_propuesta_at && s.reagenda_por === 'tutor').length;
  useEffect(() => { onConteos && onConteos({ porResponder: ofertas.length + cambios }); }, [ofertas.length, cambios]);

  // Suspendido: ya no recibe solicitudes nuevas, pero sigue viendo y atendiendo sus consultas confirmadas
  const suspendido = perfil.mvz.estado === 'suspendido';
  if (perfil.mvz.estado !== 'aprobado' && !suspendido) return html`<${Alta} perfil=${perfil} />`;
  if (error) return html`<div class="page page-narrow"><${ErrorCarga} error=${error} onReintentar=${recargar} /></div>`;
  if (!datos) return html`<${Cargando} />`;
  const m = perfil.mvz;
  const precio = (s) => ({ consulta: m.precio_consulta, vacunacion: m.precio_vacunacion, desparasitacion: m.precio_desparasitacion }[s.servicio]);
  const proximas = datos.filter((s) => ['por_pagar', 'confirmada'].includes(s.estado));
  // Consultas ya pasadas con un reporte del tutor que espera la versión del médico: van arriba para que no se pierdan
  const reclamo = (s) => (s.reportes_tutor || []).some((r) => r.estado === 'abierto' && !r.version_medico);
  const anteriores = datos.filter((s) => !ofertas.includes(s) && !proximas.includes(s) && s.estado !== 'buscando').reverse();
  const conReporte = anteriores.filter(reclamo);
  const pasadas = anteriores.filter((s) => !reclamo(s)).slice(0, 10);
  const falta = pendientesAlta(perfil).filter((x) => !x[1]);
  return html`<div class="page page-narrow">
    <${PageHead} titulo="Solicitudes" sub="Tienes una hora para aceptar o rechazar cada solicitud." />
    ${suspendido && html`<${DS.Notice} tone="error" title="Tu cuenta está suspendida.">${m.suspendido_por_cancelaciones
      ? 'Llegaste a 3 inasistencias en 3 meses (cláusula 12.2 de la Carta de Aceptación). Ya no recibes solicitudes nuevas; tus consultas confirmadas siguen en pie. Puedes pedir que revisemos la suspensión dentro de 5 días hábiles escribiendo a hola@lilievet.com.'
      : 'Por ahora no recibes solicitudes nuevas; tus consultas confirmadas siguen en pie. Escríbenos para revisar tu cuenta.'}<//>`}
    ${!suspendido && m.advertencias > 0 && html`<${DS.Notice} tone="error">Llevas <b>${m.advertencias} de 3 inasistencias</b> en los últimos 3 meses (no presentarte o cancelar con menos de 24 horas). A la tercera tu cuenta se suspende. Si no puedes atender, mejor propón otro horario con tiempo.<//>`}
    ${!suspendido && !m.recibe_solicitudes && html`<${DS.Notice}>Pausaste tu cuenta: no estás recibiendo solicitudes. <a href="#/servicios">Reactivar</a><//>`}
    ${!suspendido && falta.length > 0 && html`<${DS.Notice}>No apareces ante los tutores porque falta: ${falta.map((x) => x[0].toLowerCase()).join(', ')}.<//>`}
    <h2 class="section-title">Por responder</h2>
    ${!ofertas.length && html`<section class="box vacio"><${Icon} name="inbox" /><div><b>Sin solicitudes por responder</b><p class="small muted">Te avisamos por correo cuando llegue una.</p></div></section>`}
    ${ofertas.map((s) => html`<${Oferta} key=${s.id} s=${s} precio=${precio(s)} recargar=${recargar} />`)}
    ${conReporte.length > 0 && html`<h2 class="section-title">Reportes del tutor por responder</h2>`}
    ${conReporte.map((s) => html`<${Consulta} key=${s.id} s=${s} recargar=${recargar} />`)}
    <h2 class="section-title">Próximas consultas</h2>
    ${!proximas.length && html`<section class="box vacio"><${Icon} name="cal" /><div><b>Sin consultas próximas</b><p class="small muted">Aquí aparecen las que aceptes.</p></div></section>`}
    ${proximas.map((s) => html`<${Consulta} key=${s.id} s=${s} recargar=${recargar} advertencias=${m.advertencias || 0} onPerfil=${onPerfil} />`)}
    ${pasadas.length > 0 && html`<h2 class="section-title">Anteriores</h2>`}
    ${pasadas.map((s) => html`<${Consulta} key=${s.id} s=${s} recargar=${recargar} />`)}
    <p class="small muted">LilieVET no te cobra nada, no te paga nada y no toca el dinero de la consulta: el tutor te paga directo por los medios que aceptes.</p>
  </div>`;
}
