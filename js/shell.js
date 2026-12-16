// Armazón: rutas, avisos breves (Toast), menú lateral en escritorio y pestañas en celular.
import { html, DS, Icon, useState, useEffect, useCallback, createContext, useContext } from './lib.js';

// ───────── Rutas con # (funcionan en GitHub Pages sin configurar nada) ─────────
export function useRuta() {
  const leer = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || '');
  const [ruta, setRuta] = useState(leer);
  useEffect(() => {
    let actual = leer();
    const f = () => {
      const nueva = leer();
      // Con cambios sin guardar no se cambia de sección: se regresa la dirección y se pregunta
      if (sinGuardar.size && nueva !== actual && avisarSalida) {
        history.replaceState(null, '', '#/' + actual);
        avisarSalida(nueva);
        return;
      }
      actual = nueva; setRuta(nueva); window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return ruta;
}
export const ir = (r) => { location.hash = '#/' + r; };

// ───────── Cambios sin guardar ─────────
// Cada sección con botón de guardar se anota aquí mientras tiene cambios pendientes.
// Si la persona intenta irse a otra sección, se le pregunta; si cierra la pestaña, el navegador avisa.
const sinGuardar = new Map();   // id → { que, guardar }
let avisarSalida = null;        // la pone <ConfirmarSalida />
export function anotarSinGuardar(id, pendiente, que, guardar) {
  if (pendiente) sinGuardar.set(id, { que, guardar }); else sinGuardar.delete(id);
}
window.addEventListener('beforeunload', (e) => { if (sinGuardar.size) { e.preventDefault(); e.returnValue = ''; } });

function ConfirmarSalida() {
  const [destino, setDestino] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { avisarSalida = setDestino; return () => { avisarSalida = null; }; }, []);
  if (destino === null) return null;
  const lista = [...sinGuardar.values()];
  const que = lista.map((x) => x.que).join(' y ');
  const salir = () => { sinGuardar.clear(); const d = destino; setDestino(null); ir(d); };
  const guardarYSalir = async () => {
    setOcupado(true);
    const oks = await Promise.all(lista.map((x) => x.guardar()));
    setOcupado(false);
    if (oks.every(Boolean)) salir(); else setDestino(null);   // si algo falla, se queda para ver el error
  };
  return html`<div class="dialogo-fondo" role="dialog" aria-modal="true" aria-labelledby="dlg-sin-guardar">
    <div class="dialogo stack-sm">
      <h2 id="dlg-sin-guardar" class="dialogo-h">Tienes cambios sin guardar</h2>
      <p class="small muted">Si sales ahora, se pierden los cambios en ${que || 'esta sección'}.</p>
      <div class="row dialogo-acciones">
        <${DS.Button} size="sm" variant="secondary" disabled=${ocupado} onClick=${salir}>Salir sin guardar<//>
        <${DS.Button} size="sm" disabled=${ocupado} onClick=${guardarYSalir}>${ocupado ? 'Guardando…' : 'Guardar y salir'}<//>
        <button type="button" class="linkish small" disabled=${ocupado} onClick=${() => setDestino(null)}>Seguir editando</button>
      </div>
    </div>
  </div>`;
}

// ───────── Toast: confirmaciones breves que se van solas a los 4 s ─────────
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [lista, setLista] = useState([]);
  const mostrar = useCallback((texto, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setLista((l) => [...l, { id, texto, ...opts }]);
    setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), 4000);
  }, []);
  return html`<${ToastCtx.Provider} value=${mostrar}>
    ${children}
    <div class="toasts">${lista.map((t) => html`<${DS.Toast} key=${t.id} tone=${t.tone} sparks=${t.sparks}>${t.texto}<//>`)}</div>
    <${ConfirmarSalida} />
  <//>`;
}

