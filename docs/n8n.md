# Conectar n8n al estudio

El estudio elige la etapa, valida permisos y guarda cada resultado. n8n ejecuta los modelos, prepara los archivos y llama a los proveedores de redes. Los flujos y las cuentas de esos proveedores se configuran aparte. En demostración todas las rutas de integración responden con HTTP 409 y ningún dato sale hacia n8n.

## Configuración

1. Despliega el estudio con Supabase configurado y `NEXT_PUBLIC_DEMO_MODE=false`. Prueba primero en un entorno de ensayo que no tenga permisos de publicación. Usa una marca y piezas de prueba propias.
2. Genera el secreto de integración con `openssl rand -hex 32`. Guárdalo en la variable de servidor `N8N_WEBHOOK_SECRET` y como credencial **Header Auth** de n8n, con el nombre `x-webhook-secret`. Se admiten de 32 a 256 caracteres ASCII imprimibles sin espacios. Evita guardar las cabeceras, enlaces firmados o datos sensibles en el historial de ejecuciones.
3. Crea un nodo [Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/) con método POST, esa credencial y respuesta inmediata 202. Activa el flujo y copia su URL de producción en `N8N_DISPATCH_URL`. Debe usar HTTPS sin redirecciones y responder en menos de diez segundos.
4. Guarda la dirección de tu despliegue en la configuración de n8n. En los nodos [HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) de regreso usa el mismo encabezado secreto, método POST y `Content-Type: application/json`. Las dos rutas se pueden copiar en Ajustes. El secreto de Supabase permanece solo en el servidor del estudio.
5. Configura los modelos, las cuentas y los permisos de cada canal en n8n. En el estudio, `PUBLISHER_PROVIDER` acepta `Buffer`, `Metricool` o `Postiz` y `VIDEO_STORAGE_PROVIDER` acepta `Google Drive` o `Cloudflare R2`. Estos nombres son informativos. El estudio muestra la configuración declarada, sin verificar las cuentas de terceros. Reinicia el servidor o crea un despliegue tras editar las variables.

Si faltan las variables de n8n, el estudio conserva las decisiones y las tareas asignadas en Supabase. Una vez conectado, envía desde el tablero las tareas que quedaron pendientes.

## Petición de salida

El estudio llama al webhook de n8n con un objeto que contiene los campos siguientes.

| Campo | Información |
| --- | --- |
| `run_id` | Identificador UUID de la ejecución. Consérvalo hasta reportar el resultado. |
| `agent` | Configuración del agente, incluidos `key`, `model_name` y `system_prompt`. |
| `brand` | Marca con `brand_md`, `palette`, `banned_words` y `approved_ctas`. |
| `piece` | Pieza actual con sus contenidos, canales y `reviewer_notes`. Vale `null` para investigación nueva. |
| `trend` | Tendencia de origen o `null`. |
| `scheduled_for` | Fecha solicitada para programar o `null` si el gestor debe proponerla. |

Usa un nodo **Switch** sobre `{{$json.body.agent.key}}`. Cada rama debe generar únicamente la salida de su agente. Conserva por separado el identificador de la ejecución, el nombre de la marca y el encabezado `Idempotency-Key`. Limita los permisos del publicador a la rama `smm`. Nunca delegues al modelo la decisión de aprobar una pieza.

Al convertir una tendencia se envía al director. Cada respuesta exitosa de producción activa al siguiente agente según el formato. El flujo se detiene al llegar a la bandeja. Pedir cambios lo reanuda desde el agente elegido. Rechazar termina el recorrido. Solamente la supervisora puede aprobar y habilitar el gestor de redes. Un comentario de revisión o una respuesta de IA no sustituyen esa decisión.

## Cómo reportar el resultado

Por cada ejecución envía un solo resultado final a `/api/webhooks/agent-update`. Usa el `run_id` recibido. El límite es de 128 KiB. Estos ejemplos documentan el formato y usan identificadores ilustrativos.

