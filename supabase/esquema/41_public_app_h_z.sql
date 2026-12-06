CREATE OR REPLACE FUNCTION public.medicos_en_bloque(p_alcaldia text, p_servicio text, p_inicia_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p app.perfiles := privado.yo('tutor'); v jsonb;
begin
  if not (p_alcaldia = any (privado.alcaldias())) or p_servicio not in ('consulta', 'vacunacion', 'desparasitacion') then
    perform privado.error('Elige una alcaldía y un servicio de la lista.');
  end if;
  perform privado.limitar('ver_agenda', 240, interval '1 hour');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'nombre', pf.nombre || ' ' || pf.apellidos, 'cedula', m.cedula,
      'cedula_verificada_at', m.cedula_verificada_at, 'presentacion', m.presentacion, 'foto', m.foto,
      'precio', privado.precio(m, p_servicio), 'medios_pago', m.medios_pago) order by privado.precio(m, p_servicio), pf.nombre), '[]'::jsonb) into v
  from app.mvz m join app.perfiles pf on pf.id = m.id
  where privado.disponible(m.id, p_alcaldia, p_servicio, p_inicia_at);
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.mi_perfil()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p app.perfiles;
  m app.mvz;
  v_admin boolean;
begin
  if auth.uid() is null then perform privado.error('Inicia sesión para continuar.'); end if;
  select * into p from app.perfiles where id = auth.uid();
  if not found then return null; end if;
  select * into m from app.mvz where id = p.id;
  v_admin := exists (select 1 from app.admins where id = p.id);
  return jsonb_build_object(
    'id', p.id, 'rol', p.rol, 'nombre', p.nombre, 'apellidos', p.apellidos, 'correo', p.correo,
    'telefono', p.telefono, 'telefono_verificado', p.telefono_verificado_at is not null, 'bloqueada', p.bloqueada,
    'es_admin', v_admin, 'panel_abierto', privado.es_admin(),
    'mvz', case when m.id is null then null else jsonb_build_object(
      'estado', m.estado, 'cedula', m.cedula, 'cedula_verificada_at', m.cedula_verificada_at,
      -- El Panel pidió corregir la cédula y todavía no la vuelve a escribir
      'cedula_por_corregir', m.cedula is null and m.cedula_verificada_at is null
                             and exists (select 1 from app.avisos a where a.destinatario_id = m.id and a.tipo = 'cedula'),
      'presentacion', m.presentacion, 'foto', m.foto, 'precio_consulta', m.precio_consulta, 'precio_vacunacion', m.precio_vacunacion,
      'precio_desparasitacion', m.precio_desparasitacion, 'medios_pago', m.medios_pago,
      'advertencias', privado.advertencias_mvz(m.id), 'suspendido_por_cancelaciones', m.suspendido_por_cancelaciones_at is not null,
      'comparte_telefono', m.comparte_telefono_at is not null, 'recibe_solicitudes', m.recibe_solicitudes,
      'zonas', coalesce((select jsonb_agg(alcaldia order by alcaldia) from app.mvz_zonas where mvz_id = m.id), '[]'::jsonb),
      'horario', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'hora', hora) order by dia, hora) from app.mvz_horario where mvz_id = m.id), '[]'::jsonb),
      'bloqueos', coalesce((select jsonb_agg(fecha order by fecha) from app.mvz_bloqueos where mvz_id = m.id and fecha >= (now() at time zone 'America/Mexico_City')::date), '[]'::jsonb)
    ) end,
    'aceptaciones', coalesce((select jsonb_agg(jsonb_build_object('documento', documento, 'version', version, 'aceptado_at', aceptado_at) order by aceptado_at)
                              from app.aceptaciones where cuenta_id = p.id and documento <> 'transferencia_datos'), '[]'::jsonb),
    'avisos_sin_leer', (select count(*) from app.avisos where destinatario_id = p.id and leido_at is null),
    'parametros', jsonb_build_object(
      'cuota', privado.param_int('cuota_servicio'), 'minutos_respuesta', privado.param_int('minutos_respuesta'),
      'horas_cancelacion', privado.param_int('horas_cancelacion'), 'horas_para_pagar', privado.param_int('horas_para_pagar'),
      'exigir_telefono', privado.param('exigir_telefono_verificado') = 'true'::jsonb,
      'alcaldias', to_jsonb(privado.alcaldias()), 'municipios_edomex', to_jsonb(privado.municipios_edomex()))
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.mis_avisos()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p app.perfiles := privado.yo(); v jsonb;
begin
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v from (
    select id, tipo, titulo, cuerpo, solicitud_id, leido_at, created_at from app.avisos
    where destinatario_id = p.id order by created_at desc limit 30) x;
  update app.avisos set leido_at = now() where destinatario_id = p.id and leido_at is null;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.mis_solicitudes()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t app.perfiles := privado.yo('tutor'); v jsonb;
