# LilieVET · Tu vet a domicilio

Webapp para agendar consultas veterinarias a domicilio para perros y gatos en la Ciudad de México, con médicos veterinarios independientes y con cédula verificada.

Publicada en **https://aegagrus97.github.io/lilievet-app/**

## Cómo funciona

1. El tutor elige servicio, horario y de uno a tres médicos veterinarios de su zona.
2. El médico acepta o rechaza. Si no responde en una hora, la solicitud pasa a la siguiente opción.
3. Cuando uno acepta, el tutor paga la cuota de servicio y cada parte recibe los datos de contacto de la otra.
4. La consulta, las vacunas y los productos se pagan directo al médico veterinario.

LilieVET conecta y agenda. No presta servicios veterinarios, no cobra ni paga nada al médico veterinario y **no es un servicio de urgencias**.

## Qué hay aquí

Solo los archivos de la página. Son estáticos: no hay servidor en este repositorio.

| Carpeta | Contenido |
| --- | --- |
| `js/` | La aplicación (tutor, médico veterinario y panel) |
| `ds/`, `css/`, `fonts/`, `img/`, `icons/` | Sistema de diseño LilieVET, estilos, fuentes y gráficos |
| `vendor/` | Librerías del navegador, incluidas en el repositorio para no depender de terceros |
| `config.js` | Dirección del proyecto de Supabase y su clave publishable |
| `_headers` | Cabeceras de seguridad (las aplica Cloudflare Pages; GitHub Pages no admite cabeceras propias) |

Las cuentas, la base de datos y las funciones del servidor viven en Supabase, fuera de este repositorio.

## Sobre `config.js`

La clave que aparece ahí es la **publishable**, pensada para ir en el navegador: no da acceso a ninguna tabla. Todo pasa por funciones que revisan quién llama, su rol y el estado de los datos. Las claves secretas nunca van en este repositorio.

## Seguridad: qué está cubierto y qué falta

Lo que ya protege esta webapp (código de este repositorio):

- CSP estricta (`<meta>` en `index.html` + `_headers`), sin scripts ni estilos en línea, sin terceros.
- `js/guardia.js` evita que la página se abra escondida dentro de otro sitio.
- Todas las operaciones pasan por funciones (`rpc`) en Supabase; la app nunca lee ni escribe tablas directo.
- El pago (`api.pagar`) valida que la URL que llega del servidor sea `https://` y de un dominio de Mercado Pago antes de abrirla, para no seguir una redirección maliciosa.
- Los enlaces que abren pestaña nueva usan `rel="noopener noreferrer"`.
- El service worker solo guarda archivos propios; nunca respuestas de Supabase.
- Los mensajes de error que ve la persona son genéricos; no exponen detalles internos.

Lo que vive fuera del navegador:

1. **Hecho (3 dic 2026): las cabeceras de `_headers` ya se aplican.** La app se publica en **Cloudflare Pages** (proyecto `lilievet-app`, conectado a `main`; cada cambio en `main` se publica solo) con el dominio `app.lilievet.com`. GitHub Pages quedó despublicado.
2. **La autorización del servidor ya está versionada y revisada.** Las funciones de Supabase, sus permisos y las Edge Functions están copiadas en [`supabase/`](supabase/README.md), con el resultado de la revisión del 15 de noviembre de 2026 y cuatro pendientes menores. Si cambias algo en Supabase, actualiza esa carpeta en el mismo cambio.

### Pendientes (3 dic 2026)

- [ ] **Al pasar Mercado Pago a credenciales de producción, BORRAR el secreto `MP_PAYER_PRUEBA`** (Supabase → Edge Functions → Secrets). Si se queda, los cobros reales salen con el correo del comprador de prueba y fallan.
- [ ] En Mercado Pago → Webhooks, poner también en **Producción** la URL `https://wqxirebttvrodhqddsag.supabase.co/functions/v1/mp-webhook` con el evento **Pagos**, y desmarcar "Order (Mercado Pago)" y "Pedidos comerciales".
- [x] Borrar la función `webhook-pago` en Supabase → Edge Functions. Hecho el 3 dic 2026 (ya no existe; el webhook activo es `mp-webhook`).
- [ ] **Contraseñas filtradas** (Auth → Attack Protection → "Prevent use of leaked passwords"): solo disponible en el plan Pro de Supabase. Activarla al pasar a Pro.
- [ ] **14 dic 2026:** revisar si los correos de avisos (avisos@lilievet.com) siguen cayendo en spam en Outlook. DMARC (`p=none`) agregado el 3 dic; si sigue, revisar los reportes DMARC que llegan a hola@lilievet.com y el panel de Resend.

