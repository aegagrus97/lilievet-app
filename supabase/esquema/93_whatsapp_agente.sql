-- LilieVET · Agente de soporte por WhatsApp (11 dic 2026)
-- La Edge Function whatsapp-webhook pasa a Claude (API de Anthropic) cualquier mensaje que no sea de verificación.
-- Aquí se guarda la conversación (contexto de 24 horas para el agente y registro de las preguntas reales),
-- se ponen topes de gasto y se avisa a las administradoras cuando alguien necesita a una persona.
-- Las conversaciones se borran solas a los 90 días.

create table if not exists app.whatsapp_mensajes (
  id bigint generated always as identity,
  telefono text not null,                 -- 10 dígitos (o lo que llegó, si no es de México)
  rol text not null,                      -- persona | agente
  texto text not null,
  wamid text,                             -- id del mensaje entrante en WhatsApp: evita contestar dos veces
  created_at timestamp with time zone not null default now(),
  constraint whatsapp_mensajes_pkey primary key (id),
  constraint whatsapp_mensajes_rol_check check (rol = any (array['persona'::text, 'agente'::text])),
  constraint whatsapp_mensajes_wamid_key unique (wamid)
);
create index if not exists whatsapp_mensajes_tel_idx on app.whatsapp_mensajes (telefono, created_at);
alter table app.whatsapp_mensajes enable row level security;
revoke all on app.whatsapp_mensajes from anon, authenticated;

-- Guarda el mensaje de la persona y devuelve lo que el agente necesita para contestar.
-- Devuelve null si el mensaje ya se había recibido (Meta reintenta) o si se pasó el tope del día.
CREATE OR REPLACE FUNCTION public.srv_wa_recibir(p_wamid text, p_telefono text, p_texto text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tel text := left(coalesce(p_telefono, ''), 20);
begin
  if coalesce(p_wamid, '') = '' or v_tel = '' then return null; end if;
  insert into app.whatsapp_mensajes (telefono, rol, texto, wamid)
    values (v_tel, 'persona', left(coalesce(p_texto, ''), 2000), left(p_wamid, 200))
    on conflict (wamid) do nothing;
  if not found then return null; end if;
  -- Topes: 30 respuestas al día por número y 400 al día en total
  if (select count(*) from app.whatsapp_mensajes where telefono = v_tel and rol = 'agente' and created_at > now() - interval '1 day') >= 30
     or (select count(*) from app.whatsapp_mensajes where rol = 'agente' and created_at > now() - interval '1 day') >= 400 then
    return null;
  end if;
  return jsonb_build_object(
    'historial', coalesce((select jsonb_agg(jsonb_build_object('rol', h.rol, 'texto', h.texto) order by h.id)
       from (select id, rol, texto from app.whatsapp_mensajes
             where telefono = v_tel and created_at > now() - interval '24 hours'
             order by id desc limit 16) h), '[]'::jsonb),
    'cuota', privado.param('cuota_servicio'),
    -- Consulta más barata entre los médicos aprobados (para "hay desde $...")
    'precio_desde', (select min(m.precio_consulta) from app.mvz m join app.perfiles p on p.id = m.id
                     where m.estado = 'aprobado' and not p.bloqueada and m.precio_consulta > 0),
    'minutos_respuesta', privado.param('minutos_respuesta'),
    'horas_para_pagar', privado.param('horas_para_pagar'),
    'horas_cancelacion', privado.param('horas_cancelacion'),
    'horas_anticipacion', privado.param('horas_anticipacion'),
    'dias_agenda', privado.param('dias_agenda'));
end $function$
;

CREATE OR REPLACE FUNCTION public.srv_wa_respuesta(p_telefono text, p_texto text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ insert into app.whatsapp_mensajes (telefono, rol, texto) values (left(coalesce(p_telefono, ''), 20), 'agente', left(coalesce(p_texto, ''), 4000)) $function$
;

-- El agente pide que lo atienda una persona: aviso a las administradoras (sin el número completo)
CREATE OR REPLACE FUNCTION public.srv_wa_pasar_a_persona(p_telefono text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Un aviso por número cada 6 horas, aunque el agente lo pida varias veces
  if exists (select 1 from app.auditoria where accion = 'wa_pasar_a_persona' and objeto_id = right(coalesce(p_telefono, ''), 4)
             and created_at > now() - interval '6 hours') then return; end if;
  perform privado.avisar_admins('soporte', 'WhatsApp: alguien necesita a una persona',
    'El agente de WhatsApp pasó una conversación (número terminado en ' || right(coalesce(p_telefono, ''), 4) || '). Motivo: '
    || left(coalesce(nullif(trim(p_motivo), ''), 'sin motivo'), 300)
    || E'\nLe indicamos que escriba al número de soporte.');
  perform privado.auditar('wa_pasar_a_persona', 'whatsapp', right(coalesce(p_telefono, ''), 4));
end $function$
;

revoke all on function public.srv_wa_recibir(text, text, text) from public, anon, authenticated;
revoke all on function public.srv_wa_respuesta(text, text) from public, anon, authenticated;
revoke all on function public.srv_wa_pasar_a_persona(text, text) from public, anon, authenticated;
grant execute on function public.srv_wa_recibir(text, text, text), public.srv_wa_respuesta(text, text),
  public.srv_wa_pasar_a_persona(text, text) to service_role;

-- Borrado automático a los 90 días (también los registros de verificación)
select cron.schedule('lilievet-wa-limpieza', '17 4 * * *',
  $$delete from app.whatsapp_mensajes where created_at < now() - interval '90 days';
    delete from app.whatsapp_entrantes where created_at < now() - interval '90 days';$$);