// ───────── Navegación por perfil ─────────
export const NAV = {
  tutor: {
    etiqueta: null,
    grupos: [{ items: [
      { id: 'inicio', label: 'Inicio', icon: 'home' },
      { id: 'solicitar', label: 'Solicitar', icon: 'plus', featured: true },
      { id: 'consultas', label: 'Consultas', icon: 'cal', count: 'consultas' },
      { id: 'medicos', label: 'Médicos veterinarios', icon: 'users' },
      { id: 'avisos', label: 'Avisos', icon: 'bell', count: 'avisos' },
      { id: 'perfil', label: 'Perfil', icon: 'user' },
    ] }],
    tabs: ['inicio', 'solicitar', 'consultas', 'avisos', 'perfil'],
  },
  mvz: {
    etiqueta: 'Médico veterinario',
    grupos: [{ items: [
      { id: 'solicitudes', label: 'Solicitudes', icon: 'inbox', count: 'porResponder' },
      { id: 'agenda', label: 'Agenda', icon: 'cal' },
      { id: 'servicios', label: 'Servicios', icon: 'wallet' },
      { id: 'avisos', label: 'Avisos', icon: 'bell', count: 'avisos' },
      { id: 'perfil', label: 'Perfil', icon: 'user' },
    ] }],
    tabs: ['solicitudes', 'agenda', 'servicios', 'avisos', 'perfil'],
  },
  admin: {
    etiqueta: 'Panel de LilieVET',
    grupos: [
      { titulo: 'Operación', items: [
        { id: 'resumen', label: 'Resumen', icon: 'home' },
        { id: 'medicos', label: 'Médicos veterinarios', icon: 'shield', count: 'medicos' },
        { id: 'consultas', label: 'Consultas', icon: 'cal' },
        { id: 'reportes', label: 'Reportes', icon: 'chat', count: 'reportes' },
        { id: 'pagos', label: 'Cuotas y reembolsos', icon: 'wallet', count: 'reembolsos' },
      ] },
      { titulo: 'Personas', items: [
        { id: 'tutores', label: 'Tutores', count: 'tutores', icon: 'users' },
        { id: 'encuestas', label: 'Encuestas', icon: 'star' },
        { id: 'demanda', label: 'Zonas sin médico', icon: 'pin' },
      ] },
      { titulo: 'Control', items: [
        { id: 'bitacora', label: 'Bitácora', icon: 'doc' },
        { id: 'parametros', label: 'Parámetros', icon: 'settings' },
      ] },
    ],
    tabs: ['resumen', 'medicos', 'consultas', 'reportes', 'mas'],
    extraTabs: { mas: { id: 'mas', label: 'Más', icon: 'menu' } },
  },
};
export const todasLasSecciones = (vista) => NAV[vista].grupos.flatMap((g) => g.items);

// Íconos que la TabBar del sistema ya trae; los demás se le pasan como nodo SVG
const DS_ICONOS = new Set(['home', 'paw', 'plus', 'cal', 'user', 'inbox', 'route', 'chat', 'check', 'info', 'alert', 'dog', 'cat', 'pin', 'clock', 'wallet']);

