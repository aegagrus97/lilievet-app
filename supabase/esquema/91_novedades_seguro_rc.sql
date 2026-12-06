-- Aviso de Privacidad 4: finalidades opcionales (novedades y entrevistas del piloto), con consentimiento
-- al registrarse y cambio desde el perfil. Términos 10.2: el perfil indica si el médico declaró seguro de RC.
alter table app.perfiles add column if not exists novedades_at timestamptz;
alter table app.mvz add column if not exists seguro_rc boolean not null default false;
alter table app.mvz add column if not exists seguro_rc_at timestamptz;

CREATE OR REPLACE FUNCTION public.guardar_novedades(p_acepta boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo();
begin
  update app.perfiles set novedades_at = case when coalesce(p_acepta, false) then coalesce(novedades_at, now()) end where id = y.id;
  perform privado.auditar(case when coalesce(p_acepta, false) then 'novedades_si' else 'novedades_no' end, 'perfil', y.id::text);
end $function$;
revoke all on function public.guardar_novedades(boolean) from public, anon, authenticated, service_role;
grant execute on function public.guardar_novedades(boolean) to authenticated;

do $$
declare d text; n text;
begin
  -- Registro: casilla opcional de novedades
  select pg_get_functiondef('privado.al_crear_cuenta()'::regprocedure) into d;
  n := replace(d, $x$    (new.id, 'privacidad', privado.param('version_privacidad') #>> '{}');
$x$, $x$    (new.id, 'privacidad', privado.param('version_privacidad') #>> '{}');
  if coalesce(d ->> 'acepta_novedades', '') = 'true' then update app.perfiles set novedades_at = now() where id = new.id; end if;
$x$);
  if n = d then raise exception 'al_crear_cuenta'; end if;
  execute n;

  -- Perfil propio: novedades y seguro de RC
  select pg_get_functiondef('public.mi_perfil()'::regprocedure) into d;
  n := replace(d, $x$'es_admin', v_admin,$x$, $x$'es_admin', v_admin, 'novedades', p.novedades_at is not null,$x$);
  n := replace(n, $x$'comparte_telefono', m.comparte_telefono_at is not null, 'recibe_solicitudes', m.recibe_solicitudes,$x$,
                  $x$'comparte_telefono', m.comparte_telefono_at is not null, 'recibe_solicitudes', m.recibe_solicitudes, 'seguro_rc', m.seguro_rc,$x$);
  if position('''novedades''' in n) = 0 or position('''seguro_rc''' in n) = 0 then raise exception 'mi_perfil'; end if;
  execute n;

  -- El médico declara si tiene seguro de RC (lo guarda junto con sus servicios)
  select pg_get_functiondef('public.guardar_perfil_mvz(jsonb)'::regprocedure) into d;
  n := replace(d, $x$      recibe_solicitudes = coalesce((p ->> 'recibe_solicitudes')::boolean, recibe_solicitudes),
$x$, $x$      recibe_solicitudes = coalesce((p ->> 'recibe_solicitudes')::boolean, recibe_solicitudes),
      seguro_rc = coalesce((p ->> 'seguro_rc')::boolean, seguro_rc),
      seguro_rc_at = case when coalesce((p ->> 'seguro_rc')::boolean, seguro_rc) then coalesce(seguro_rc_at, now()) end,
$x$);
  if n = d then raise exception 'guardar_perfil_mvz'; end if;
  execute n;

  -- Lo ven los tutores al elegir médico
  select pg_get_functiondef('public.medicos_en_bloque(text,text,timestamp with time zone)'::regprocedure) into d;
  n := replace(d, $x$'medios_pago', m.medios_pago) order by$x$, $x$'medios_pago', m.medios_pago, 'seguro_rc', m.seguro_rc) order by$x$);
  if n = d then raise exception 'medicos_en_bloque'; end if;
  execute n;

  -- Panel: quién aceptó novedades, quién declaró seguro, y quitar novedades (p. ej. "BAJA" por WhatsApp)
  select pg_get_functiondef('public.admin_medicos()'::regprocedure) into d;
  n := replace(d, $x$'inasistencias', privado.inasistencias_mvz(m.id),$x$,
                  $x$'inasistencias', privado.inasistencias_mvz(m.id), 'seguro_rc', m.seguro_rc, 'novedades', p.novedades_at is not null,$x$);
  if n = d then raise exception 'admin_medicos'; end if;
  execute n;

  select pg_get_functiondef('public.admin_tutores()'::regprocedure) into d;
  n := replace(d, $x$p.telefono_verificado_at, p.bloqueada, p.created_at,$x$, $x$p.telefono_verificado_at, p.bloqueada, p.created_at, p.novedades_at is not null as novedades,$x$);
  if n = d then raise exception 'admin_tutores'; end if;
  execute n;

  select pg_get_functiondef('public.admin_cuenta(uuid,text)'::regprocedure) into d;
  n := replace(d, $x$  elsif p_accion = 'bloquear' then$x$,
    $x$  elsif p_accion = 'quitar_novedades' then update app.perfiles set novedades_at = null where id = p_cuenta; v_ok := found;
  elsif p_accion = 'bloquear' then$x$);
  if n = d then raise exception 'admin_cuenta'; end if;
  execute n;
end $$;
