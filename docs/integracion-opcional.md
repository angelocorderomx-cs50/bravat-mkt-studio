# Resultados de un servicio externo

El proceso diario usa Gemini directamente. No necesita n8n, Buffer, Postiz ni Metricool. Se conserva una interfaz de entrada para integraciones futuras y para ejecuciones externas con identificador de tarea válido.

Deja sin configurar `N8N_WEBHOOK_SECRET` para mantener desactivado `POST /api/webhooks/agent-update`. Si más adelante conectas un servicio, define un secreto aleatorio de entre 32 y 256 caracteres ASCII visibles. Usa HTTPS, el encabezado `x-webhook-secret` y JSON. El secreto debe ser distinto de las llaves de Gemini y del programador.

Ejemplo de comunicación de un fallo para una tarea externa previamente registrada.

```json
{
  "run_id": "00000000-0000-4000-8000-000000000001",
  "status": "failed",
  "error_message": "La tarea no pudo completarse."
}
```

El [contrato de validación](../src/lib/server/contracts.ts) define las salidas aceptadas en cada etapa. Solo se admite un identificador vigente con una salida válida para su agente. El servicio externo no puede aprobar una pieza ni iniciar el proceso diario. Para recibir una imagen desde un proveedor de diseño se conserva `POST /api/webhooks/artwork`, que genera un enlace de carga temporal para una ejecución válida. Los archivos se guardan en el bucket privado studio-art de Supabase.

Una integración futura de publicación necesita un proveedor configurado y una comprobación de la aprobación de la versión exacta antes de enviar a redes. No se incluye ningún conector de publicación activo.
