# Probar Studio con n8n sin publicar en redes

[Bravat_n8n_prueba.json](Bravat_n8n_prueba.json) valida el viaje de ida y vuelta entre Studio y n8n. Usa contenido ficticio y artes de muestra. No llama a modelos de IA, proveedores de video ni redes. Rechaza las solicitudes de programación, publicación y métricas.

**Antes de conectar**, verifica que controlas [este despliegue de Studio](https://bravat-mkt-studio.vercel.app) y que tiene Supabase configurado, `NEXT_PUBLIC_DEMO_MODE=false` y una cuenta de supervisión para el rechazo final. Verifica que esté aplicada la [segunda migración](../supabase/migrations/002_proteger_pruebas.sql). La prueba escribe datos de ensayo en la base y envía la configuración de marca a n8n. Úsala solo mientras no haya trabajo real ni tareas pendientes. Para probar en otro entorno, cambia primero el dominio fijo en los nodos de código y HTTP y usa un secreto exclusivo de ese entorno.

## Conectar

1. En n8n Cloud o en tu propia instalación HTTPS, abre un flujo vacío y elige [Import from File](https://docs.n8n.io/workflows/export-import/). Selecciona el JSON. Se importa desactivado y sin credenciales.
2. Genera un valor privado con `openssl rand -hex 32`. Crea una credencial **Header Auth** con `x-webhook-secret` en **Name** y ese valor en **Value**. Selecciona la misma credencial en **Recibir tarea de Studio** y **Devolver resultado a Studio**. Mantén las redirecciones desactivadas y evita guardar el historial de datos de ejecución.
3. Publica el flujo en n8n para activar el [Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/). Copia su **Production URL** terminada en `/webhook/bravat-studio-prueba`. El nodo [HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) devuelve el resultado a `https://bravat-mkt-studio.vercel.app/api/webhooks/agent-update`.
4. En Vercel, abre **Settings → Environment Variables** del proyecto. Para el entorno de Studio guarda la URL en `N8N_DISPATCH_URL` y el valor privado en `N8N_WEBHOOK_SECRET`. Vuelve a desplegar. Mantén el secreto fuera del JSON, del repositorio y del chat.

## Comprobar

1. En Studio, selecciona Bravat o Grupo Corca. En **Tendencias e ideas** pulsa **Solicitar investigación** una vez. Bajo **Nuevas → Más recientes** debe aparecer `[PRUEBA N8N] Verificación` con un identificador y puntaje 1. Esta idea confirma la conexión en ambos sentidos.
2. Para ensayar el recorrido completo, pulsa **Convertir en pieza**, escribe «Ensayo interno», elige carrusel para Instagram y Facebook y pulsa **Crear pieza**. Con los agentes activos, dirección, contenido, redacción y diseño deben avanzar hasta la bandeja. Son cinco ejecuciones de n8n en total, incluida la investigación.
3. En la bandeja pulsa **Rechazar**, escribe «Fin de prueba» y selecciona **Rechazar y archivar**. La bandeja y la base de datos impiden aprobar o publicar estas muestras. Al terminar, retira las dos variables de ensayo de Vercel, vuelve a desplegar y desactiva el flujo en n8n. Los registros del ensayo quedan en Studio.

Si falla, revisa las ejecuciones en Studio. HTTP 202 solo indica recepción. Un 401 sugiere revisar ambas credenciales y un 409 puede indicar el modo demo o una tarea ya cerrada. Consulta el [contrato completo y la recuperación de errores](n8n.md).
