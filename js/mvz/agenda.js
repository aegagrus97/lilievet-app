// Agenda del médico veterinario: zonas, horario semanal por bloques de 2 horas y días bloqueados.
import { html, DS, Icon, useState, DIAS, HORAS, bloqueTxt, fechaDia, hoyISO } from '../lib.js';
import { api } from '../api.js';
import { PageHead, useToast } from '../shell.js';
import { Caja, useAccion, useGuardado, BotonGuardar } from '../cuenta.js';
import { AvanceAlta } from './inicio.js';
import { cargaMvz } from './servicios.js';

const clave = (dia, hora) => `${dia}-${hora}`;
const mismos = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export function Agenda({ perfil, onPerfil }) {
  const toast = useToast();
  const m = perfil.mvz;
  const [zonas, setZonas] = useState(m.zonas);
  const [bloques, setBloques] = useState(() => new Set(m.horario.map((b) => clave(b.dia, b.hora))));
  const [fecha, setFecha] = useState('');
  const [stZ, correrZ] = useAccion();
  const [stH, correrH] = useAccion();
  const [stB, correrB] = useAccion();

  const zona = (a) => () => setZonas(zonas.includes(a) ? zonas.filter((x) => x !== a) : [...zonas, a]);
  const alternar = (k) => () => { const n = new Set(bloques); n.has(k) ? n.delete(k) : n.add(k); setBloques(n); };
  const zonasPend = !mismos(zonas, m.zonas);
  const horarioPend = !mismos([...bloques], m.horario.map((b) => clave(b.dia, b.hora)));
  const [estZ, guardarZonas] = useGuardado('zonas', 'tus zonas', zonasPend, async () => {
    if (!(await correrZ(() => api.guardarPerfilMvz(cargaMvz(m, { zonas }))))) return false;
    await onPerfil(); return true;
  });
  const [estH, guardarHorario] = useGuardado('horario', 'tu horario', horarioPend, async () => {
    const lista = [...bloques].map((k) => { const [dia, hora] = k.split('-').map(Number); return { dia, hora }; });
    if (!(await correrH(() => api.guardarHorario(lista)))) return false;
    await onPerfil(); return true;
  });
  const bloquear = async (f, si) => { if (await correrB(() => api.bloquearDia(f, si))) { await onPerfil(); setFecha(''); } };

  return html`<div class="page">
    <${PageHead} titulo="Agenda" sub="Dónde y cuándo puedes atender. Los tutores solo ven los bloques libres." />
    <${AvanceAlta} perfil=${perfil} aqui="agenda" />
    <${Caja} titulo="Zonas donde atiendes" sub="Elige las alcaldías y municipios a los que sí llegas a tiempo.">
      <div class="stack">
        <span class="small"><b>Ciudad de México</b></span>
        <div class="row">${perfil.parametros.alcaldias.filter((a) => !(perfil.parametros.municipios_edomex || []).includes(a)).map((a) => html`<${DS.Chip} key=${a} checked=${zonas.includes(a)} onChange=${zona(a)}>${a}<//>`)}</div>
        ${(perfil.parametros.municipios_edomex || []).length > 0 && html`<details class="zonas-edomex" open=${perfil.parametros.municipios_edomex.some((a) => zonas.includes(a))}>
          <summary class="small"><b>Estado de México</b> · ${((n) => n === 0 ? 'ninguno elegido' : n === 1 ? '1 elegido' : n + ' elegidos')(perfil.parametros.municipios_edomex.filter((a) => zonas.includes(a)).length)}</summary>
          <div class="row" style=${{ marginTop: 8 }}>${perfil.parametros.municipios_edomex.map((a) => html`<${DS.Chip} key=${a} checked=${zonas.includes(a)} onChange=${zona(a)}>${a}<//>`)}</div>
        </details>`}
        ${stZ.error && html`<${DS.Notice} tone="error">${stZ.error}<//>`}
        <${BotonGuardar} pendiente=${zonasPend} estado=${estZ} onClick=${guardarZonas} texto="Guardar zonas" listo="Zonas guardadas" hayAlgo=${m.zonas.length > 0} />
      </div>
    <//>
    <${Caja} titulo="Horario semanal" sub="Marca los bloques de dos horas en los que recibes solicitudes. Llegas al domicilio dentro del bloque.">
      <div class="stack">
        <div class="table-wrap"><table class="table horario-t">
          <thead><tr><th>Bloque</th>${DIAS.map((x) => html`<th key=${x} class="c">${x.slice(0, 3)}</th>`)}</tr></thead>
          <tbody>${HORAS.map((h) => html`<tr key=${h}><td class="nw">${bloqueTxt(h)}</td>
            ${DIAS.map((x, i) => { const k = clave(i + 1, h); return html`<td key=${k} class="c"><label class="celda"><input type="checkbox" checked=${bloques.has(k)} onChange=${alternar(k)} aria-label=${`${x}, ${bloqueTxt(h)}`} /><span aria-hidden="true"></span></label></td>`; })}
          </tr>`)}</tbody>
        </table></div>
        ${stH.error && html`<${DS.Notice} tone="error">${stH.error}<//>`}
        <${BotonGuardar} pendiente=${horarioPend} estado=${estH} onClick=${guardarHorario} texto="Guardar horario" listo="Horario guardado" hayAlgo=${m.horario.length > 0}>
          <span class="small muted">${bloques.size} bloques a la semana</span><//>
      </div>
    <//>
    <${Caja} titulo="Días bloqueados" sub="Vacaciones, congresos o días que no atiendes.">
      <div class="stack">
        <div class="row" style=${{ alignItems: 'flex-end' }}>
          <${DS.Field} label="Día" type="date" min=${hoyISO()} value=${fecha} onChange=${(e) => setFecha(e.target.value)} />
          <${DS.Button} variant="secondary" disabled=${!fecha || stB.ocupado} onClick=${() => bloquear(fecha, true)}>Bloquear día<//>
        </div>
        ${stB.error && html`<${DS.Notice} tone="error">${stB.error}<//>`}
        <div class="row">${m.bloqueos.map((f) => html`<button key=${f} type="button" class="dia-chip" onClick=${() => bloquear(f, false)} aria-label=${`Volver a abrir ${fechaDia(f)}`}>${fechaDia(f)} <${Icon} name="x" /></button>`)}
          ${!m.bloqueos.length && html`<span class="small muted">No tienes días bloqueados.</span>`}</div>
      </div>
    <//>
  </div>`;
}