Hecho el 3 dic 2026: cobro seguro restaurado (`crear-pago` con Checkout Pro clásico, sesión obligatoria, monto de la base, regreso a `APP_URL#/consultas`, nombre y apellidos del tutor) y probado de punta a punta; mensaje claro cuando se acaba el cupo de correos; límites de Auth (100 correos/h, 60 entradas/registros cada 5 min); rama `main` protegida (sin borrar ni force push) y 2FA en GitHub; CAPTCHA invisible de Cloudflare Turnstile en entrar, crear cuenta y recuperar contraseña.

### Pendientes de la revisión "como atacante" (16 nov 2026)

Estos tres no se arreglan con código; se cierran en los paneles de Supabase y GitHub:

1. **Proyecto anterior de Supabase (`LilieVET-v3-2`): pausado el 16 nov 2026.** Mientras esté pausado nadie puede entrar. Se puede restaurar desde el panel de Supabase; si se reactiva, vuelve a aplicar lo siguiente. Antes de pausarlo seguía activo, su dirección y su clave están en el repositorio público `lilieVET`, guarda documentos de prueba y su panel de administración no pide doble factor. El 3 dic 2026 se archivó ese repositorio y se despublicó su página.
2. ~~**Proteger la cuenta de GitHub y la rama `main`.**~~ **Resuelto el 3 dic 2026** (dos pasos y regla "Proteger main").
3. **Revisar Supabase Auth:** CAPTCHA en registro e inicio de sesión, contraseña mínima de 10 caracteres también en el servidor, confirmación de correo obligatoria, protección de contraseñas filtradas y límite de SMS por hora.

### Hecho: correo de los avisos con dominio propio (3 dic 2026)

Los avisos salen de `LilieVET <avisos@lilievet.com>` (dominio verificado en Resend) y llegan a cualquier correo, no solo al de prueba.

### Pendiente: verificar el celular con código por WhatsApp (20 nov 2026)

Hoy no hay proveedor de SMS en Supabase, así que el celular se verifica a mano: el tutor toca "Enviar mensaje por WhatsApp" en su Perfil (abre WhatsApp de soporte con un mensaje que trae su correo), se revisa que el número coincida y se marca en Panel → Tutores → "Marcar verificado". Los médicos quedan verificados al aprobarlos. Plan: mandar el código por WhatsApp directo con la API de Meta (sin Twilio). Requisitos, en orden:

1. Dominio propio con una página web sencilla de LilieVET (también sirve para el remitente de correo, ver arriba).
2. Portafolio en Meta Business (business.facebook.com) y **verificación del negocio**: documentos con el mismo nombre legal y domicilio (p. ej. constancia de situación fiscal) y, de preferencia, un correo del dominio.
3. Un número de celular dedicado a la API (lo más simple: un chip nuevo).
4. Nombre visible aprobado y una **plantilla de autenticación** aprobada (con botón "Copiar código").
5. Método de pago en Meta. Se cobra por mensaje entregado; no hay renta mensual si se usa la API de Meta directo.
6. Programar el envío (función en Supabase) y cambiar la pantalla de Celular. Con la misma cuenta se pueden mandar los avisos por WhatsApp: la función `enviar-avisos` ya está lista y solo faltan los secretos `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` y `WHATSAPP_TEMPLATE`. La plantilla (categoría utilidad, es_MX) lleva dos variables: `{{1}}` = título del aviso y `{{2}}` = enlace. Ejemplo: "LilieVET: {{1}}. Entra aquí: {{2}}". Para el aviso "médico aceptó", el enlace abre directo el cobro de la cuota (`#/consultas/<id>/pagar`).

Límite inicial: 250 personas por día; sube con la verificación y el buen uso.

### Pendiente: verificación automática del celular por WhatsApp (20 nov 2026)

Hacer antes que el código por WhatsApp de arriba: es menos trámite. Pasar el número de soporte (o uno nuevo, con chip dedicado) a la API oficial de WhatsApp Business de Meta y crear una función en Supabase que reciba los mensajes entrantes:

- Toma el número del remitente (lo da WhatsApp, no se puede falsificar) y el correo del mensaje ya escrito.
- Si el número coincide con el de esa cuenta: la marca verificada (dispara el aviso "Tu celular quedó verificado") y contesta automáticamente.
- Si no coincide: contesta que el número no es el registrado y queda pendiente en el Panel para revisión manual.

No necesita plantilla de autenticación (el tutor escribe primero) y las respuestas dentro de las 24 horas no se cobran.