```json
{
  "run_id": "2ab12477-acae-4d98-a028-3eed4e26faf0",
  "status": "succeeded",
  "model_used": "modelo-configurado",
  "tokens_input": 850,
  "tokens_output": 233,
  "cost_usd": 0.0184,
  "duration_ms": 1280,
  "output_preview": "Guion de tres láminas",
  "output": {
    "script": "Lámina 1. ¿Quién llamó al cliente?\nLámina 2. Revisa la última conversación.\nLámina 3. Define el próximo contacto."
  }
}
```

`model_used`, `tokens_input`, `tokens_output`, `cost_usd`, `duration_ms` y `output_preview` son opcionales. Reporta el consumo real de cada ejecución. En caso de falla, omite `output` e indica un motivo que no contenga llaves ni información de clientes.

```json
{
  "run_id": "2ab12477-acae-4d98-a028-3eed4e26faf0",
  "status": "failed",
  "error_message": "No se pudo exportar la portada. Revisa el formato del archivo."
}
```

## Formato de `output` por agente

Se admiten únicamente las claves documentadas. Enumera los canales como `gbp`, `facebook`, `instagram` o `tiktok`. Los formatos son `carousel`, `single_image`, `reel_video`, `text_post` o `gbp_update`. Las horas deben incluir zona u offset. `target_date` es una fecha de calendario en Tijuana.

**Investigación · `researcher`**

```json
{"title":"La segunda llamada","summary":"Investigar qué preguntas facilitan el seguimiento.","source_url":"https://trends.google.com/trends/explore?geo=MX","hook_suggestion":"¿Qué anotas al terminar la llamada?","channel_fit":["instagram"],"impact_score":84}
```

El puntaje es un entero de 1 a 100. Reemplaza el ejemplo por una fuente comprobada. Una investigación nueva se guarda en Tendencias hasta que alguien la convierta en pieza.

**Dirección · `director`**

```json
{"brief":{"audiencia":"Dueños de inmobiliarias","tono":"Directo","cta":"Agenda una demostración"},"pillar":"Ventas","goal":"Conseguir citas","format":"carousel","channels":["instagram"]}
```

**Contenido · `creator`**

```json
{"script":"Lámina 1. Pregunta inicial.\nLámina 2. Muestra el seguimiento.\nLámina 3. Cierre."}
```

**Redacción · `copy`**

```json
{"copy_by_channel":{"instagram":"Anota cuándo volverás a llamar y qué necesita tu cliente."},"hooks_ab":{"a":"¿A quién llamas mañana?","b":"La próxima llamada se prepara hoy."},"cta":"Agenda una demostración","hashtags":["#VentasInmobiliarias"]}
```

Incluye un texto por cada canal asignado. Los ganchos `hooks_ab` son opcionales. El texto y las actualizaciones de Google Business pasan aquí a revisión humana.

**Diseño · `designer`**

```json
{"design_assets":[{"url":"storage://studio-art/bravat/folio1-11.png","ratio":"1:1","label":"Cuadrado"},{"url":"storage://studio-art/bravat/folio1-45.webp","ratio":"4:5","label":"Publicación"},{"url":"storage://studio-art/bravat/folio1-916.jpg","ratio":"9:16","label":"Historia"}]}
```

Sube primero los artes a una ruta nueva y permanente. El bucket privado `studio-art` permite hasta 5 MiB por archivo. Usa nombres con letras ASCII, dígitos, guiones o guiones bajos y extensión `.jpg`, `.jpeg`, `.png`, `.webp` o `.avif`. También se admiten enlaces HTTPS estables. El servidor firma los enlaces privados durante una hora al enviarlos al navegador o al agente. Nunca guardes una firma temporal como referencia permanente. Para imágenes individuales y carruseles esta salida se envía a revisión.

Para subir un archivo privado desde n8n sin compartir credenciales de Supabase, haz lo siguiente.

1. Durante la ejecución de `designer` o `video`, envía un POST a `/api/webhooks/artwork` con el encabezado secreto y el cuerpo `{"run_id":"2ab12477-acae-4d98-a028-3eed4e26faf0","content_type":"image/webp"}`. Usa el UUID de esa ejecución. El tipo puede ser `image/jpeg`, `image/png`, `image/webp` o `image/avif`.
2. El servidor responde con `upload_url` y `reference`. Envía un PUT con los bytes del archivo a `upload_url`, el `Content-Type` elegido y `x-upsert: false`. Haz esta solicitud sin credenciales de n8n. La [URL firmada para subir el archivo](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl) dura dos horas.
3. Tras una carga exitosa, usa el valor de `reference` en `design_assets[].url` o `video_thumbnail_url` del resultado. Repite los pasos con cada archivo.