begin
  perform privado.tick();
  select coalesce(jsonb_agg(privado.solicitud_tutor(s) order by s.created_at desc), '[]'::jsonb) into v
  from (select * from app.solicitudes where tutor_id = t.id order by created_at desc limit 40) s;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.mis_solicitudes_mvz()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); v jsonb;
begin
  perform privado.tick();
  select coalesce(jsonb_agg(privado.solicitud_mvz(s, y.id) order by s.inicia_at), '[]'::jsonb) into v
  from app.solicitudes s
  where (s.mvz_id = y.id and (s.estado in ('por_pagar', 'confirmada') or s.inicia_at > now() - interval '30 days'))
     or (s.estado = 'buscando' and exists (select 1 from app.solicitud_opciones o where o.solicitud_id = s.id and o.mvz_id = y.id and o.estado = 'pendiente'));
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.proponer_reagenda(p_solicitud uuid, p_inicia_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); s app.solicitudes;
begin
  select * into s from app.solicitudes where id = p_solicitud and mvz_id = y.id for update;
  if not found or s.estado not in ('por_pagar', 'confirmada') then perform privado.error('Solo se puede cambiar el horario de una consulta aceptada o confirmada.'); end if;
  if s.llegada_at is not null then perform privado.error('Ya registraste tu llegada. La consulta ya no puede cambiar de horario.'); end if;
  if s.reagendas >= 1 then perform privado.error('Esta consulta ya cambió de horario una vez.'); end if;
  if s.reagenda_propuesta_at is not null then perform privado.error('Ya hay un cambio de horario pendiente de respuesta.'); end if;
  if now() >= s.inicia_at then perform privado.error('El horario de la consulta ya empezó.'); end if;
  if p_inicia_at is null or p_inicia_at = s.inicia_at or p_inicia_at < now() + interval '2 hours' or p_inicia_at > s.inicia_original_at + interval '30 days'
     or extract(minute from p_inicia_at at time zone 'America/Mexico_City') <> 0
     or extract(hour from p_inicia_at at time zone 'America/Mexico_City') not in (6, 8, 10, 12, 14, 16, 18, 20) then
    perform privado.error('Elige un bloque futuro dentro de los 30 días siguientes a la fecha original.');
  end if;
  if exists (select 1 from app.solicitudes x where x.mvz_id = y.id and x.inicia_at = p_inicia_at and x.estado in ('por_pagar', 'confirmada')) then
    perform privado.error('Ya tienes una consulta en ese horario.');
  end if;
  perform privado.limitar('proponer_reagenda', 6, interval '1 day');
  update app.solicitudes set reagenda_propuesta_at = p_inicia_at, reagenda_por = 'mvz' where id = s.id;
  perform privado.avisar(s.tutor_id, 'reagenda', 'El médico veterinario propone otro horario',
    'Propone mover tu consulta al ' || privado.cuando(p_inicia_at) || '. Entra a LilieVET para aceptar o conservar el horario actual.', s.id);
end $function$
;

