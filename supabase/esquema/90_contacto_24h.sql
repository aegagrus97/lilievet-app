-- Términos 5.4 y Aviso de Privacidad 6.1: los datos de contacto se intercambian 24 h antes del bloque
-- confirmado, o al confirmarse si falta menos. Antes se mostraban en cuanto se pagaba la cuota.
alter table app.solicitudes add column if not exists contacto_avisado_at timestamptz;
update app.solicitudes set contacto_avisado_at = coalesce(confirmada_at, now())
  where estado in ('confirmada', 'realizada') and contacto_avisado_at is null;

CREATE OR REPLACE FUNCTION privado.contacto_visible(s app.solicitudes)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (s.estado = 'confirmada' and (s.contacto_avisado_at is not null or now() >= s.inicia_at - interval '24 hours'))
      or (s.estado = 'realizada' and s.termina_at > now() - interval '3 days')
$function$;
revoke all on function privado.contacto_visible(app.solicitudes) from public, anon, authenticated, service_role;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('privado.solicitud_mvz'::regproc) into d;
  n := replace(d, $x$case when s.mvz_id = p_mvz and (s.estado = 'confirmada' or (s.estado = 'realizada' and s.termina_at > now() - interval '3 days')) then$x$,
                  $x$case when s.mvz_id = p_mvz and privado.contacto_visible(s) then$x$);
  if n = d then raise exception 'solicitud_mvz no tiene el texto esperado'; end if;
  execute n;

  select pg_get_functiondef('privado.solicitud_tutor'::regproc) into d;
  n := replace(d, $x$'telefono', case when s.estado = 'confirmada' or (s.estado = 'realizada' and s.termina_at > now() - interval '3 days') then pf.telefono end$x$,
                  $x$'telefono', case when privado.contacto_visible(s) then pf.telefono end$x$);
  if n = d then raise exception 'solicitud_tutor no tiene el texto esperado'; end if;
  execute n;

  select pg_get_functiondef('public.srv_registrar_pago(uuid,text,text,numeric,text)'::regprocedure) into d;
  n := replace(d, $x$    update app.solicitudes set estado = 'confirmada', confirmada_at = now() where id = s.id;
    perform privado.avisar(s.tutor_id, 'confirmada', 'Tu consulta está confirmada',
      'Recibimos tu cuota de servicio. En LilieVET ya puedes ver los datos de contacto de tu médico veterinario. La consulta se paga directo a él.', s.id);
    perform privado.avisar(s.mvz_id, 'confirmada', 'Consulta confirmada',
      'El tutor confirmó la consulta del ' || privado.cuando(s.inicia_at) || '. En LilieVET ya puedes ver su contacto y domicilio.', s.id);$x$,
  $x$    -- Si faltan 24 h o menos, el contacto se comparte desde ya; si no, lo comparte privado.tick() 24 h antes
    update app.solicitudes set estado = 'confirmada', confirmada_at = now(),
      contacto_avisado_at = case when now() >= s.inicia_at - interval '24 hours' then now() end where id = s.id;
    if now() >= s.inicia_at - interval '24 hours' then
      perform privado.avisar(s.tutor_id, 'confirmada', 'Tu consulta está confirmada',
        'Recibimos tu cuota de servicio. En LilieVET ya puedes ver el celular de tu médico veterinario. La consulta se paga directo a él.', s.id);
      perform privado.avisar(s.mvz_id, 'confirmada', 'Consulta confirmada',
        'El tutor confirmó la consulta del ' || privado.cuando(s.inicia_at) || '. En LilieVET ya puedes ver su contacto y domicilio.', s.id);
    else
      perform privado.avisar(s.tutor_id, 'confirmada', 'Tu consulta está confirmada',
        'Recibimos tu cuota de servicio. El celular de tu médico veterinario aparece en LilieVET 24 horas antes de la consulta. La consulta se paga directo a él.', s.id);
      perform privado.avisar(s.mvz_id, 'confirmada', 'Consulta confirmada',
        'El tutor confirmó la consulta del ' || privado.cuando(s.inicia_at) || '. Su contacto y domicilio aparecen en LilieVET 24 horas antes de la consulta.', s.id);
    end if;$x$);
  if n = d then raise exception 'srv_registrar_pago no tiene el texto esperado'; end if;
  execute n;

  select pg_get_functiondef('privado.tick()'::regprocedure) into d;
  n := replace(d, $x$  -- Ya pasó el bloque: se cierra y se invita a la encuesta privada$x$,
  $x$  -- Faltan 24 h: se comparten los datos de contacto (Términos 5.4)
  for r in select id, tutor_id, mvz_id, inicia_at from app.solicitudes
      where estado = 'confirmada' and contacto_avisado_at is null and now() >= inicia_at - interval '24 hours' limit 200 for update skip locked loop
    update app.solicitudes set contacto_avisado_at = now() where id = r.id;
    perform privado.avisar(r.tutor_id, 'contacto', 'Ya puedes ver el celular de tu médico',
      'Tu consulta del ' || privado.cuando(r.inicia_at) || ' es en menos de 24 horas. En LilieVET ya aparece el celular de tu médico veterinario.', r.id);
    perform privado.avisar(r.mvz_id, 'contacto', 'Ya puedes ver los datos del tutor',
      'Tu consulta del ' || privado.cuando(r.inicia_at) || ' es en menos de 24 horas. En LilieVET ya aparecen el nombre, celular y domicilio del tutor.', r.id);
  end loop;

  -- Ya pasó el bloque: se cierra y se invita a la encuesta privada$x$);
  if n = d then raise exception 'tick no tiene el texto esperado'; end if;
  execute n;
end $$;