**Video · `video`**

```json
{"video_url":"https://video.example.com/pieza-1.mp4","video_thumbnail_url":"storage://studio-art/bravat/portada-v1.webp"}
```

Usa Drive o R2 para el video terminado y verifica el acceso de las dos cuentas. La miniatura acepta las mismas referencias que los artes. El video terminado se envía a revisión.

## Programación, publicación y métricas

El gestor `smm` recibe tres ejecuciones separadas, cada una con su propio `run_id`. Conserva el identificador del proveedor por versión y canal. Antes de repetir una operación revisa si el proveedor ya la aceptó. Usa el encabezado `Idempotency-Key` y el canal para evitar duplicados.

1. Si `piece.status` es `approved`, reserva un horario futuro. Respeta el valor superior `scheduled_for` cuando exista. Regresa como `output` un objeto como `{"scheduled_for":"2030-02-12T13:00:00-08:00"}`. Tras la confirmación del estudio, espera hasta esa hora mediante [Wait](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/).
2. A la hora acordada, solicita otra ejecución enviando el siguiente cuerpo a `/api/actions/dispatch-agent` con el secreto. Toma los valores de `brand.id` y `piece.id` de la tarea. La petición solo solicita la ejecución. El estudio enviará al webhook de n8n el nuevo `run_id` y los enlaces vigentes.
3. Si `piece.status` es `scheduled`, publica una sola vez. Si el proveedor ya publicó automáticamente, recupera sus enlaces. Devuelve, por ejemplo, `{"published_urls":{"instagram":"https://www.instagram.com/p/identificador/"}}`. Incluye exactamente los canales aprobados.
4. Para actualizar resultados, repite la solicitud de ejecución después de publicar. Cuando `piece.status` sea `published`, devuelve las métricas diarias por canal. Reporta hasta 200 filas únicas por respuesta. Una corrección sustituye la fila de la misma fecha y canal.

```json
{
  "type": "dispatch",
  "agent_key": "smm",
  "brand_id": "6e662e25-c5a6-42ed-8d21-9b71e98df947",
  "piece_id": "5ea45cc8-f3f8-48fb-93c0-c76355d40231"
}
```

Ejemplo de `output` para métricas diarias.

```json
{"metrics":[{"channel":"instagram","recorded_at":"2030-02-12","impressions":1402,"reach":866,"clicks":42,"likes":138,"comments":12,"shares":14,"leads_generated":5}]}
```

Las peticiones automáticas de esta ruta requieren una programación anterior emitida por el gestor. Para iniciar investigación y reintentar otras tareas usa la interfaz con sesión iniciada.

## Recuperación y comprobaciones

- HTTP 200 con `ok: true` confirma el registro. Si incluye `warning`, revisa la tarea siguiente en el tablero. No vuelvas a mandar el resultado confirmado.
- HTTP 400, 413 o 415 indica un problema de esquema, tamaño o formato. Corrige el cuerpo y reenvíalo con la misma ejecución si sigue en curso. HTTP 401 o 403 indica falta de credencial o permisos.
- HTTP 409 indica una transición inválida, un resultado ya procesado, un intento de publicación anticipada o el modo demo. Consulta el mensaje y el registro de ejecuciones antes de repetir.
- Si n8n confirmó la recepción y el flujo se interrumpió, verifica el estado de la operación externa. Usa la rama de error para reportar `failed` con el `run_id` original si la acción no ocurrió. Si ya ocurrió, recupera el resultado del proveedor y reporta el éxito. El estudio evita dos ejecuciones simultáneas de la misma pieza.
- Si n8n no confirmó la entrega en diez segundos, revisa su historial y el proveedor antes de reintentar desde el estudio. Evita que un reintento publique de nuevo un contenido.
- Ejecuta `node --import tsx scripts/test-api.ts` para comprobar los contratos con respuestas simuladas. Esta prueba no usa tus cuentas ni envía contenido a redes.
