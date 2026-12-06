// Carta de Aceptación para Médicos Veterinarios. No es pública: el texto vive en la base y solo lo entrega
// a un médico con sesión (public.carta_mvz). Se acepta después de crear la cuenta; aceptar guarda la cuenta,
// la versión y la fecha y hora (equivale a la firma). Si la versión vigente cambia, se vuelve a pedir.
import { html, DS, useState, useEffect, fechaHora, telBonito } from '../lib.js';
import { api } from '../api.js';
import { useToast } from '../shell.js';
import { useAccion } from '../cuenta.js';

// El texto viene de la base (lo escribe LilieVET), pero igual se limpia: sin scripts, estilos, iframes,
// atributos on* ni enlaces que no sean https o anclas.
function limpiar(htmlTexto) {
  const doc = new DOMParser().parseFromString(`<div>${htmlTexto}</div>`, 'text/html');
  const raiz = doc.body.firstElementChild;
  raiz.querySelectorAll('script, style, iframe, object, embed, form, input, link, meta').forEach((n) => n.remove());
  raiz.querySelectorAll('*').forEach((n) => {
    [...n.attributes].forEach((a) => {
      const nom = a.name.toLowerCase();
      if (nom.startsWith('on') || nom === 'style' || nom === 'srcdoc') n.removeAttribute(a.name);
      if (nom === 'href' && !/^(https:\/\/|#)/.test(a.value)) n.removeAttribute(a.name);
    });
    if (n.tagName === 'A' && /^https:/.test(n.getAttribute('href') || '')) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
  });
  return raiz;
}

function Texto({ c }) {
  const [nodo, setNodo] = useState(null);
  useEffect(() => {
    if (!nodo) return;
    const raiz = limpiar(c.contenido);
    const campos = {
      nombre: c.nombre, cedula: c.cedula || 'La capturas en Servicios después de aceptar', especialidad: 'Si aplica, la acreditas con un documento',
      contacto: [c.correo, telBonito(c.telefono)].filter(Boolean).join(' · '),
    };
    raiz.querySelectorAll('[data-campo]').forEach((td) => { td.textContent = campos[td.getAttribute('data-campo')] || ''; });
    nodo.replaceChildren(...raiz.childNodes);
  }, [nodo, c]);
  return html`<div class="carta-texto" ref=${setNodo}></div>`;
}

export function CartaMvz({ perfil, onPerfil, obligatoria = false }) {
  const toast = useToast();
  const [c, setC] = useState(null);
  const [lei, setLei] = useState(false);
  const [carga, cargar] = useAccion();
  const [st, correr] = useAccion();
  const traer = () => cargar(() => api.carta()).then((x) => { if (x) setC(x); });
  useEffect(() => { traer(); }, []);
  const aceptar = async () => {
    if (await correr(() => api.aceptarCarta(c.version))) { toast('Carta aceptada.'); await traer(); onPerfil && (await onPerfil().catch(() => {})); }
  };
  return html`<div class="page page-narrow carta-doc">
    ${obligatoria && html`<div class="no-print stack-sm">
      <img src="img/lilievet-logo.svg" alt="LilieVET · Tu vet a domicilio" style=${{ width: 160 }} />
      <${DS.Notice} tone="info" title="Antes de continuar, lee y acepta la Carta.">Es el acuerdo entre tú y LilieVET para usar la plataforma. Solo la ven médicos veterinarios con cuenta. Puedes descargarla o imprimirla.<//>
    </div>`}
    <div class="spread" style=${{ alignItems: 'flex-start' }}>
      <h1 class="titulo-1">Carta de Aceptación para Médicos Veterinarios</h1>
      ${c && html`<${DS.Button} size="sm" variant="secondary" className="no-print" onClick=${() => window.print()}>Descargar / imprimir<//>`}
    </div>
    ${carga.error && html`<${DS.Notice} tone="error">${carga.error}<//>`}
    ${!c && !carga.error && html`<p class="muted">Cargando la carta…</p>`}
    ${c && html`<${Texto} c=${c} />`}
    ${c && c.aceptada_at && html`<div class="sub-box"><p><b>Aceptada por ${c.nombre}</b> el ${fechaHora(c.aceptada_at)}, versión ${c.version}.</p>
      <p class="small muted">La casilla de aceptación equivale a tu firma: LilieVET guarda tu cuenta, la versión y la fecha y hora.</p></div>`}
    ${c && !c.aceptada_at && html`<div class="box stack no-print">
      <label class="check"><input type="checkbox" checked=${lei} onChange=${(e) => setLei(e.target.checked)} />
        <span>Leí y acepto la Carta de Aceptación para Médicos Veterinarios. Declaro que ejerzo mi profesión de forma independiente, con mis propios medios, clientes y precios.</span></label>
      <p class="small muted">Al aceptar, LilieVET guarda tu cuenta, la versión de la carta y la fecha y hora. Eso equivale a tu firma.</p>
      ${st.error && html`<${DS.Notice} tone="error">${st.error}<//>`}
      <div><${DS.Button} disabled=${!lei || st.ocupado} onClick=${aceptar}>${st.ocupado ? 'Guardando…' : 'Aceptar y continuar'}<//></div>
    </div>`}
    ${obligatoria && html`<p class="small no-print"><button type="button" class="linkish" onClick=${() => api.salir()}>Cerrar sesión</button></p>`}
  </div>`;
}