// ───────── Layout ─────────
export function Layout({ vista, ruta, perfil, conteos = {}, etiquetas, titulo, onSalir, onCambiarVista, tema, onTema, children }) {
  const nav = NAV[vista];
  const items = todasLasSecciones(vista).map((i) => (etiquetas && etiquetas[i.id] ? { ...i, label: etiquetas[i.id] } : i));
  const tabItems = nav.tabs.map((id) => {
    const it = items.find((i) => i.id === id) || nav.extraTabs?.[id];
    const icon = DS_ICONOS.has(it.icon) ? it.icon : html`<${Icon} name=${it.icon} />`;
    return { id: it.id, label: it.label, icon, featured: it.featured, badge: it.count && conteos[it.count] ? conteos[it.count] : undefined };
  });
  const actual = items.some((i) => i.id === ruta) || nav.extraTabs?.[ruta] ? ruta : items[0].id;
  const nombre = `${perfil.nombre} ${perfil.apellidos}`.trim();
  const iniciales = ((perfil.nombre || ' ')[0] + (perfil.apellidos || ' ')[0]).toUpperCase();
  const temaTxt = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema oscuro' }[tema];

  return html`<div class="app">
    <aside class="side" aria-label="Menú principal">
      <a class="side-logo" href=${'#/' + items[0].id} aria-label="LilieVET, inicio">
        <img class="full" src="img/lilievet-logo.svg" alt="LilieVET · Tu vet a domicilio" />
        <img class="mini" src="img/lilievet-corazon.svg" alt="" style=${{ display: 'none' }} />
      </a>
      ${nav.etiqueta && html`<div class="side-role"><${DS.Badge}>${nav.etiqueta}<//></div>`}
      <nav class="side-nav">
        ${nav.grupos.map((g, gi) => html`<div key=${gi} role="group" aria-label=${g.titulo || 'Secciones'}>
          ${g.titulo && html`<div class="side-group">${g.titulo}</div>`}
          ${g.items.map((i0) => items.find((x) => x.id === i0.id)).map((it) => html`<a key=${it.id} class="side-link" href=${'#/' + it.id} title=${it.label}
              aria-current=${actual === it.id ? 'page' : undefined}>
            <${Icon} name=${it.icon} /><span>${it.label}</span>
            ${it.count && conteos[it.count] ? html`<b class="count" aria-label=${conteos[it.count] + ' pendientes'}>${conteos[it.count] > 9 ? '9+' : conteos[it.count]}</b>` : null}
          </a>`)}
        </div>`)}
      </nav>
      <div class="side-foot">
        ${onCambiarVista && html`<button class="side-link" type="button" onClick=${onCambiarVista} title=${vista === 'admin' ? 'Ver como médico veterinario' : 'Volver al Panel'}>
          <${Icon} name="swap" /><span>${vista === 'admin' ? 'Ver como médico veterinario' : 'Volver al Panel'}</span></button>`}
        <div class="who">
          <div class="lv-avatar" aria-hidden="true">${iniciales}</div>
          <div class="who-txt"><b>${nombre}</b><span>${perfil.correo || ''}</span></div>
        </div>
        <div class="side-tools">
          <button class="tool" type="button" onClick=${onTema} title=${temaTxt} aria-label=${temaTxt}><${Icon} name="moon" /><span>${{ auto: 'Automático', light: 'Claro', dark: 'Oscuro' }[tema]}</span></button>
          <button class="tool" type="button" onClick=${onSalir} title="Cerrar sesión" aria-label="Cerrar sesión"><${Icon} name="logout" /><span>Salir</span></button>
        </div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <img src="img/lilievet-corazon.svg" alt="LilieVET" />
        <h1>${titulo}</h1>
        ${onCambiarVista && html`<button class="topbar-btn" type="button" onClick=${onCambiarVista} aria-label=${vista === 'admin' ? 'Ver como médico veterinario' : 'Volver al Panel'}><${Icon} name="swap" /></button>`}
        <button class="topbar-btn" type="button" onClick=${onTema} aria-label=${temaTxt}><${Icon} name="moon" /></button>
        <button class="topbar-btn" type="button" onClick=${onSalir} aria-label="Cerrar sesión"><${Icon} name="logout" /></button>
      </header>
      <main id="contenido">${children}</main>
      <div class="tabs"><${DS.TabBar} items=${tabItems} current=${actual} onSelect=${(id) => ir(id)} label="Secciones" /></div>
    </div>
  </div>`;
}

// Encabezado de página (en celular lo reemplaza la barra superior)
export function PageHead({ titulo, sub, children, keep }) {
  return html`<div class=${'page-head' + (keep ? ' keep' : '')}>
    <div><h1 class="titulo-1">${titulo}</h1>${sub && html`<p class="sub">${sub}</p>`}</div>
    ${children && html`<div class="page-head-actions">${children}</div>`}
  </div>`;
}

export function Cargando({ texto = 'Cargando…' }) {
  return html`<div class="loading" role="status"><div style=${{ textAlign: 'center' }}>
    <img src="img/lilievet-corazon.svg" alt="" /><p class="small" style=${{ marginTop: 12 }}>${texto}</p></div></div>`;
}

export function ErrorCarga({ error, onReintentar }) {
  return html`<${DS.Notice} tone="error" title="No pudimos cargar esta sección.">
    ${error?.message || ''} ${onReintentar && html`<button class="linkish" type="button" onClick=${onReintentar}>Intentar de nuevo</button>`}
  <//>`;
}

// Carga datos con estado de espera y error
export function useDatos(fn, deps = []) {
  const [st, setSt] = useState({ cargando: true, datos: null, error: null });
  const cargar = useCallback(() => {
    setSt((s) => ({ ...s, cargando: true, error: null }));
    fn().then((datos) => setSt({ cargando: false, datos, error: null }))
      .catch((error) => setSt({ cargando: false, datos: null, error }));
  }, deps);
  useEffect(() => { cargar(); }, [cargar]);
  return { ...st, recargar: cargar };
}