**Número (por decidir):** chip nuevo solo para la API, o el de soporte actual (55 4803 1238, que está en WhatsApp Business) con "coexistencia": Meta ya permite usar el mismo número en la app y en la API, pero casi siempre se conecta con un proveedor externo y la app debe abrirse al menos cada 13 días.

**Estado (6 dic 2026): funciona con el número de prueba de Meta (+1 555 630 9498).** App "LilieVET" en Meta for Developers (portafolio Katia Moctezuma), publicada, webhook verificado y suscrito a `messages`, cuenta de WhatsApp suscrita a la app (`POST 1173215855211643/subscribed_apps`). Probado: llega el mensaje, la base responde y WhatsApp contesta. Falta:
1. ~~Token permanente~~ Hecho el 6 dic 2026: usuario del sistema `lilievet-api` (administrador) con la app y la cuenta de WhatsApp; token sin vencimiento en `WHATSAPP_TOKEN`.
2. **Número real (12 dic 2026):** +52 55 2218 5172, display name LilieVET, Phone number ID `1520778347785443`, en la cuenta "Katia's Production WhatsApp account" (distinta de la de prueba). Estado: en revisión de Meta, falta "Register". Cuenta (WABA) `1158400353614138`. Hecho el 12 dic: suscrita a la app (`subscribed_apps`), asignada a `lilievet-api` con control total, método de pago (Visa), plantilla `lilievet_aviso` enviada a revisión en esta cuenta. Verificación del negocio: la del 6 dic fue rechazada (el portafolio no tenía nombre legal, dirección ni teléfono). El 12 dic se llenó la información del negocio igual que la constancia del SAT y se reenvió: sociedad unipersonal registrada, confirmación por dominio lilievet.com (ya verificado), documento Constancia de Situación Fiscal SAT. Meta tarda unos 2 días hábiles; plan B si la rechazan: "Aún no registrado" con identificación oficial. **12 dic: número registrado ("Conectado"), `WHATSAPP_PHONE_ID` = 1520778347785443, probado (agente y verificación) y el botón del Perfil ya apunta al 55 2218 5172 (`verificarWhatsapp` en config.js).** Antes decía: al quedar registrado, cambiar `WHATSAPP_PHONE_ID`, y en la app apuntar el botón de verificación al número nuevo (el 55 4803 1238 queda para soporte humano).
3. Cambiar el texto del Perfil para decir que se verifica al instante.

**Avisos por WhatsApp (6 dic 2026):** plantilla `lilievet_aviso` (Utilidad, es_MX) enviada a revisión. Cuerpo: "Hola, tienes un aviso nuevo en LilieVET: *{{1}}* — Entra a {{2}} para ver los detalles." Cuando esté **Activa**, agregar el secreto `WHATSAPP_TEMPLATE` = `lilievet_aviso` y mandar un aviso de prueba. Con el número de prueba solo llega a los destinatarios agregados en Meta (máx. 5).

**Verificación del negocio (6 dic 2026):** enviada en Meta como sociedad unipersonal registrada, a nombre de Katia (constancia del SAT, RESICO, actividad de procesamiento de información y páginas web desde el 21 nov 2026), sitio lilievet.com. Meta tarda unos 2 días hábiles.

**Código (5 dic 2026), aplicado en la base y publicado:**
- `supabase/esquema/92_whatsapp_verificacion.sql`: tabla `app.whatsapp_entrantes` (evita procesar dos veces un mensaje y frena más de 5 intentos por hora) y `srv_verificar_celular_wa`. Si no coincide, avisa a las administradoras; la respuesta al remitente es la misma exista o no la cuenta.
- `supabase/functions/whatsapp-webhook`: valida la firma de Meta, solo actúa sobre mensajes que piden verificar y traen un correo, y contesta por WhatsApp. Se publica con `verify_jwt = false`.
- Secretos: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`.
- En Meta: webhook `https://wqxirebttvrodhqddsag.supabase.co/functions/v1/whatsapp-webhook`, suscrito al campo `messages`.
- Cuando funcione: cambiar el texto del Perfil ("Cuando lo confirmemos…") para decir que se verifica al instante.

### Agente de IA para soporte por WhatsApp (11 dic 2026, en prueba)

En `supabase/functions/whatsapp-webhook/agente.ts`: todo mensaje que no sea de verificación lo contesta Claude Haiku (`claude-haiku-5-5`) con las reglas de los Términos y los parámetros vivos de la app (cuota, plazos). Créditos: premio del Claude Builder Day, clave `lilievet-whatsapp` en la Claude Console, secreto `ANTHROPIC_API_KEY` (sin él, el agente no contesta).

