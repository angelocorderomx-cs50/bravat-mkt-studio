# Bravat MKT Studio

Estudio privado para supervisar la producción de contenido de Bravat y Grupo Corca. Usa Next.js con App Router, TypeScript, Tailwind CSS, Lucide, Recharts y Supabase. Las integraciones de IA y de publicación se ejecutan en n8n. No se necesita conectar ningún servicio para ensayar el proceso.

## Probar en 2 minutos

Usa Node.js 22.13 o posterior y npm. Desde la carpeta del proyecto ejecuta

```sh
npm install
npm run dev
```

Abre [localhost:3000](http://localhost:3000). Sin variables de Supabase y fuera de Vercel el estudio se abre en modo demo. Para forzar este modo copia `.env.example` como `.env.local` y deja `NEXT_PUBLIC_DEMO_MODE=true`. El archivo HTML de demostración entregado por separado también funciona sin servidor. Si no hay conexión a las fuentes de Google se usan las tipografías del sistema.

1. En **Resumen** observa los pendientes. El selector superior cambia de marca. El periodo modifica los indicadores históricos. Las fechas de hoy y de esta semana siempre corresponden a Tijuana.
2. En **Aprobaciones** abre una pieza y compara los canales. Pide cambios a un agente y deja una indicación concreta. Para aprobar o rechazar se requiere una segunda confirmación.
3. En **Pipeline** abre la pieza en corrección. Simula las etapas necesarias hasta que vuelva a revisión. La demo avanza una etapa por clic. Al aprobar puedes abrir la pieza aprobada y simular una programación futura.
4. En **Tendencias** convierte una idea en pieza. Define el formato, los canales, el objetivo y la fecha. El director toma el primer turno.
5. Consulta el **Calendario** mensual o semanal. Los registros de **Agentes y costos** se filtran por marca. Los ajustes de los siete agentes se comparten entre ambas marcas. La guía, la paleta y las restricciones de cada marca son independientes.
6. En **Ajustes** restaura los datos de ejemplo cuando acabes. La demo usa el almacenamiento local del navegador y datos ficticios. Si el navegador impide guardarlos, los cambios duran solo durante la sesión. No ingreses información privada en la demo.

Los 36 artes de ejemplo son SVG locales. Los videos de muestra tienen una portada, sin archivo audiovisual. Los textos, las fuentes sugeridas, los costos y las métricas del ejemplo sirven para practicar. El tipo de cambio es una referencia editable en `NEXT_PUBLIC_USD_MXN` y no se cotiza en tiempo real.

## Repositorio Git independiente

Mantén este código en una carpeta exclusiva para el estudio. Si partiste del ZIP, descomprímelo y abre una terminal en `bravat-mkt-studio/`. Si ya tienes un repositorio con origen configurado, revisa `git remote -v` y omite los pasos que ya se hicieron.

1. En [GitHub](https://github.com/new) crea **bravat-mkt-studio**, privado y vacío. Omite la inicialización de README, licencia y .gitignore. Si el repositorio independiente ya existe y está vacío, úsalo.
2. Confirma que el único archivo de entorno a versionar es `.env.example`. Sustituye TU_USUARIO por el propietario correcto.
3. Ejecuta los siguientes comandos desde la carpeta del estudio. Si el repositorio remoto ya tiene contenido, revisa el historial antes de continuar. Evita sobrescribirlo.

```sh
git init -b main
git add .
git status --short
git commit -m "Crear Bravat MKT Studio"
git remote add origin https://github.com/TU_USUARIO/bravat-mkt-studio.git
git push -u origin main
```

## Instalar Supabase

Ejecuta cada migración una sola vez y en orden. Si las ocho tablas ya existen, omite la primera migración y revisa si falta la segunda antes de usar n8n.

1. En [Supabase](https://supabase.com/dashboard) elige **New project**. Selecciona la organización, escribe **bravat-mkt-studio**, guarda la contraseña de la base en un gestor de contraseñas y elige la región. Verifica el identificador del proyecto antes de usar el editor.
2. En **SQL Editor → New query** pega el contenido completo de [001_init.sql](supabase/migrations/001_init.sql) y ejecuta **Run**. La transacción crea las tablas, índices, disparadores, funciones, políticas RLS y el bucket privado `studio-art`.
3. Ejecuta [002_proteger_pruebas.sql](supabase/migrations/002_proteger_pruebas.sql) para que ninguna pieza de ensayo pueda aprobarse, programarse o publicarse.
4. Abre una consulta nueva con [seed.sql](supabase/seed.sql). Para producción cambia `incluir_ejemplos boolean := true` por `incluir_ejemplos boolean := false` antes de ejecutar. Así se crean únicamente las dos marcas y los siete agentes. Para una base de ensayo puedes incluir ejemplos. Se marcan como solo lectura y no se envían a los canales reales. Cambiar la opción después de cargar ejemplos no los borra.
5. Ejecuta esta verificación. Debes obtener dos marcas, siete agentes y ocho tablas protegidas en un proyecto nuevo.

```sql
select (select count(*) from public.brands) as marcas,
       (select count(*) from public.agents) as agentes,
       (select count(*) from pg_class
        where relnamespace='public'::regnamespace
        and relkind='r' and relrowsecurity) as tablas_con_rls;
```

### Accesos para dos personas

En **Authentication → Sign In / Providers** deshabilita el registro público y mantén activo el ingreso con correo y contraseña. En **Authentication → Users → Add user** crea las dos cuentas con direcciones verificadas y contraseñas individuales. Para dar acceso a usuarios ya registrados, verifica sus direcciones y copia sus UUID. No guardes las contraseñas en el repositorio ni en las variables de entorno.

En el SQL Editor sustituye ambos marcadores por los UUID reales. El rol de supervisora es el único con facultad para aprobar, pedir cambios o rechazar contenido. El administrador gestiona producción y configuración. El esquema solo admite una cuenta por rol.

```sql
insert into public.studio_members (user_id, role) values
  ('UUID_DE_LA_SUPERVISORA'::uuid, 'supervisor'),
  ('UUID_DEL_ADMINISTRADOR'::uuid, 'admin');
```

Una sesión de Auth sin membresía no tiene acceso. El navegador recibe cookies de sesión HttpOnly. La lectura requiere RLS y las escrituras pasan por rutas del servidor y funciones de PostgreSQL. El cliente no puede concederse un rol, crear una aprobación directa ni avanzar el estado por su cuenta.

### Administrar la cuenta

En **Ajustes → Mi cuenta** cada integrante administra sus propios datos. Para establecer una contraseña hay que haber iniciado sesión con contraseña en los últimos 30 minutos. Usa al menos 12 caracteres. Para cambiar el correo de acceso, ingresa la contraseña vigente y confirma el cambio en los dos buzones. La membresía se asocia al identificador de Auth y se conserva al cambiar de dirección.

En **Authentication → URL Configuration** usa la dirección de producción como Site URL y agrega `https://bravat-mkt-studio.vercel.app/ajustes` a las direcciones de retorno. Si cambias el dominio, actualiza también `emailRedirectTo` en [session.ts](lib/server/session.ts). Configura [SMTP propio](https://supabase.com/docs/guides/auth/auth-smtp) para que Auth pueda entregar confirmaciones a direcciones ajenas al equipo de Supabase.

**Correo para avisos** usa inicialmente el correo de acceso. Editarlo solo cambia el destino de las notificaciones futuras. No concede acceso a la aplicación ni habilita envíos automáticos.

## Variables e instalación privada

Usa las claves del proyecto exclusivo del estudio en **Project Settings → API Keys**. Consulta la [guía de claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys). Evita enviar claves por correo o chat. Para probar el servidor local guarda los valores en `.env.local`. Al cambiar cualquier variable pública vuelve a compilar.

| Variable | Valor para el entorno privado |
| --- | --- |
| `NEXT_PUBLIC_DEMO_MODE` | `false` |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto nuevo, con HTTPS |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave publicable del mismo proyecto o clave anon compatible |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta de servidor del proyecto o service_role compatible. Nunca se expone al navegador |
| `NEXT_PUBLIC_USD_MXN` | Pesos por dólar para el cálculo de referencia. El valor inicial es 18 |
| `N8N_DISPATCH_URL` | URL HTTPS de producción del flujo, opcional hasta conectar n8n |
| `N8N_WEBHOOK_SECRET` | Secreto compartido de 32 a 256 caracteres. Se crea con `openssl rand -hex 32` |
| `PUBLISHER_PROVIDER` | Buffer, Metricool o Postiz, según el flujo |
| `VIDEO_STORAGE_PROVIDER` | Google Drive o Cloudflare R2 |

### Proyecto independiente en Vercel

1. En [Vercel](https://vercel.com/new) selecciona el equipo habilitado para el uso previsto. Importa solo el repositorio privado del estudio y asigna **bravat-mkt-studio** como nombre de proyecto nuevo. No reutilices un proyecto ni una vinculación local previa.
2. Selecciona **Next.js** y la raíz que contiene `package.json`. Elige Node 22 o 24. [vercel.json](vercel.json) define la compilación y la instalación para el entorno de Linux. Las dependencias directas tienen versiones fijas. La instalación de Vercel resuelve los paquetes binarios para su propia plataforma.
3. Configura las variables en **Environment Variables** antes de desplegar. Marca las claves privadas como sensibles y mantenlas solo en el entorno correspondiente. Para vistas previas usa un proyecto de ensayo separado o datos ficticios. No compartas las credenciales de producción con vistas previas.
4. Haz clic en **Deploy**. En el primer acceso debe aparecer el formulario de ingreso. En Vercel, sin configuración válida y sin activar explícitamente la demo, el sistema falla de forma cerrada.
5. En **Settings → Domains** puedes agregar un subdominio disponible como `studio.bravat.app`. Sigue los registros que indique Vercel únicamente para el subdominio nuevo. Ajusta **Authentication → URL Configuration** en Supabase con la URL definitiva.
6. Verifica en una ventana privada que no se vean datos antes de iniciar sesión. Comprueba que el administrador no pueda decidir una aprobación. Entra con la supervisora para revisar una pieza de ensayo.

## Automatización posterior con n8n

La [guía de integración](docs/n8n.md) incluye las entradas y salidas JSON, la carga privada y los reintentos. Para probar la conexión, importa [Bravat_n8n_prueba.json](docs/Bravat_n8n_prueba.json) y sigue la [guía de prueba](docs/Prueba_n8n.md). Este flujo no necesita créditos de IA ni credenciales de publicación. Configura el disparador con Header Auth y conecta una rama por agente. Después agrega los modelos, el almacenamiento externo y las cuentas de redes únicamente en las ramas correspondientes.

- `POST /api/actions/dispatch-agent` inicia una tarea autorizada. n8n puede continuar una programación ya autorizada.
- `POST /api/webhooks/agent-update` recibe el resultado estructurado de una ejecución con `x-webhook-secret`.
- `POST /api/webhooks/artwork` entrega una URL temporal de carga para la ejecución de diseño o video. El bucket acepta imágenes JPEG, PNG, WebP y AVIF hasta 5 MiB. Los videos se referencian por URL HTTPS de Drive o R2.
- Sin n8n se guardan las decisiones y tareas. Con n8n el servidor encadena las etapas hasta la revisión humana. La aprobación permite que el gestor de redes programe y publique la versión revisada. La integración externa debe comprobar la idempotencia de cada canal.
- Los formatos de texto y las novedades de Google pasan de redacción a revisión. Imagen y carrusel pasan por diseño. Solo el reel necesita video. Una devolución vuelve al agente elegido y exige una nueva aprobación.
- Una marca adicional se agrega en `public.brands` con un slug único, nombre, guía, paleta, palabras restringidas y llamadas a la acción. Al activarla aparecerá en el selector superior.

## Verificación y mantenimiento

```sh
npm test
npm run build
npm start
```

`npm test` usa PostgreSQL en memoria con sustitutos de Auth y Storage, solicitudes HTTP simuladas y el motor local de demostración. No usa las credenciales de producción. `npm run build` ejecuta ESLint sin advertencias permitidas y Next.js con validación estricta de TypeScript. Para regenerar las muestras a partir de [data/seed.ts](data/seed.ts) ejecuta `npm run seed:sql`. Para regenerar los SVG usa `npm run seed:art`.

Antes de operar con cuentas de redes reales prueba el recorrido completo en ensayo, incluido el rechazo, la corrección, la pausa de un agente y la entrega duplicada de un webhook. Valida los enlaces y permisos de los videos desde las cuentas que los utilizarán.
