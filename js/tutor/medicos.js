// Lista de médicos veterinarios: quién atiende, en qué zonas y en qué horario semanal.
// Idea de una usuaria: si no encuentra horario, ver a todos los médicos en un solo lugar.
// Solo salen médicos que hoy se pueden reservar. No se muestran teléfonos, correos ni días bloqueados.
import { html, DS, useState, MEDIO_PAGO, money, FotoMvz } from '../lib.js';
import { api } from '../api.js';
import { PageHead, useDatos, ir, ErrorCarga } from '../shell.js';

const DIA_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const hh = (h) => `${String(h).padStart(2, '0')}:00`;

// Bloques de 2 horas seguidos se juntan: [10, 12, 16] → "10:00 a 14:00 y 16:00 a 18:00"
function rangos(horas) {
  const out = [];
  for (const h of [...horas].sort((a, b) => a - b)) {
    const ult = out[out.length - 1];
    if (ult && ult[1] === h) ult[1] = h + 2; else out.push([h, h + 2]);
  }
  return lista(out.map(([a, b]) => `${hh(a)} a ${hh(b)}`));
}
const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

// Días seguidos con el mismo horario se juntan: "Lun a vie", "Sáb y dom", "Lun, mié y vie"
function dias(ds) {
  const tramos = [];
  for (const d of ds) {
    const ult = tramos[tramos.length - 1];
    if (ult && ult[ult.length - 1] === d - 1) ult.push(d); else tramos.push([d]);
  }
  const partes = tramos.flatMap((t) => (t.length >= 3 ? [`${DIA_CORTO[t[0] - 1]} a ${DIA_CORTO[t[t.length - 1] - 1].toLowerCase()}`] : t.map((d) => DIA_CORTO[d - 1])));
  return lista(partes.map((p, i) => (i ? p.toLowerCase() : p)));
}

// Horario semanal en líneas cortas: una por grupo de días con el mismo horario
export function horarioTxt(horario) {
  const porDia = {};
  for (const b of horario || []) (porDia[b.dia] = porDia[b.dia] || []).push(b.hora);
  const grupos = new Map();
  for (const d of Object.keys(porDia).map(Number).sort((a, b) => a - b)) {
    const r = rangos(porDia[d]);
    grupos.set(r, [...(grupos.get(r) || []), d]);
  }
  return [...grupos].map(([r, ds]) => `${dias(ds)}: ${r}`);
}

const PRECIO_TXT = { consulta: 'Consulta', vacunacion: 'Vacunación desde', desparasitacion: 'Desparasitación desde' };
const preciosTxt = (p) => Object.keys(PRECIO_TXT).filter((k) => p && p[k] != null).map((k) => `${PRECIO_TXT[k]} ${money(p[k])}`);

function Tarjeta({ m, zona }) {
  const pagos = (m.medios_pago || []).map((x) => MEDIO_PAGO[x]).join(', ');
  return html`<article class="medico">
    <div class="spread">
      <div class="medico-cab"><${FotoMvz} ruta=${m.foto} nombre=${m.nombre} />
        <div><h3 class="lv-card-name">${m.nombre}</h3>
        <p class="lv-card-sub">Cédula ${m.cedula} · médico veterinario independiente</p></div></div>
      ${zona && m.zonas.includes(zona) && html`<${DS.Badge} tone="completado">Atiende ${zona}<//>`}
    </div>
    <div class="row">
      <${DS.Badge} tone="verificado">Cédula verificada<//>
      ${m.seguro_rc && html`<${DS.Badge} tone="info">Con seguro de responsabilidad civil<//>`}
    </div>
    ${m.presentacion && html`<p class="small">${m.presentacion}</p>`}
    <dl class="datos">
      <dt>Zonas</dt><dd>${lista(m.zonas || [])}</dd>
      <dt>Horario</dt><dd>${horarioTxt(m.horario).map((l) => html`<div key=${l}>${l}</div>`)}</dd>
      <dt>Precios</dt><dd>${preciosTxt(m.precios).map((l) => html`<div key=${l}>${l}</div>`)}</dd>
      <dt>Pago</dt><dd>${pagos || 'Pregunta el medio de pago'}</dd>
    </dl>
  </article>`;
}

export function Medicos({ perfil, sub }) {
  const P = perfil.parametros;
  const inicial = (() => { try { const z = decodeURIComponent(sub || ''); return (P.alcaldias || []).includes(z) ? z : ''; } catch (e) { return ''; } })();
  const [zona, setZona] = useState(inicial);
  const datos = useDatos(() => api.directorioMedicos(), []);
  const todos = datos.datos || [];
  const zonas = [...new Set([...todos.flatMap((m) => m.zonas || []), ...(inicial ? [inicial] : [])])].sort((a, b) => a.localeCompare(b, 'es'));
  const atienden = zona ? todos.filter((m) => (m.zonas || []).includes(zona)) : todos;
  const otros = zona ? todos.filter((m) => !(m.zonas || []).includes(zona)) : [];

  return html`<div class="page page-narrow">
    <${PageHead} titulo="Médicos veterinarios" sub="Quién atiende, en qué zonas y en qué horario." />
    <${DS.Notice} tone="info">Para agendar, ve a Solicitar: eliges un horario y ahí aparecen los médicos veterinarios libres en tu zona. El horario de cada médico es el de cada semana y puede estar ocupado o tener días de descanso.<//>
    <div class="row"><${DS.Button} onClick=${() => ir('solicitar')}>Solicitar consulta<//></div>
    ${datos.error && html`<${ErrorCarga} error=${datos.error} onReintentar=${datos.recargar} />`}
    ${!datos.datos && !datos.error && html`<p class="muted">Buscando médicos veterinarios…</p>`}
    ${datos.datos && !todos.length && html`<${DS.EmptyState} who="liebe" title="Aún no hay médicos disponibles">
      Estamos sumando médicos veterinarios. Vuelve a revisar pronto.<//>`}
    ${todos.length > 0 && html`
      <${DS.Field} as="select" label="Zona" value=${zona} onChange=${(e) => setZona(e.target.value)}
        options=${[{ value: '', label: 'Todas las zonas' }, ...zonas.map((a) => ({ value: a, label: a }))]} />
      ${zona && !atienden.length && html`<${DS.Notice}>Por ahora ningún médico veterinario atiende ${zona}. Abajo están los que atienden otras zonas.<//>`}
      <div class="stack-sm">${atienden.map((m) => html`<${Tarjeta} key=${m.id} m=${m} zona=${zona} />`)}</div>
      ${otros.length > 0 && html`<h3 class="section-title">Atienden otras zonas</h3>
        <div class="stack-sm">${otros.map((m) => html`<${Tarjeta} key=${m.id} m=${m} zona=${zona} />`)}</div>`}
      <p class="small muted">Los precios se pagan directo al médico veterinario. La cuota de servicio de LilieVET se paga aparte, cuando un médico acepta tu solicitud.</p>`}
  </div>`;
}