- Nunca valora síntomas; ante señales de alarma manda a un hospital veterinario. No ve cuentas ni pagos.
- Quejas, problemas con una consulta, reembolsos raros, alta de médicos o lo que no sepa: herramienta `pasar_a_persona` → aviso "WhatsApp: alguien necesita a una persona" a las administradoras (máx. uno por número cada 6 h) y le pide escribir al 55 4803 1238 o a hola@lilievet.com.
- Conversaciones en `app.whatsapp_mensajes` (contexto de 24 h y registro de preguntas reales); se borran a los 90 días (tarea `lilievet-wa-limpieza`).
- Topes: 30 respuestas al día por número y 400 al día en total.
- Aviso de Privacidad 1.2 publicado (11 dic): Meta y Anthropic como proveedores, asistente automático, 90 días. `version_privacidad` = 2026-12-11 y aviso enviado a los 22 usuarios el 12 dic. Pendiente: revisar las preguntas reales y ajustar las instrucciones; ver que la clave de la Console no caduque.

### Pendiente: activar los avisos por WhatsApp (20 nov 2026)

El código ya está listo en `supabase/functions/enviar-avisos`: cada aviso (por ejemplo "Un médico veterinario aceptó tu solicitud") se manda por correo y, cuando esto esté configurado, también por WhatsApp con el mismo enlace directo (en ese caso, al cobro de la cuota). Falta:

1. Cuenta de WhatsApp Business en Meta con número dedicado (ver los pendientes de verificación por WhatsApp).
2. Una plantilla aprobada, categoría **utilidad**, idioma es_MX, con dos variables: `{{1}}` = título del aviso y `{{2}}` = enlace. Ejemplo: "LilieVET: {{1}}. Entra aquí: {{2}}".
3. En Supabase → Edge Functions → Secrets: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` y `WHATSAPP_TEMPLATE` (el nombre de la plantilla).

### Pendiente: revisar las ganancias con los primeros cobros reales (20 nov 2026)

El bloque Ganancias del Panel (Resumen) usa la comisión, el depósito y las retenciones que reporta Mercado Pago en cada pago. Al conectar Mercado Pago, revisar:

1. **Comisión en reembolsos.** Hoy los pagos reembolsados no cuentan en la ganancia (se asume que Mercado Pago devuelve la comisión). Con el primer reembolso real, revisar en la cuenta de Mercado Pago si la comisión se devolvió; si no, agregar ese costo al cálculo.
2. **IVA e ISR con el contador.** El IVA por pagar es una estimación (16 % de las cuotas menos el IVA de la comisión de Mercado Pago, suponiendo que la comisión que reporta Mercado Pago ya incluye IVA). El ISR no está incluido. Confirmar la fórmula con el contador, sobre todo si Mercado Pago retiene impuestos.

### Hecho: diseño del correo de avisos (3 dic 2026)

Los avisos salen en HTML con el diseño de LilieVET (botón, pie separado con "No es un servicio de urgencias.") y en texto plano. Las respuestas llegan a `hola@lilievet.com` (secreto opcional `MAIL_REPLY_TO`). El remitente es `MAIL_FROM = LilieVET <avisos@lilievet.com>` y los enlaces usan `APP_URL = https://app.lilievet.com/`.

### Pendiente: revisar la cobertura en el Estado de México (20 nov 2026)

Hoy la app acepta domicilios en los 125 municipios del Estado de México (el tutor elige el municipio; la app solo verifica que el C.P. sea 50000–57999). Se deja así por ahora. Revisarlo cuando LilieVET se extienda formalmente al Edomex o cuando el Panel → Demanda muestre solicitudes desde allá:

- Si conviene limitar la lista a los municipios donde sí hay cobertura (`privado.municipios_edomex()` en `supabase/esquema/20_privado_funciones.sql` y `EDOMEX` en `js/demo.js`).
- Si conviene validar el municipio con más precisión que solo el rango de C.P.
- Si hay médicos que marquen esas zonas; sin ellos, las solicitudes de allá quedan sin médico.

### Pendiente: reembolsos por domicilio que no corresponde (20 nov 2026)

En la fase piloto, si el médico cancela porque el domicilio no corresponde a la zona, al tutor se le reembolsa la cuota completa (como en cualquier cancelación del médico). Cuando haya datos, medir qué porcentaje de los reembolsos se debe a esto y decidir si se mantiene el reembolso en ese caso.

Desde el 20 nov 2026 el tutor y el médico eligen el motivo de una lista (`MOTIVOS_TUTOR` y `MOTIVOS_MVZ` en `js/lib.js`) y se guarda siempre el mismo texto en `motivo_cierre`; con "Otro motivo" se guarda lo que escriban. Consulta para el SQL Editor de Supabase (porcentaje de cada motivo, por quién canceló):

