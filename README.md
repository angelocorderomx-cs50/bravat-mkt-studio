# Bravat MKT Studio

Estudio privado de Bravat y Grupo Corca. Next.js sirve la aplicación en Vercel. Supabase guarda los accesos, las marcas y el historial. Gemini redacta propuestas y Resend avisa al Director Creativo. No requiere servidor adicional.

## Activar la versión desplegada

1. En [las variables de Studio en Vercel](https://vercel.com/brava-c92d/bravat-mkt-studio/settings/environment-variables) selecciona **Production**. Agrega **GEMINI_API_KEY** desde [Google AI Studio](https://aistudio.google.com/apikey). Marca la llave como secreta.
2. Crea una llave de envío de [Resend](https://resend.com/api-keys) y agrégala como **RESEND_API_KEY** secreta. Guarda en **EMAIL_FROM** una dirección de un [dominio verificado](https://resend.com/domains). Revisa **REVIEWER_EMAIL**. Este último es el destino de prueba y el predeterminado para las revisiones. Cambiarlo no concede acceso.
3. Vuelve a desplegar en **Deployments → Redeploy**. En [Ajustes](https://bravat-mkt-studio.vercel.app/ajustes) envía un correo de prueba y selecciona **Generar piezas de hoy ahora**. Comprueba la pieza de Bravat en [Aprobaciones](https://bravat-mkt-studio.vercel.app/aprobaciones).

La configuración reconoce llaves presentes. La prueba y el historial de ejecuciones permiten detectar una llave incorrecta, una cuota agotada o un dominio pendiente de verificación. Si Resend no está configurado, se registra el modo de demostración del correo y la producción editorial continúa. Si falta Gemini, la generación se detiene sin crear contenido simulado en producción.

## Accesos

En **Ajustes → Usuarios**, un Admin puede invitar a más personas, revisar el correo antes de enviarlo, reenviar o cancelar una invitación. El enlace permite elegir una contraseña y se usa una sola vez en las siguientes 48 horas. Una nueva invitación invalida el enlace anterior. Resend envía el correo desde el dominio configurado en Studio.

- **Admin** administra usuarios y conexiones. También revisa, aprueba y publica.
- **Director** revisa, aprueba y publica. Ambos perfiles pueden pedir cambios, rechazar y subir referencias visuales.

Cada persona puede actualizar sus datos en **Ajustes → Mi cuenta**. Las notificaciones editoriales se envían por separado. El botón de prueba usa la dirección de Vercel. La base conserva el identificador histórico `supervisor` para Director.

Mantén el registro público desactivado. Para cambios de correo y recuperación de contraseña configura [SMTP en Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp) y autoriza el retorno a `/ajustes`. La invitación de Studio se envía directamente con Resend.

## Revisión y dirección de arte

En **Pipeline**, arrastra la tarjeta a una etapa disponible o usa **Mover**. Para corregir, indica el agente y la nota. Para rechazar, escribe el motivo. La aprobación abre la confirmación de canales y horario. La pieza conserva el historial de decisiones.

En **Aprobaciones** o **Agentes**, pulsa **Agregar referencias**. También está disponible en **Guía de marca** y al pedir cambios. Puedes adjuntar imágenes JPG, PNG o WebP de hasta 4 MB, proyectos de Behance y otras páginas públicas HTTPS. Anota qué te gustó de cada ejemplo. La galería pertenece a la marca activa. Se eliminan los metadatos de las imágenes y se comparte con Gemini una versión reducida de las 12 más recientes. Las referencias sirven como inspiración y se mantienen separadas de los archivos para publicación.

En **Aprobaciones → Revisar → Probar diseños**, compara tres versiones, escribe un titular opcional y explora otras propuestas con **Ver más**. **Usar diseño** guarda la selección y mantiene la pieza pendiente. **Rediseñar con referencias** permite solicitar otra interpretación a Gemini. El sistema consulta los diseños y ganchos recientes de la marca. Hay nueve composiciones, incluida una libre que permite dirigir la posición, escala y tratamiento de la imagen.

## Investigación abierta

- **Agentes → Buscar en línea** consulta la web abierta con Gemini, GDELT y URL Context. Puedes elegir **Google Search con Gemini** si tienes cuota para esa herramienta. Ambos modos permiten elegir cualquiera de las siete especialidades y alternar **Incluir Behance**. La consulta puede tratar de cualquier tema. Solo la persona que busca ve la respuesta, las fuentes y las sugerencias. El registro de la ejecución conserva consumo y estado. El costo estimado por tokens puede excluir cargos adicionales de búsqueda.
- Al generar o corregir una pieza, Gemini propone temas y páginas de distintas disciplinas sin recibir el nombre, sector, público ni contenidos privados de la marca en la fase de descubrimiento. [The GDELT Project](https://www.gdeltproject.org/) aporta resultados de prensa internacional a partir de esos términos públicos. Se combinan con sitios de cualquier sector, Behance y enlaces aportados por el equipo. Gemini intenta abrir hasta 20 páginas en cada consulta con URL Context. La aplicación no descarga directamente las páginas ni reutiliza las consultas privadas de Google.
- La sección **Fuentes en línea** de la pieza distingue lecturas confirmadas de intentos sin evidencia. Si únicamente se recuperaron titulares de prensa, aparecen identificados como tales. Si no se recupera ninguna fuente, se conserva el último registro útil. Una página restringida puede sustituirse con una captura como referencia.
- Los siete perfiles comparten la investigación del encargo y los ejemplos de la marca. Dirección colabora con Diseño, Contenido con Video en guiones y Redacción con Redes. Cada etapa recibe la guía de marca para traducir lo descubierto al mensaje, la voz y la identidad visual propios. Los agentes revisan el borrador antes de entregarlo. Existen controles locales adicionales de composición, video y salida por canal en **Agentes**.
- La exploración automática está activa de forma predeterminada y agrega dos llamadas de Gemini a cada encargo con fuentes. Para desactivarla, configura `STUDIO_ONLINE_RESEARCH=false`. La búsqueda a petición sigue disponible.

## Guías activas y control de marca

La fuente vigente de cada marca es su registro privado en Supabase. La guía completa, los cierres permitidos, los términos restringidos y la paleta se consultan al iniciar cada tarea. La demostración utiliza datos ficticios independientes. Si creas una base nueva, carga los documentos aprobados de cada marca antes de activar la generación.

## Cuota de marketing

En [Google AI Studio](https://aistudio.google.com/apikey), selecciona un **proyecto de Google exclusivo para marketing**. [Las cuotas se calculan por proyecto](https://ai.google.dev/gemini-api/docs/rate-limits). Guarda la llave como `GEMINI_API_KEY` sensible en Production, define `GEMINI_MODEL=gemini-3.5-flash-lite` y opcionalmente `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`. Vuelve a desplegar. **Ajustes → Verificar modelos de Gemini** consulta el catálogo de Google sin generar contenido. Los agentes con un modelo personalizado conservan su selección. El identificador anterior `gemini-2.5-flash` sigue el modelo de Vercel.

La exploración y las cuatro etapas de creación se ejecutan en serie. Entre etapas se esperan 4.5 segundos. Si Google responde con 429 o 503, se hacen hasta tres reintentos con pausas de 8, 16 y 32 segundos, o más si Google lo indica mediante Retry-After. Ante un último 429 se intenta una sola vez el respaldo si está definido y es distinto. Cuando la espera rebasa el tiempo disponible de la función, Studio detiene el intento. No se puede ampliar la cuota diaria con estas pausas. En **Agentes → Registro de ejecuciones → Ver** se muestran duración, modelo y error de cada intento con las credenciales ocultas.

En **Guía de marca** aparece el enfoque de hoy. Los porcentajes de la sección «Mix semanal» orientan la rotación a lo largo de varios días. Sin una ficha verificada, los turnos de propiedades de Grupo Corca proponen orientación para una visita o una consulta local. En Bravat los importes se cotejan con las líneas de los planes en la guía. Mantén los cierres de la sección «CTAs aprobados» sincronizados con los campos de la derecha al editar la guía. Si un texto infringe las reglas, pide al agente que corrija la pieza antes de aprobar. Estas comprobaciones no sustituyen el criterio del Director Creativo.

## Cómo funciona

- Vercel llama a `GET /api/cron/daily-pipeline` a las **15:00 UTC** de cada día. Equivale a las 7 de la mañana de Tijuana en invierno y a las 8 en verano. El horario efectivo depende de la precisión del plan. Se comprueba `Authorization: Bearer <CRON_SECRET>` en el servidor. El botón usa POST en la misma ruta y comprueba la sesión personal.
- Solo Bravat tiene activa la generación diaria y el botón manual. Grupo Corca conserva sus materiales en el estudio. Hay un turno por fecha de Tijuana. Las solicitudes concurrentes no duplican piezas. Si falla la generación, se puede reintentar. Cuando una ejecución se corta, el turno expira tras seis minutos.
- Investigación propone tres ideas editoriales por marca. Son propuestas de IA, sin afirmar que se midió una tendencia en tiempo real. Dirección elige una y prepara el brief. Contenido escribe el guion y Redacción adapta el texto para Google Business Profile, Facebook, Instagram y TikTok. El historial guarda el modelo devuelto por Google, consumo y costo estimado en dólares. La cuota gratuita puede reducir la factura.
- Las dos ideas restantes quedan en Tendencias. El contenido nuevo espera siempre la decisión humana. Cada Admin o Director puede aprobar, pedir una corrección o rechazar con motivo en `POST /api/actions/review-piece`. La misma versión solo se puede revisar una vez. La corrección ejecuta únicamente al agente elegido y regresa a la bandeja. Si el proveedor falla, el encargo queda en el tablero para reintentar.
- Studio compone cada lámina con el logo y una imagen conceptual o una captura temática de la app para Bravat o una fotografía ilustrativa para Grupo Corca. Video entrega un guion y una portada. La publicación de video requiere el archivo final con el logo confirmado.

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

Abre una pieza en **Aprobaciones** y elige el canal. Cada lámina se descarga por separado con **Descargar PNG**. Studio integra el logo de la marca en la imagen que se descarga. Los carruseles de texto usan la estructura «Lámina 1. Texto: … Indicación visual: …». Para videos se genera una portada. El editor de video debe incorporar el logo al archivo original y el Director Creativo debe comprobarlo al aprobar.

## Programación exclusiva de Bravat

1. Aplica `005_buffer.sql` una sola vez. Guarda `BUFFER_API_KEY` como secreto de Production en el proyecto de Studio. El modo demo funciona sin esta llave.
2. En **Bravat → Ajustes → Canales y Conexiones**, prueba la conexión y sincroniza. Vincula las cuentas de Bravat según su nombre y organización. Activa solo las redes que quieras usar. La sincronización conserva las pausas y deshabilita los canales desconectados.
3. En **Aprobaciones**, un Admin o Director selecciona **Aprobar**, confirma las cuentas y elige **Ahora** o **Elegir fecha** con hora de Tijuana. Aprobar sin programar nunca envía publicaciones. Grupo Corca no puede usar esta integración.

`GET /api/channels/buffer/sync` devuelve la última sincronización. POST con `action` igual a `test`, `sync` o `assign` comprueba la llave, actualiza el catálogo de todas las organizaciones o configura un vínculo. Solo administración puede modificar los canales. Todo el tráfico a Buffer utiliza [GraphQL](https://developers.buffer.com/guides/posts-and-scheduling.html) en `https://api.buffer.com`. Al revisar, las láminas se preparan en privado. Solo después de aprobar se copian las destinadas a redes conectadas al espacio público `studio-published` con rutas aleatorias. Google Business Profile recibe la portada. Los videos necesitan una URL HTTPS pública directa. [Buffer retira la recepción de medios por URL el 14 de abril de 2027](https://buffer.com/resources/api-media-uploads/). Antes de esa fecha habrá que migrar a la carga de archivos de Buffer y sus identificadores.

Si faltan canales, la pieza queda aprobada y se conservan los identificadores confirmados por red. Verifica en Buffer cualquier respuesta incierta antes de copiar el texto para publicación manual. No se reenvía automáticamente una mutación de publicación. Cada envío o incidencia aparece en Agentes. Studio confirma el estado con Buffer al consultar el tablero y en el ciclo diario. Solo muestra la pieza como publicada cuando todas las redes elegidas confirman el envío.

## Memoria editorial

Aplica [006_learning_loop.sql](supabase/migrations/006_learning_loop.sql) después de la migración de Buffer y antes de actualizar Studio. Las instalaciones existentes reciben cuatro criterios iniciales de Bravat. En una instalación nueva, la semilla usa la misma función al crear las marcas. La actualización usa las llaves actuales de Supabase y Gemini.

En **Agentes → Aprendizaje** puedes filtrar, pausar, fijar, editar o eliminar criterios por marca. El indicador semanal compara la primera decisión humana de cada pieza de lunes a domingo, hora de Tijuana. Las solicitudes de cambios y los rechazos cuentan en el denominador. El panel omite las muestras y deja el porcentaje vacío mientras no haya decisiones.

- Una aprobación sin correcciones guarda un ejemplo por canal. El historial registra la versión aprobada. La memoria se aplica a nuevas ejecuciones, sin reescribir publicaciones anteriores.
- Gemini resume cada nota en segundo plano. Si se interrumpe, el programador diario recupera tareas pendientes. Se descartan notas sin criterio editorial reutilizable. La segunda coincidencia refuerza la regla y la fija, sin reactivar una pausa manual.
- Cada agente recibe la guía vigente, hasta diez reglas y dos ejemplos breves por canal, o tres si trabaja en un único canal. La guía tiene prioridad. Las reglas de redes se aplican durante la redacción para conservar intacto el texto aprobado cuando se envía a Buffer.
- El panel de revisión muestra las referencias aplicadas. Un uso y un éxito se cuentan una sola vez por pieza y referencia. Eliminar una regla conserva su identificador en el historial. La demostración local usa notas de ejemplo sin llamar a Gemini.
