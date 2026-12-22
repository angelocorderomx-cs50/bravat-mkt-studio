# Bravat MKT Studio

Estudio privado de Bravat y Grupo Corca. Next.js sirve la aplicación en Vercel. Supabase guarda los accesos, las marcas y el historial. Gemini redacta propuestas y Resend avisa a la supervisora. No requiere servidor adicional.

## Activar la versión desplegada

1. En [las variables de Studio en Vercel](https://vercel.com/brava-c92d/bravat-mkt-studio/settings/environment-variables) selecciona **Production**. Agrega **GEMINI_API_KEY** desde [Google AI Studio](https://aistudio.google.com/apikey). Marca la llave como secreta.
2. Crea una llave de envío de [Resend](https://resend.com/api-keys) y agrégala como **RESEND_API_KEY** secreta. Guarda en **EMAIL_FROM** una dirección de un [dominio verificado](https://resend.com/domains). Revisa **REVIEWER_EMAIL**. Este último es el destino de prueba y el predeterminado para las revisiones. Cambiarlo no concede acceso.
3. Vuelve a desplegar en **Deployments → Redeploy**. En [Ajustes](https://bravat-mkt-studio.vercel.app/ajustes) envía un correo de prueba y selecciona **Generar piezas de hoy ahora**. Comprueba ambas marcas en [Aprobaciones](https://bravat-mkt-studio.vercel.app/aprobaciones).

La configuración reconoce llaves presentes. La prueba y el historial de ejecuciones permiten detectar una llave incorrecta, una cuota agotada o un dominio pendiente de verificación. Si Resend no está configurado, se registra el modo de demostración del correo y la producción editorial continúa. Si falta Gemini, la generación se detiene sin crear contenido simulado en producción.

## Accesos

En **Ajustes → Mi cuenta** se puede establecer una contraseña durante los primeros 30 minutos de una sesión iniciada con contraseña. Para cambiar de correo se requiere la contraseña actual y confirmación en ambos buzones. El correo de avisos elegido explícitamente por la supervisora tiene prioridad sobre el predeterminado para los avisos diarios. El botón de prueba usa siempre la dirección de Vercel. El administrador no puede aprobar contenido ni reasignar esa función.

Para dar de alta a la supervisora, en el proyecto exclusivo de Studio abre **Supabase → Authentication → Users**. Crea una cuenta individual con la dirección verificada de la persona que revisará las piezas. Para otorgarle el único rol de aprobación, sustituye el UUID de esa cuenta en el SQL Editor y ejecuta una sola vez.

```sql
insert into public.studio_members (user_id, role)
select id, 'supervisor' from auth.users
where id = 'UUID_DE_LA_SUPERVISORA'::uuid and email_confirmed_at is not null;
```

La cuenta de administración usa el rol `admin`. Solo se admite una cuenta por rol. Mantén el registro público desactivado. En **Authentication → URL Configuration** indica la URL del estudio y permite el retorno a `/ajustes`. Para recibir cambios de correo y enlaces de recuperación fuera del equipo de Supabase, configura [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) en Auth. Puedes utilizar el dominio de Resend para ello. El envío editorial y el correo de Auth son configuraciones distintas.

## Guías activas y control de marca

La fuente vigente de cada marca es su registro privado en Supabase. La guía completa, los cierres permitidos, los términos restringidos y la paleta se consultan al iniciar cada tarea. La demostración utiliza datos ficticios independientes. Si creas una base nueva, carga los documentos aprobados de cada marca antes de activar la generación.

En producción, `GEMINI_MODEL=gemini-4-hydrogen` usa la API Interactions de Google con almacenamiento de la interacción desactivado. Ante HTTP 500, 502, 503 o 504 se utiliza `gemini-3.5-flash-lite` mediante generateContent. Si persiste un error temporal se espacian los intentos con esperas de 1, 2, 4 y 8 segundos más una fracción aleatoria. Se permiten hasta cuatro llamadas de respaldo y 55 segundos en total por etapa. Se conservan la guía, las validaciones y la revisión humana. La bitácora registra el modelo utilizado. No se cambia de modelo por falta de permisos o cuota. El identificador de agente heredado `gemini-2.5-flash` sigue el modelo general de Vercel. Los agentes con un modelo personalizado conservan esa selección. Guarda `GEMINI_API_KEY` como secreto exclusivo de producción y vuelve a desplegar cuando lo cambies.

En **Guía de marca** aparece el enfoque de hoy. Los porcentajes de la sección «Mix semanal» orientan la rotación a lo largo de varios días. Sin una ficha verificada, los turnos de propiedades de Grupo Corca proponen orientación para una visita o una consulta local. En Bravat los importes se cotejan con las líneas de los planes en la guía. Mantén los cierres de la sección «CTAs aprobados» sincronizados con los campos de la derecha al editar la guía. Si un texto infringe las reglas, pide al agente que corrija la pieza antes de aprobar. Estas comprobaciones no sustituyen el criterio de la supervisora.

## Cómo funciona

- Vercel llama a `GET /api/cron/daily-pipeline` a las **15:00 UTC** de cada día. Equivale a las 7 de la mañana de Tijuana en invierno y a las 8 en verano. El horario efectivo depende de la precisión del plan. Se comprueba `Authorization: Bearer <CRON_SECRET>` en el servidor. El botón usa POST en la misma ruta y comprueba la sesión personal.
- Cada marca tiene un turno por fecha de Tijuana. Las solicitudes concurrentes no duplican piezas. Si una marca falla, se puede volver a ejecutar solo lo pendiente. Cuando una ejecución se corta, el turno expira tras seis minutos.
- Investigación propone tres ideas editoriales por marca. Son propuestas de IA, sin afirmar que se midió una tendencia en tiempo real. Dirección elige una y prepara el brief. Contenido escribe el guion y Redacción adapta el texto para Google Business Profile, Facebook, Instagram y TikTok. El historial guarda el modelo devuelto por Google, consumo y costo estimado en dólares. La cuota gratuita puede reducir la factura.
- Las dos ideas restantes quedan en Tendencias. El contenido nuevo espera siempre la decisión humana. La supervisora puede aprobar, pedir una corrección o rechazar con motivo en `POST /api/actions/review-piece`. La misma versión solo se puede revisar una vez. La corrección ejecuta únicamente al agente elegido y regresa a la bandeja. Si el proveedor falla, el encargo queda en el tablero para reintentar.
- Diseño entrega instrucciones visuales y Video crea guiones por escena. No se generan imágenes o videos finales. El gestor de redes no publica ni programa automáticamente. No hay proveedor de publicación configurado. La aprobación queda registrada con su versión.

## Proyecto independiente

Esta instalación ya tiene las tablas y los agentes. Para montar un entorno privado nuevo, usa una base de Supabase exclusiva. Ejecuta en orden los archivos SQL de [migraciones](supabase/migrations). Después, ejecuta [seed.sql](supabase/seed.sql) con `incluir_ejemplos boolean := false`. Las piezas de demostración son opcionales y de solo lectura en una base de ensayo. Las políticas de acceso restringen los datos a miembros y las escrituras al servidor.

Copia [.env.example](.env.example) a `.env.local` para desarrollo. Las credenciales privadas nunca deben iniciar con NEXT_PUBLIC ni llegar a Git. Utiliza `DEMO_MODE=false` en producción. La URL, la clave pública y el secreto de servicio deben pertenecer al mismo proyecto de Supabase. Para un proyecto nuevo crea un secreto aleatorio para el programador. Si cambias de dominio, ajusta la URL pública en Vercel y la configuración de Auth.

```sh
npm install
npm run dev
npm test
npm run build
npm start
```

Usa Node 22.13 o posterior. La demostración local funciona sin llaves. Las pruebas usan PostgreSQL en memoria y proveedores simulados, sin enviar correos ni consumir créditos. Vercel lee [vercel.json](vercel.json) y registra la tarea diaria en producción.

## Integración opcional

[La interfaz para servicios externos](docs/integracion-opcional.md) está desactivada por defecto. El proceso diario y las revisiones funcionan sin configurarla.

## Logo de las publicaciones

En **Guía de marca**, elige Bravat o Grupo Corca y revisa el logo activo. Administración puede seleccionar y guardar un PNG, WebP o JPG de hasta 2 MB que se distinga sobre blanco. Se recomienda PNG transparente. Cada reemplazo se guarda en el espacio privado de la marca. La aprobación conserva el archivo de esa versión. El logo general de la aplicación continúa siendo el de Bravat.

Abre una pieza en **Aprobaciones** y elige el canal. Cada lámina se descarga por separado con **Descargar PNG**. Studio integra el logo de la marca en la imagen que se descarga. Los carruseles de texto usan la estructura «Lámina 1. Texto: … Indicación visual: …». Para videos se genera una portada. El editor de video debe incorporar el logo al archivo original y la supervisora debe comprobarlo al aprobar. No hay publicación automática en redes.