```sql
select case when estado = 'cancelada_mvz' then 'médico' else 'tutor' end as quien,
       coalesce(motivo_cierre, '(sin motivo: versión anterior)') as motivo,
       count(*) as veces,
       round(100.0 * count(*) / sum(count(*)) over (partition by case when estado = 'cancelada_mvz' then 'médico' else 'tutor' end), 1) as porcentaje
from app.solicitudes
where estado in ('cancelada_mvz', 'cancelada_tutor', 'cancelada_tarde')
group by 1, 2
order by 1, veces desc;
```

El motivo por domicilio es la fila "El domicilio no corresponde a la zona".

## Regla: advertencias a médicos por cancelar (20 nov 2026)

- Cada cancelación del médico suma una advertencia, salvo los motivos que no son su culpa: "El domicilio no corresponde a la zona", "El tutor me pidió cancelar" y "No pude contactar al tutor" (`privado.motivos_sin_advertencia()` y `SIN_ADVERTENCIA` en `js/lib.js`). También suma cuando el Panel marca que el médico no se presentó.
- Cuentan las de los últimos 90 días. Con 1 y 2 le llega un aviso "Advertencia n de 3"; antes de cancelar, la app le dice cuál sería.
- A la tercera, la cuenta se suspende sola: deja de recibir solicitudes nuevas (las que esperaban su respuesta pasan a la siguiente opción del tutor), sigue viendo y atendiendo sus consultas confirmadas, y al Panel le llega un aviso.
- Al reactivarlo desde el Panel, las advertencias vuelven a cero.

## Regla: código de visita y versión del médico (20 nov 2026)

Para que un tutor no pueda decir que el médico no fue y pedir la cuota de vuelta sin prueba:

- **Código de visita.** Cada consulta tiene un código de 4 números (`app.solicitudes.codigo_visita`). El tutor lo ve en su consulta confirmada y se lo da al médico al llegar. El médico lo escribe en Solicitudes (de 1 hora antes a 6 horas después del horario; máximo 10 intentos por hora) y queda guardada la hora (`llegada_at`). Sirve como prueba en el Panel y ante un contracargo en Mercado Pago.
- **Versión del médico.** Si el tutor reporta "El médico no se presentó" o pide reembolso, al médico le llega un aviso para contar su versión en 48 horas desde la consulta en Solicitudes. En el Panel, cada reporte muestra si hubo registro de llegada con código y la versión del médico antes de decidir.

## Regla: reclamos de tutores y cuota no reembolsable una vez atendido (3 dic 2026)

- **Reclamos.** El Panel cuenta, por tutor, sus reportes de "El médico no se presentó" o de reembolso, y cuántos se reembolsaron. En Tutores aparece la columna "Reclamos" (en rojo con 2 o más) y en cada reporte de un tutor con 2 o más, un aviso para revisarlo con más cuidado.
- **Cuota.** Al pagar, el tutor ve cuándo se reembolsa la cuota (más de 24 h antes: sí; menos: no; si el médico cancela o no se presenta: sí; **una vez que el médico lo atiende: no**). La misma frase aparece en el resumen antes de enviar la solicitud. Coincide con la cláusula 7 de los Términos (versión 1, 29 nov 2026).

## Regla: el médico ya está en el domicilio y no puede atender (5 dic 2026)

Cláusula 7.3 de los Términos. Desde una hora antes del horario y hasta seis horas después, en la consulta confirmada aparece "No fue posible atender" con tres motivos: "La mascota necesita atención en hospital", "La información de la solicitud no es correcta" y "No puedo atender con seguridad" (`MOTIVOS_DOMICILIO` en `js/lib.js` y `public.cerrar_en_domicilio`). La consulta se cierra como `tutor_ausente`: la cuota **no** se reembolsa y no cuenta como inasistencia. El tutor recibe un aviso con el motivo y puede enviar un reporte si no está de acuerdo. No exige el código de visita: el código solo sirve de prueba si el tutor reclama (si el médico lo olvida, la consulta cuenta igual). Para otros motivos el médico usa "Reportar un problema".

**Términos 1.1 (5 dic 2026):** la cláusula 7.2 ya dice que el código de visita registrado es prueba de que la visita ocurrió, y que sin él puede acreditarse por otros medios. `version_terminos` = 2026-12. Cambiar la versión no vuelve a pedir la aceptación a quien ya tiene cuenta.

## Ver el diseño sin conectar nada

`?demo=tutor`, `?demo=mvz`, `?demo=mvz-nuevo` o `?demo=admin` abren la app con datos de ejemplo que viven solo en la memoria del navegador.
