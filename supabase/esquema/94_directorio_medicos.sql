-- Lista de médicos veterinarios para tutores (16 dic 2026)
-- Idea de una usuaria: si no encuentra horario, ver quién atiende, en qué zonas y en qué horario semanal.
-- Solo salen los médicos que hoy se pueden reservar (mismas reglas que privado.disponible, sin el horario puntual).
-- No se devuelven: teléfono, correo, días bloqueados, advertencias ni suspensiones.
-- Solo para tutores con sesión (privado.yo) y con tope de 60 consultas por hora por cuenta.
CREATE OR REPLACE FUNCTION public.directorio_medicos()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p app.perfiles := privado.yo('tutor'); v jsonb;
begin
  perform privado.limitar('ver_directorio', 60, interval '1 hour');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'nombre', pf.nombre || ' ' || pf.apellidos, 'cedula', m.cedula,
      'cedula_verificada_at', m.cedula_verificada_at, 'presentacion', m.presentacion, 'foto', m.foto,
      'precios', jsonb_build_object('consulta', m.precio_consulta, 'vacunacion', m.precio_vacunacion, 'desparasitacion', m.precio_desparasitacion),
      'medios_pago', m.medios_pago, 'seguro_rc', m.seguro_rc,
      'zonas', (select jsonb_agg(z.alcaldia order by z.alcaldia) from app.mvz_zonas z where z.mvz_id = m.id),
      'horario', (select jsonb_agg(jsonb_build_object('dia', h.dia, 'hora', h.hora) order by h.dia, h.hora) from app.mvz_horario h where h.mvz_id = m.id)
    ) order by pf.nombre, pf.apellidos), '[]'::jsonb) into v
  from app.mvz m
  join app.perfiles pf on pf.id = m.id and not pf.bloqueada and pf.telefono_verificado_at is not null
  where m.estado = 'aprobado' and m.recibe_solicitudes
    and m.cedula_verificada_at is not null and m.comparte_telefono_at is not null
    and coalesce(m.precio_consulta, m.precio_vacunacion, m.precio_desparasitacion) is not null
    and exists (select 1 from app.mvz_zonas z where z.mvz_id = m.id)
    and exists (select 1 from app.mvz_horario h where h.mvz_id = m.id);
  return v;
end $function$
;

revoke all on function public.directorio_medicos() from public, anon, authenticated, service_role;
grant execute on function public.directorio_medicos() to authenticated;
