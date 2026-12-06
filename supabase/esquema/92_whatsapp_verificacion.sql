-- LilieVET · Verificación automática del celular por WhatsApp (5 dic 2026)
-- El tutor toca "Enviar mensaje por WhatsApp" en su Perfil: se abre WhatsApp con un mensaje que trae su correo.
-- La Edge Function whatsapp-webhook recibe ese mensaje de Meta (firmado) y llama a srv_verificar_celular_wa
-- con el número del remitente (lo pone WhatsApp, no se puede falsificar) y el correo del texto.
--   - Si el número es el registrado en esa cuenta: queda verificada y le llega el aviso "Tu celular quedó verificado".
--   - Si no: se avisa a las administradoras para revisarlo a mano (Panel → Tutores → "Marcar verificado").

create table if not exists app.whatsapp_entrantes (
  wamid text not null,                    -- id del mensaje en WhatsApp: evita procesar dos veces el mismo
  telefono text not null,                 -- 10 dígitos (o lo que llegó, si no es de México)
  correo text,
  resultado text not null default 'recibido',
  created_at timestamp with time zone not null default now(),
  constraint whatsapp_entrantes_pkey primary key (wamid)
);
create index if not exists whatsapp_entrantes_tel_idx on app.whatsapp_entrantes (telefono, created_at);
alter table app.whatsapp_entrantes enable row level security;
revoke all on app.whatsapp_entrantes from anon, authenticated;

-- Devuelve: verificado | ya_verificado | no_coincide | repetido | limite
CREATE OR REPLACE FUNCTION public.srv_verificar_celular_wa(p_wamid text, p_telefono text, p_correo text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tel text := left(coalesce(p_telefono, ''), 20);
  v_correo text := lower(left(trim(coalesce(p_correo, '')), 200));
  p app.perfiles;
  v_res text;
begin
  if coalesce(p_wamid, '') = '' then return 'repetido'; end if;
  insert into app.whatsapp_entrantes (wamid, telefono, correo) values (left(p_wamid, 200), v_tel, v_correo)
    on conflict (wamid) do nothing;
  if not found then return 'repetido'; end if;   -- Meta reintenta: el mismo mensaje no se procesa dos veces

  -- Freno: más de 5 intentos de un mismo número en una hora ya no se contestan
  if (select count(*) from app.whatsapp_entrantes where telefono = v_tel and created_at > now() - interval '1 hour') > 5 then
    v_res := 'limite';
  else
    select * into p from app.perfiles where lower(correo) = v_correo and v_correo <> '' and not bloqueada;
    if found and v_tel ~ '^[0-9]{10}$' and p.telefono = v_tel then
      if p.telefono_verificado_at is not null then
        v_res := 'ya_verificado';
      else
        update app.perfiles set telefono_verificado_at = now() where id = p.id;
        perform privado.avisar(p.id, 'celular', 'Tu celular quedó verificado', 'Confirmamos tu número. Ya puedes solicitar consultas en LilieVET.');
        perform privado.auditar('cuenta_verificar_telefono_wa', 'perfil', p.id::text);
        v_res := 'verificado';
      end if;
    else
      -- Mismo resultado exista o no la cuenta: así nadie puede averiguar por WhatsApp qué correos están registrados
      v_res := 'no_coincide';
      perform privado.avisar_admins('celular', 'Celular por revisar',
        'Alguien intentó verificar por WhatsApp la cuenta ' || coalesce(nullif(v_correo, ''), '(sin correo)')
        || ' desde un número que no es el registrado'
        || case when p.id is null then ', o esa cuenta no existe.' else '.' end
        || ' Revísalo en Panel → Tutores y, si corresponde, márcalo verificado a mano.');
    end if;
  end if;
  update app.whatsapp_entrantes set resultado = v_res where wamid = left(p_wamid, 200);
  return v_res;
end $function$
;

revoke all on function public.srv_verificar_celular_wa(text, text, text) from public, anon, authenticated;
grant execute on function public.srv_verificar_celular_wa(text, text, text) to service_role;