CREATE OR REPLACE FUNCTION public.reportar(p_solicitud uuid, p_tipo text, p_detalle text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p app.perfiles := privado.yo();
  s app.solicitudes;
  v_det text := privado.txt(p_detalle, 10, 1000, 'El detalle del reporte (al menos 10 caracteres)');
begin
  if p_tipo is null or p_tipo not in ('inasistencia_mvz', 'reembolso', 'tutor_ausente', 'datos_personales', 'otro') then perform privado.error('Elige el tipo de reporte.'); end if;
  if p.rol = 'tutor' and p_tipo = 'tutor_ausente' or p.rol = 'mvz' and p_tipo in ('inasistencia_mvz', 'reembolso') then
    perform privado.error('Ese tipo de reporte no corresponde a tu cuenta.');
  end if;
  perform privado.limitar('reportar', 5, interval '1 day');

  if p_solicitud is not null then
    select * into s from app.solicitudes where id = p_solicitud and (tutor_id = p.id or mvz_id = p.id);
    if not found then perform privado.error('No encontramos esa consulta.'); end if;
    if p_tipo in ('inasistencia_mvz', 'tutor_ausente') then
      if s.estado not in ('confirmada', 'realizada') or now() < s.inicia_at or now() > s.termina_at + interval '7 days' then
        perform privado.error('Este reporte se puede enviar desde que empieza el horario de la consulta y hasta 7 días después.');
      end if;
    end if;
  elsif p_tipo not in ('datos_personales', 'otro') then
    perform privado.error('Elige la consulta de la que trata el reporte.');
  end if;

  begin
    insert into app.reportes (solicitud_id, autor_id, tipo, detalle) values (p_solicitud, p.id, p_tipo, v_det);
  exception when unique_violation then
    perform privado.error('Ya tenemos un reporte abierto de este tipo para esa consulta. Lo estamos revisando.');
  end;
  perform privado.avisar_admins('reporte', 'Reporte nuevo', 'Hay un reporte nuevo por revisar en el Panel.', p_solicitud);
  -- Se pide la versión de la otra parte antes de decidir (48 horas). "Otro asunto" del médico queda privado entre él y LilieVET (puede ser un incidente de seguridad).
  -- Las columnas version_medico / version_medico_at guardan la versión de la otra parte: del médico si reportó el tutor, del tutor si reportó el médico.
  if p.rol = 'tutor' and p_tipo in ('inasistencia_mvz', 'reembolso') and s.mvz_id is not null then
    perform privado.avisar(s.mvz_id, 'reporte_mvz', 'El tutor reportó un problema con una consulta',
      'Cuéntanos tu versión en las próximas 48 horas desde Solicitudes, en la consulta del ' || privado.cuando(s.inicia_at) || '. La revisamos antes de decidir.', s.id);
  elsif p.rol = 'mvz' and p_solicitud is not null and p_tipo = 'tutor_ausente' then
    perform privado.avisar(s.tutor_id, 'reporte_tutor', 'El médico veterinario reportó un problema con una consulta',
      'Cuéntanos tu versión en las próximas 48 horas desde Mis consultas, en la consulta del ' || privado.cuando(s.inicia_at) || '. La revisamos antes de decidir.', s.id);
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.responder_encuesta(p_solicitud uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t app.perfiles := privado.yo('tutor'); s app.solicitudes;
begin
  select * into s from app.solicitudes where id = p_solicitud and tutor_id = t.id;
  if not found or s.estado not in ('realizada', 'mvz_no_asistio') or s.cerrada_at < now() - interval '30 days' then
    perform privado.error('Esta encuesta ya no está disponible.');
  end if;
  begin
    insert into app.encuestas (solicitud_id, tutor_id, se_presento, puntualidad, trato, recomendaria, comentario)
    values (s.id, t.id, coalesce((p ->> 'se_presento')::boolean, true), (p ->> 'puntualidad')::smallint, (p ->> 'trato')::smallint,
            (p ->> 'recomendaria')::smallint, privado.txt(p ->> 'comentario', 0, 1000, 'El comentario'));
  exception
    when unique_violation then perform privado.error('Ya respondiste esta encuesta. Gracias.');
    when check_violation or invalid_text_representation or numeric_value_out_of_range then perform privado.error('Revisa tus respuestas e intenta de nuevo.');
  end;
end $function$
;

CREATE OR REPLACE FUNCTION public.responder_reagenda(p_solicitud uuid, p_acepta boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p app.perfiles := privado.yo(); s app.solicitudes; v_otro uuid; v_quien text;
begin
  select * into s from app.solicitudes where id = p_solicitud for update;
  if not found or s.estado not in ('por_pagar', 'confirmada') or s.reagenda_propuesta_at is null
     or not ((coalesce(s.reagenda_por, 'mvz') = 'mvz' and s.tutor_id = p.id) or (s.reagenda_por = 'tutor' and s.mvz_id = p.id)) then
    perform privado.error('No hay un cambio de horario por responder.');
  end if;
  v_otro := case when p.id = s.tutor_id then s.mvz_id else s.tutor_id end;
  v_quien := case when p.id = s.tutor_id then 'El tutor' else 'El médico veterinario' end;
  if p_acepta then
    if s.llegada_at is not null then perform privado.error('El médico veterinario ya registró su llegada. La consulta ya no puede cambiar de horario.'); end if;
    if s.reagenda_propuesta_at <= now() then perform privado.error('El horario propuesto ya pasó.'); end if;
    if s.estado = 'por_pagar' and s.reagenda_propuesta_at - interval '30 minutes' <= now() then
      perform privado.error('Ese horario es demasiado pronto para pagar la cuota a tiempo.');
    end if;
    begin
      update app.solicitudes set inicia_at = s.reagenda_propuesta_at, termina_at = s.reagenda_propuesta_at + interval '2 hours',
        reagendas = reagendas + 1, reagenda_propuesta_at = null, reagenda_por = null,
        pagar_antes_de = case when s.estado = 'por_pagar' then least(s.pagar_antes_de, s.reagenda_propuesta_at - interval '30 minutes') else pagar_antes_de end
        where id = s.id;
    exception when unique_violation then
      perform privado.error('Ese horario ya se ocupó. Conserva el horario actual o cancela.');
    end;
    perform privado.avisar(v_otro, 'reagenda', v_quien || ' aceptó el cambio de horario',
      'La consulta queda para el ' || privado.cuando(s.reagenda_propuesta_at) || '.', s.id);
  else
    update app.solicitudes set reagenda_propuesta_at = null, reagenda_por = null where id = s.id;
    perform privado.avisar(v_otro, 'reagenda', v_quien || ' no aceptó el cambio de horario',
      'La consulta sigue para el ' || privado.cuando(s.inicia_at) || '.', s.id);
  end if;
  perform privado.auditar('responder_reagenda', 'solicitud', s.id::text, jsonb_build_object('acepta', p_acepta, 'responde', case when p.id = s.tutor_id then 'tutor' else 'mvz' end));
end $function$
;

CREATE OR REPLACE FUNCTION public.responder_solicitud(p_solicitud uuid, p_acepta boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  y app.perfiles := privado.yo('mvz');
  m app.mvz;
  s app.solicitudes;
  o app.solicitud_opciones;
  r record;
begin
  if p_acepta is null then perform privado.error('Elige aceptar o rechazar.'); end if;
  select * into o from app.solicitud_opciones where solicitud_id = p_solicitud and mvz_id = y.id;
  if o.solicitud_id is null then perform privado.error('Esta solicitud ya no está esperando tu respuesta.'); end if;
  select * into s from app.solicitudes where id = p_solicitud for update;
  select * into o from app.solicitud_opciones where solicitud_id = p_solicitud and mvz_id = y.id;
  if s.id is null or s.estado <> 'buscando' or o.estado <> 'pendiente' then
    perform privado.error('Esta solicitud ya no está esperando tu respuesta.');
  end if;
  if o.vence_at <= now() then
    perform privado.tick();
    return jsonb_build_object('resultado', 'vencida');
  end if;

  if not p_acepta then
    update app.solicitud_opciones set estado = 'rechazada', respondida_at = now() where solicitud_id = s.id and orden = o.orden;
    perform privado.ofrecer_siguiente(s.id);
    return jsonb_build_object('resultado', 'rechazada');
  end if;

  select * into m from app.mvz where id = y.id;
  if not privado.disponible(y.id, s.alcaldia, s.servicio, s.inicia_at) then
    perform privado.error('Ya no puedes tomar esta solicitud: revisa que tu cuenta esté activa y que no tengas otra consulta en ese horario.');
  end if;
  begin
    update app.solicitudes set estado = 'por_pagar', mvz_id = y.id, precio_servicio = privado.precio(m, s.servicio), aceptada_at = now(),
      pagar_antes_de = least(now() + make_interval(hours => privado.param_int('horas_para_pagar')), s.inicia_at - interval '30 minutes')
      where id = s.id;
  exception when unique_violation then
    perform privado.error('Ya tienes otra consulta en ese mismo horario.');
  end;
  update app.solicitud_opciones set estado = 'aceptada', respondida_at = now() where solicitud_id = s.id and orden = o.orden;
  update app.solicitud_opciones set estado = 'descartada', respondida_at = now() where solicitud_id = s.id and estado = 'en_espera';

  -- Otras solicitudes que esperaban a este médico en el mismo bloque pasan a su siguiente opción
  for r in select o2.solicitud_id, o2.orden from app.solicitud_opciones o2 join app.solicitudes s2 on s2.id = o2.solicitud_id
           where o2.mvz_id = y.id and o2.estado = 'pendiente' and s2.inicia_at = s.inicia_at and s2.id <> s.id loop
    update app.solicitud_opciones set estado = 'descartada', respondida_at = now() where solicitud_id = r.solicitud_id and orden = r.orden;
    perform privado.ofrecer_siguiente(r.solicitud_id);
  end loop;

  -- El correo y el WhatsApp de este aviso llevan el enlace directo al cobro (ver enviar-avisos)
  perform privado.avisar(s.tutor_id, 'aceptada', 'Un médico veterinario aceptó tu solicitud',
    (select 'Para confirmar tu consulta del ' || privado.cuando(x.inicia_at) || ', paga la cuota de servicio de $' || x.cuota
            || ' antes del ' || privado.cuando(x.pagar_antes_de) || '. Si no se paga a tiempo, el horario se libera y no se cobra nada.'
     from app.solicitudes x where x.id = s.id), s.id);
  return jsonb_build_object('resultado', 'aceptada');
end $function$
;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sincronizar_telefono()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p app.perfiles := privado.yo();
  v_tel text; v_conf timestamptz;
begin
  select regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g'), u.phone_confirmed_at into v_tel, v_conf from auth.users u where u.id = p.id;
  if v_conf is null or char_length(v_tel) < 10 then return false; end if;
  update app.perfiles set telefono = right(v_tel, 10), telefono_verificado_at = v_conf where id = p.id;
  return true;
end $function$

CREATE OR REPLACE FUNCTION public.horarios_reagenda(p_solicitud uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t app.perfiles := privado.yo('tutor'); s app.solicitudes; v jsonb;
begin
  select * into s from app.solicitudes where id = p_solicitud and tutor_id = t.id;
  if not found or s.estado not in ('por_pagar', 'confirmada') or s.mvz_id is null then perform privado.error('Esta consulta ya no puede cambiar de horario.'); end if;
  perform privado.limitar('ver_agenda', 240, interval '1 hour');
  select coalesce(jsonb_agg(c.inicia order by c.inicia), '[]'::jsonb) into v
  from (
    select distinct ((d.dia + make_interval(hours => h.hora::integer)) at time zone 'America/Mexico_City') as inicia
    from generate_series(((now() at time zone 'America/Mexico_City')::date)::timestamp,
                         ((s.inicia_original_at at time zone 'America/Mexico_City')::date + 30)::timestamp, interval '1 day') as d (dia)
    join app.mvz_horario h on h.mvz_id = s.mvz_id and h.dia = extract(isodow from d.dia)
  ) c
  where c.inicia >= now() + make_interval(hours => privado.param_int('horas_anticipacion'))
    and c.inicia <= s.inicia_original_at + interval '30 days'
    and c.inicia <> s.inicia_at
    and privado.disponible(s.mvz_id, s.alcaldia, s.servicio, c.inicia);
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.pedir_reagenda(p_solicitud uuid, p_inicia_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t app.perfiles := privado.yo('tutor'); s app.solicitudes;
begin
  select * into s from app.solicitudes where id = p_solicitud and tutor_id = t.id for update;
  if not found or s.estado not in ('por_pagar', 'confirmada') or s.mvz_id is null then perform privado.error('Esta consulta ya no puede cambiar de horario.'); end if;
  if s.llegada_at is not null then perform privado.error('El médico veterinario ya registró su llegada. La consulta ya no puede cambiar de horario.'); end if;
  if s.reagendas >= 1 then perform privado.error('Esta consulta ya cambió de horario una vez.'); end if;
  if s.reagenda_propuesta_at is not null then perform privado.error('Ya hay un cambio de horario pendiente de respuesta.'); end if;
  if now() >= s.inicia_at then perform privado.error('El horario de la consulta ya empezó.'); end if;
  if p_inicia_at is null or p_inicia_at = s.inicia_at
     or p_inicia_at < now() + make_interval(hours => privado.param_int('horas_anticipacion'))
     or p_inicia_at > s.inicia_original_at + interval '30 days'
     or not privado.disponible(s.mvz_id, s.alcaldia, s.servicio, p_inicia_at) then
    perform privado.error('Ese horario ya no está disponible. Elige otro.');
  end if;
  perform privado.limitar('pedir_reagenda', 6, interval '1 day');
  update app.solicitudes set reagenda_propuesta_at = p_inicia_at, reagenda_por = 'tutor' where id = s.id;
  perform privado.avisar(s.mvz_id, 'reagenda', 'El tutor pide otro horario',
    'Pide mover la consulta del ' || privado.cuando(s.inicia_at) || ' al ' || privado.cuando(p_inicia_at) || '. Entra a LilieVET para aceptar o conservar el horario.', s.id);
end $function$
;

-- El médico registra que llegó: escribe el código de visita que le da el tutor
CREATE OR REPLACE FUNCTION public.registrar_llegada(p_solicitud uuid, p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); s app.solicitudes;
begin
  select * into s from app.solicitudes where id = p_solicitud and mvz_id = y.id for update;
  if not found or s.estado not in ('confirmada', 'realizada') then perform privado.error('Esta consulta no está confirmada.'); end if;
  if s.llegada_at is not null then perform privado.error('Ya registraste tu llegada a esta consulta.'); end if;
  if now() < s.inicia_at - interval '1 hour' or now() > s.termina_at + interval '6 hours' then
    perform privado.error('El código se registra desde una hora antes del horario hasta seis horas después.');
  end if;
  -- Máximo 10 intentos por hora. Un código equivocado no lanza error (así el intento sí queda contado)
  perform privado.limitar('codigo_visita', 10, interval '1 hour');
  if coalesce(btrim(p_codigo), '') <> s.codigo_visita then return jsonb_build_object('ok', false); end if;
  update app.solicitudes set llegada_at = now() where id = s.id;
  perform privado.auditar('llegada_mvz', 'solicitud', s.id::text);
  return jsonb_build_object('ok', true, 'llegada_at', now());
end $function$
;

-- El médico responde a un reporte del tutor (no se ha presentado / reembolso) con su versión
CREATE OR REPLACE FUNCTION public.responder_reporte_mvz(p_reporte uuid, p_version text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); r app.reportes; v text := privado.txt(p_version, 10, 1000, 'Tu versión (al menos 10 caracteres)');
begin
  select r2.* into r from app.reportes r2 join app.solicitudes s on s.id = r2.solicitud_id
    where r2.id = p_reporte and s.mvz_id = y.id and r2.autor_id = s.tutor_id and r2.tipo in ('inasistencia_mvz', 'reembolso') for update of r2;
  if not found then perform privado.error('No encontramos ese reporte.'); end if;
  if r.estado <> 'abierto' then perform privado.error('Este reporte ya se resolvió.'); end if;
  if r.version_medico is not null then perform privado.error('Ya enviaste tu versión.'); end if;
  if now() > r.created_at + interval '48 hours' then perform privado.error('Ya pasaron las 48 horas para enviar tu versión.'); end if;
  update app.reportes set version_medico = v, version_medico_at = now() where id = r.id;
  perform privado.avisar_admins('reporte', 'El médico respondió un reporte', 'Ya está la versión del médico en el Panel, en Reportes.', r.solicitud_id);
  perform privado.auditar('version_medico', 'reporte', r.id::text);
end $function$
;

CREATE OR REPLACE FUNCTION public.responder_reporte_tutor(p_reporte uuid, p_version text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t app.perfiles := privado.yo('tutor'); r app.reportes; v text := privado.txt(p_version, 10, 1000, 'Tu versión (al menos 10 caracteres)');
begin
  -- Se guarda en version_medico / version_medico_at: ahí va la versión de la otra parte
  select r2.* into r from app.reportes r2 join app.solicitudes s on s.id = r2.solicitud_id
    where r2.id = p_reporte and s.tutor_id = t.id and r2.autor_id = s.mvz_id and r2.tipo = 'tutor_ausente' for update of r2;
  if not found then perform privado.error('No encontramos ese reporte.'); end if;
  if r.estado <> 'abierto' then perform privado.error('Este reporte ya se resolvió.'); end if;
  if r.version_medico is not null then perform privado.error('Ya enviaste tu versión.'); end if;
  if now() > r.created_at + interval '48 hours' then perform privado.error('Ya pasaron las 48 horas para enviar tu versión.'); end if;
  update app.reportes set version_medico = v, version_medico_at = now() where id = r.id;
  perform privado.avisar_admins('reporte', 'El tutor respondió un reporte', 'Ya está la versión del tutor en el Panel, en Reportes.', r.solicitud_id);
  perform privado.auditar('version_tutor', 'reporte', r.id::text);
end $function$
;

-- Cláusula 7.3 de los Términos: el médico ya está en el domicilio y no puede atender
-- porque la mascota necesita hospital, la información era falsa o no puede trabajar con seguridad: la cuota no se reembolsa
CREATE OR REPLACE FUNCTION public.cerrar_en_domicilio(p_solicitud uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y app.perfiles := privado.yo('mvz'); s app.solicitudes;
begin
  if p_motivo is null or p_motivo not in ('La mascota necesita atención en hospital', 'La información de la solicitud no es correcta', 'No puedo atender con seguridad') then
    perform privado.error('Elige un motivo de la lista.');
  end if;
  select * into s from app.solicitudes where id = p_solicitud and mvz_id = y.id for update;
  if not found or s.estado not in ('confirmada', 'realizada') then perform privado.error('Esta consulta ya está cerrada.'); end if;
  -- El código de visita no es obligatorio (solo sirve de prueba si el tutor reclama); basta con estar en el horario
  if now() < s.inicia_at - interval '1 hour' then perform privado.error('Esto se usa al llegar al domicilio. Si no podrás ir, cancela la consulta.'); end if;
  if now() > s.termina_at + interval '6 hours' then perform privado.error('Ya pasó el plazo para hacerlo desde la app. Envía un reporte.'); end if;
  update app.solicitudes set estado = 'tutor_ausente', cerrada_at = now(), motivo_cierre = p_motivo, reagenda_propuesta_at = null where id = s.id;
  perform privado.avisar(s.tutor_id, 'cierre', 'No fue posible atender a tu mascota',
    'El médico veterinario llegó a tu domicilio y no pudo atender. Motivo: ' || p_motivo || '. Según la cláusula 7.3 de los Términos, la cuota de servicio no se reembolsa. Si no estás de acuerdo, envía un reporte desde la consulta.', s.id);
  perform privado.auditar('cerrar_en_domicilio', 'solicitud', s.id::text, jsonb_build_object('motivo', p_motivo));
end $function$
;
