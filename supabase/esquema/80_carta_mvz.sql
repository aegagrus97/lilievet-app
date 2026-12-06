-- 5 dic 2026 · Carta de Aceptación para Médicos Veterinarios privada (solo médicos con sesión)
-- La Carta de Aceptación para Médicos Veterinarios deja de ser pública: vive en la base y solo la ve
-- un médico con sesión. Se acepta después de crear la cuenta; sin aceptarla no se le puede aprobar.

create table if not exists app.documentos (
  documento text not null,
  version text not null,
  contenido text not null,
  created_at timestamp with time zone not null default now(),
  constraint documentos_pkey PRIMARY KEY (documento, version),
  constraint documentos_documento_check CHECK (documento = 'carta_mvz'),
  constraint documentos_version_check CHECK (version ~ '^[0-9A-Za-z._-]{1,20}$')
);
alter table app.documentos enable row level security;
revoke all on table app.documentos from public, anon, authenticated, service_role;

-- El texto de la carta (versión 2026-12) se cargó con la migración carta_mvz_privada. No se copia aquí porque
-- este repositorio es público y la carta solo debe verla un médico con sesión.
update app.parametros set valor = '"2026-12"'::jsonb, actualizado_at = now() where clave = 'version_carta';

-- Texto vigente de la carta + datos del médico para llenarla. Solo médicos con sesión.
CREATE OR REPLACE FUNCTION public.carta_mvz()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); v_version text := privado.param('version_carta') #>> '{}'; v_contenido text; m app.mvz;
begin
  select contenido into v_contenido from app.documentos where documento = 'carta_mvz' and version = v_version;
  if v_contenido is null then perform privado.error('La carta no está disponible por ahora. Escríbenos.'); end if;
  select * into m from app.mvz where id = y.id;
  return jsonb_build_object('version', v_version, 'contenido', v_contenido,
    'nombre', y.nombre || ' ' || y.apellidos, 'correo', y.correo, 'telefono', y.telefono, 'cedula', m.cedula,
    'aceptada_at', (select max(aceptado_at) from app.aceptaciones where cuenta_id = y.id and documento = 'carta_mvz' and version = v_version));
end $function$;

-- El médico acepta la versión vigente (equivale a su firma: se guarda cuenta, versión, fecha y hora)
CREATE OR REPLACE FUNCTION public.aceptar_carta(p_version text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); v_version text := privado.param('version_carta') #>> '{}';
begin
  if p_version is distinct from v_version then perform privado.error('La carta se actualizó. Vuelve a cargar la página para leer la versión vigente.'); end if;
  if not exists (select 1 from app.aceptaciones where cuenta_id = y.id and documento = 'carta_mvz' and version = v_version) then
    insert into app.aceptaciones (cuenta_id, documento, version) values (y.id, 'carta_mvz', v_version);
    perform privado.auditar('aceptar_carta', 'perfil', y.id::text, jsonb_build_object('version', v_version));
  end if;
end $function$;

revoke all on function public.carta_mvz(), public.aceptar_carta(text) from public, anon, authenticated, service_role;
grant execute on function public.carta_mvz(), public.aceptar_carta(text) to authenticated;

-- Cambios puntuales a funciones existentes (se parte de la definición viva y se reemplaza texto exacto)
do $$
declare d text; n text;
begin
  -- 1) Al crear cuenta de médico ya no se exige ni se registra la carta (se acepta después, con sesión)
  select pg_get_functiondef('privado.al_crear_cuenta()'::regprocedure) into d;
  n := replace(d, E'  if v_rol = ''mvz'' and coalesce(d ->> ''acepta_carta'', '''') <> ''true'' then\n    raise exception ''Acepta la Carta del Médico Veterinario para crear tu cuenta.'';\n  end if;\n', '');
  n := replace(n, E'    insert into app.aceptaciones (cuenta_id, documento, version) values (new.id, ''carta_mvz'', privado.param(''version_carta'') #>> ''{}'');\n', '');
  if n = d or position('acepta_carta' in n) > 0 or position('carta_mvz' in n) > 0 then raise exception 'al_crear_cuenta no tiene el texto esperado'; end if;
  execute n;

  -- 2) mi_perfil avisa si el médico tiene pendiente aceptar la versión vigente
  select pg_get_functiondef('public.mi_perfil()'::regprocedure) into d;
  n := replace(d, E'      ''estado'', m.estado, ''cedula'', m.cedula,',
    E'      ''estado'', m.estado, ''cedula'', m.cedula,\n      ''carta_pendiente'', not exists (select 1 from app.aceptaciones where cuenta_id = m.id and documento = ''carta_mvz'' and version = privado.param(''version_carta'') #>> ''{}''),');
  if n = d then raise exception 'mi_perfil no tiene el texto esperado'; end if;
  execute n;

  -- 3) No se puede aprobar a un médico que no ha aceptado la carta vigente
  select pg_get_functiondef('public.admin_decidir_mvz(uuid,text,boolean,boolean)'::regprocedure) into d;
  n := replace(d, E'    if m.cedula is null then perform privado.error(''Falta el número de cédula.''); end if;\n',
    E'    if m.cedula is null then perform privado.error(''Falta el número de cédula.''); end if;\n    if not exists (select 1 from app.aceptaciones where cuenta_id = m.id and documento = ''carta_mvz'' and version = privado.param(''version_carta'') #>> ''{}'') then\n      perform privado.error(''El médico todavía no acepta la Carta de Aceptación vigente. Pídele que entre a la app y la acepte.'');\n    end if;\n');
  if n = d then raise exception 'admin_decidir_mvz no tiene el texto esperado'; end if;
  execute n;
end $$;
