import type { AgentKey, Channel, Format, Piece, Status, StudioData } from "../lib/types"

// Datos ficticios. Las fuentes sirven como puntos de partida para investigar.
// Este módulo es puro. La demo y el SQL se generan a partir de la misma función.

const perfiles = [
  [
    "researcher", "Investigador de tendencias", "Detecta preguntas de compradores y equipos inmobiliarios en México.",
    "Investiga una duda real de un cliente de la marca. Consulta fuentes públicas actuales y verifica la fecha. Distingue una búsqueda popular de un hecho comprobado. Devuelve título, ángulo, gancho, enlace a la fuente, canales sugeridos y puntaje de impacto del 1 al 100. Si no puedes verificar una referencia, repórtalo y detén la tarea.",
    "gpt-4.1-mini",
  ],
  [
    "director", "Director de marketing", "Elige el ángulo y define el objetivo, el público y los canales.",
    "Contrasta la idea con el objetivo del mes y la guía de marca. Redacta un brief con propósito medible, audiencia, pilar, formato, canales, tono y una sola acción para el lector. Evita promesas de rendimiento y cifras sin fuente.",
    "gpt-4.1",
  ],
  [
    "creator", "Creador de contenido", "Convierte el brief en escenas, láminas o una publicación.",
    "Escribe en español de México. Usa el brief aprobado y una situación concreta. Para un carrusel, entrega texto e indicación visual por lámina. Para video, indica tiempos, diálogo, encuadre y subtítulos por escena. Para un post, entrega encabezado, argumento y cierre.",
    "gpt-4.1",
  ],
  [
    "copy", "Redactor publicitario", "Adapta el mensaje y los llamados a la acción para cada canal.",
    "Respeta el vocabulario, el tono y las restricciones de BRAND.md. Escribe una versión por canal asignado. Para Google Business, prioriza la intención local. En Facebook usa una situación reconocible, en Instagram un inicio breve y en TikTok una frase hablada. Añade dos ganchos A/B, un llamado a la acción autorizado y etiquetas relevantes.",
    "gpt-4.1-mini",
  ],
  [
    "designer", "Diseñador gráfico", "Prepara las variantes visuales para cada publicación.",
    "Usa la paleta de la marca. Entrega tres variantes en 1:1, 4:5 y 9:16. Verifica contraste, ortografía, márgenes de seguridad y legibilidad en celular. Adjunta URL, proporción y descripción de cada arte ligero. Respeta los derechos de uso de las imágenes.",
    "gpt-image-1",
  ],
  [
    "video", "Productor de video", "Monta videos verticales con subtítulos y portada.",
    "Monta un video vertical 9:16 con las escenas y el texto finales. Sincroniza subtítulos en español de México y valida que el cierre respete la guía. Guarda el archivo pesado en Drive o R2. Devuelve el enlace y la URL de la miniatura.",
    "ffmpeg",
  ],
  [
    "smm", "Gestor de redes sociales", "Programa contenido aprobado y registra resultados por canal.",
    "Exige la aprobación humana vigente de la pieza antes de programar. Publica solo la versión aprobada, en la fecha y canales indicados. Ante cambios o falta de aprobación, detén la tarea. Evita duplicados usando el identificador de la pieza y del canal. Registra enlace, fecha y métricas por canal.",
    "n8n",
  ],
] as const

type Tema = readonly [titulo: string, pilar: string, gancho: string, detalle: string, arte: number]

const bravat: Tema[] = [
  ["Cómo dar seguimiento sin perder prospectos", "Ventas", "¿Quién le va a responder al cliente que preguntó ayer?", "Registra qué busca, asigna a una persona y deja la próxima llamada con fecha y hora. Así el siguiente turno sabe por dónde continuar.", 1],
  ["Un recorrido inmobiliario en 30 segundos", "Contenido", "Antes de grabar la sala, piensa en el trayecto de quien vivirá ahí.", "Empieza en la entrada, muestra cómo se conecta la cocina con la sala y cierra con la vista desde la recámara. Cuenta lo que cambia en la rutina.", 2],
  ["¿Qué comisiones te faltan por cobrar?", "Operación", "La firma fue el viernes. ¿Ya sabes cuándo te pagan?", "Separa en tu registro lo pactado, lo facturado y lo cobrado. Antes de cerrar el mes, revisa cada saldo con el responsable de la operación.", 3],
  ["De la primera visita al cierre", "Ventas", "¿Qué sigue después de mostrar el departamento?", "Anota la duda que quedó pendiente, confirma quién puede resolverla y acuerda una fecha para revisar la respuesta con el cliente.", 4],
  ["Tres tareas que puedes delegar a la IA", "Inteligencia artificial", "¿A qué le dedicarías el tiempo que tardas en ordenar tus notas?", "Usa la IA para resumir preguntas, preparar una lista de pendientes y redactar una respuesta. Quita los datos personales y verifica la información antes de enviarla.", 5],
  ["Qué preguntar antes de enviar opciones", "Servicio al cliente", "¿Tu cliente necesita otra ficha o una mejor selección?", "Pregunta por su trayecto diario, su fecha de mudanza y la condición que haría descartar una propiedad.", 6],
  ["Una sola ficha para cada prospecto", "Operación", "¿Tu equipo llamó dos veces a la misma persona?", "Antes de abrir otra ficha, busca coincidencias de correo y teléfono. Confirma la identidad antes de juntar historiales.", 1],
  ["Agenda una demostración de Bravat", "Producto", "¿Cómo se ve una mañana de guardia con Bravat?", "Trae un ejemplo de tu rutina, sin datos de clientes, y revisemos juntos cómo ordenar tus pendientes en un solo lugar.", 4],
  ["Tres datos para retomar una conversación", "Ventas", "Tu cliente volvió a escribir después de un mes.", "Revisa el último inmueble que vio, qué le preocupaba y qué compromiso quedó abierto antes de enviarle más opciones.", 1],
  ["Graba una visita desde la perspectiva del cliente", "Contenido", "¿Dónde guardarías las compras al llegar a casa?", "Recorre el trayecto desde el estacionamiento hasta la cocina. Deja que la cámara muestre las distancias y explica qué hay en el camino.", 2],
  ["Lo que una foto de la sala no cuenta", "Contenido", "¿Cabe una mesa cuando el sofá está en su lugar?", "Muestra el espacio completo en una toma continua. Usa referencias medidas y deja visibles las áreas de paso.", 2],
  ["Reactivar una conversación por WhatsApp", "Ventas", "¿Tienes permiso para retomar el contacto?", "Recuerda la última pregunta del cliente, ofrece un dato útil y dale la opción de elegir si quiere continuar la conversación.", 1],
  ["Revisión semanal de comisiones", "Operación", "¿Qué pagos vencen esta semana?", "Reúne el folio de cada operación, la fecha pactada y el monto pendiente. Confirma los cambios por escrito.", 3],
  ["De un mensaje a una cita confirmada", "Ventas", "Una visita empieza con una buena pregunta.", "Confirma qué quiere conocer la persona, ofrece dos horarios y comparte el punto de encuentro cuando elija uno.", 4],
  ["Conoce Bravat desde tu inmobiliaria", "Producto", "¿Trabajas entre la oficina y las visitas?", "Cuéntanos cómo organizas a tu equipo y revisemos un caso de seguimiento en una sesión guiada.", 6],
  ["Cómo grabar la entrada de un inmueble", "Contenido", "¿Tu video arranca cuando ya estás dentro?", "Desde un acceso autorizado, enseña la puerta, la circulación y el primer espacio. Evita mostrar placas o personas sin permiso.", 2],
  ["Una agenda útil para el cambio de turno", "Operación", "¿Qué necesita saber la persona que sigue?", "Deja una lista breve de llamadas, visitas y compromisos, con una hora y una persona responsable para cada uno.", 1],
  ["Cómo responder a una solicitud de precio", "Ventas", "¿Tu primera respuesta aclara la duda principal?", "Confirma precio, moneda y vigencia antes de responder. Después, pregunta qué le gustaría comparar.", 4],
  ["Un tablero para la reunión de ventas", "Operación", "¿Cuántos clientes siguen esperando respuesta?", "Empieza la reunión por los compromisos vencidos. A cada caso asígnale una acción, una fecha y un responsable.", 1],
  ["Un minuto en el departamento muestra", "Contenido", "¿Qué detalle te gustaría ver antes de venir?", "Recorre la distribución real e identifica qué acabados corresponden al departamento muestra. Confirma los incluidos en cada unidad.", 2],
  ["Atención para equipos inmobiliarios", "Producto", "¿Tu inmobiliaria necesita ordenar el seguimiento?", "Podemos revisar cómo distribuyen las consultas y qué datos necesita cada asesor para continuar el proceso.", 6],
  ["Usa IA para preparar tu siguiente llamada", "Inteligencia artificial", "¿Qué pregunta dejaste sin contestar?", "Dale a la IA notas sin datos sensibles y pídele una lista de dudas pendientes. Verifica cada respuesta antes de llamar.", 5],
  ["Tu corte mensual de comisiones", "Operación", "¿Lo cobrado coincide con tu registro?", "Compara cada comprobante con su folio, revisa los importes parciales y conserva la fecha de conciliación.", 3],
  ["Un pronóstico para tu próximo trimestre", "Ventas", "¿Qué ventas esperas cerrar el próximo trimestre?", "Documenta los supuestos de cada oportunidad y separa los escenarios según el avance de la negociación.", 4],
]

const corca: Tema[] = [
  ["Seguimiento entre varias áreas del grupo", "Procesos", "¿Quién responde cuando una solicitud pasa a otra área?", "Deja en el registro el contexto, la respuesta comprometida y la fecha. Confirma que el nuevo responsable recibió el caso.", 1],
  ["Cómo documentar una visita de campo", "Proyectos", "¿Qué necesita ver la persona que no pudo asistir?", "Registra el acceso, una toma general y el detalle que requiere decisión. Verifica los permisos antes de grabar.", 2],
  ["Un corte de pagos para cada proyecto", "Procesos", "¿Todos trabajan con la misma fecha de corte?", "Acuerda una hora de cierre, identifica qué pagos siguen en revisión y valida el saldo con la persona responsable.", 3],
  ["Una propuesta que sí se puede evaluar", "Estrategia", "¿Puedes explicar qué cambia después de aprobar la propuesta?", "Incluye el objetivo, el responsable y el plazo en la primera página. Cierra con la decisión que necesitas.", 4],
  ["Cómo probar una herramienta de IA en equipo", "Innovación", "¿Qué tarea vale la pena probar primero?", "Elige una actividad repetitiva, mide cuánto tarda hoy y compara un lote de prueba sin información privada. Revisa cada resultado.", 5],
  ["La primera conversación con un aliado", "Alianzas", "¿Qué le gustaría resolver a la otra parte?", "Antes de compartir la presentación, pregunta qué problema busca resolver y qué ha intentado hasta ahora.", 6],
  ["Del acuerdo a la ejecución", "Procesos", "¿Quién puede destrabar el siguiente paso?", "Al terminar una reunión escribe cada decisión junto a su responsable y al plazo acordado.", 1],
  ["Presenta tu proyecto a Grupo Corca", "Alianzas", "¿Tienes una iniciativa para desarrollar en conjunto?", "Cuéntanos qué buscas resolver, en qué etapa estás y qué tipo de colaboración tienes en mente.", 4],
  ["Una minuta de tres renglones", "Procesos", "¿Qué quedó pendiente de la reunión de ayer?", "Resume la decisión, la tarea y la fecha. Guarda los detalles de contexto en el expediente del proyecto.", 1],
  ["Antes de iniciar una visita técnica", "Proyectos", "¿Cómo aprovechar mejor el recorrido?", "Identifica el objetivo, confirma el acceso y acuerda con el equipo qué información puede registrarse.", 2],
  ["Una visita, tres puntos de vista", "Proyectos", "¿Qué observa cada integrante del equipo?", "Enseña el mismo espacio desde operación, diseño y atención al cliente. Cierra con una decisión compartida.", 2],
  ["Cómo retomar un acuerdo con proveedores", "Alianzas", "¿La última versión del acuerdo llegó a todos?", "Ubica la fecha de envío, confirma los cambios pendientes y propón una revisión breve antes de avanzar.", 1],
  ["Gastos compartidos entre proyectos", "Procesos", "¿Qué gastos faltan por conciliar?", "Identifica el proyecto, el comprobante y la persona que valida cada movimiento antes del cierre.", 3],
  ["De la propuesta al arranque", "Estrategia", "¿Qué necesita tu equipo para empezar?", "Deja claros los entregables, el presupuesto autorizado y la primera fecha de revisión.", 4],
  ["Conoce las iniciativas de Grupo Corca", "Alianzas", "¿Quieres explorar un proyecto en conjunto?", "Comparte el alcance de tu iniciativa y el tipo de apoyo que estás buscando para organizar una primera reunión.", 6],
  ["Bitácora visual de una visita", "Proyectos", "¿Cómo saber qué cambió desde la visita anterior?", "Usa el mismo encuadre de referencia, registra la fecha e indica qué parte del proyecto estás mostrando.", 2],
  ["El cierre de semana en cinco minutos", "Procesos", "¿Qué decisión sigue abierta?", "Registra el acuerdo, su responsable y la fecha límite. Compártelo con las personas involucradas.", 1],
  ["Antes de aceptar una propuesta", "Estrategia", "¿Está claro cómo se medirá el resultado?", "Define el punto de partida y acuerda una evidencia verificable para el cierre del proyecto.", 4],
  ["Seguimiento a un proyecto compartido", "Procesos", "¿Qué dependencia puede retrasar la entrega?", "Revisa los compromisos previos y confirma qué información necesita cada equipo esta semana.", 1],
  ["Lo que aprendemos en campo", "Proyectos", "¿Qué pregunta quedó pendiente en el recorrido?", "Documenta la observación, consulta a la persona responsable y comprueba la respuesta en la siguiente visita.", 2],
  ["Cómo contactar a nuestro equipo", "Alianzas", "¿Buscas a la persona que lleva tu tema?", "Incluye el proyecto y una descripción breve de tu solicitud para dirigirla al equipo adecuado.", 6],
  ["Notas de reunión con apoyo de IA", "Innovación", "¿La minuta refleja lo que realmente se acordó?", "Contrasta el resumen con las notas originales. Confirma las fechas y responsables antes de circularlo.", 5],
  ["Cierre administrativo por etapas", "Procesos", "¿Qué documentación falta para cerrar la etapa?", "Verifica entregables, facturas y acuses. Registra cualquier pendiente con una fecha de solución.", 3],
  ["Qué esperar del siguiente periodo", "Estrategia", "¿Ya están definidos los objetivos?", "Valida el alcance del siguiente periodo y presenta los supuestos antes de proponer metas.", 4],
]

type Referencia = readonly [string, string, string, string, Channel[], number]

const fuentes = {
  busquedas: "https://trends.google.com/trends/explore?geo=MX",
  anuncios: "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MX",
  empresas: "https://www.inegi.org.mx/app/mapa/denue/",
  estadistica: "https://www.inegi.org.mx/",
  whatsapp: "https://business.whatsapp.com/",
  videos: "https://ads.tiktok.com/business/creativecenter/",
}

const ideas: Referencia[][] = [
  [
    ["La primera respuesta por WhatsApp", "Revisar las herramientas de WhatsApp Business y mostrar cómo responder una pregunta de disponibilidad sin perder el contexto.", fuentes.whatsapp, "¿Tu prospecto pidió el precio y recibió un catálogo?", ["instagram", "facebook"], 96],
    ["De la visita virtual a la cita presencial", "Explorar formatos de video corto y probar un recorrido que termine con dos opciones de horario.", fuentes.videos, "¿Qué te gustaría revisar en persona antes de decidir?", ["tiktok", "instagram"], 93],
    ["Qué prometen otros CRM inmobiliarios", "Comparar los mensajes de anuncios activos en México y documentar qué dudas quedan sin respuesta.", fuentes.anuncios, "¿Tu sistema te dice a quién llamar hoy?", ["facebook", "instagram"], 90],
    ["Renta o compra en Tijuana", "Comparar el interés de búsqueda por ambas opciones y preparar preguntas de diagnóstico para el primer contacto.", fuentes.busquedas, "¿Qué dato necesitas antes de recomendar una zona?", ["gbp", "facebook"], 88],
    ["Inmobiliarias de barrio en el mapa", "Usar el directorio de negocios para explorar zonas de atención y proponer un ejemplo de contenido local.", fuentes.empresas, "Si tu cliente busca por colonia, ¿cómo encuentra tu oficina?", ["gbp", "instagram"], 84],
    ["Qué busca una familia al cambiar de casa", "Contrastar preguntas sobre movilidad y vivienda con información pública local antes de redactar una guía de visitas.", fuentes.estadistica, "¿La ruta al trabajo cabe en el recorrido de una propiedad?", ["facebook", "tiktok"], 79],
  ],
  [
    ["Cómo mapear posibles aliados locales", "Explorar el directorio de establecimientos para identificar actividades complementarias por zona.", fuentes.empresas, "¿Quién podría resolver esa parte del proyecto a unas calles de tu oficina?", ["facebook", "gbp"], 94],
    ["Una visita de campo en video corto", "Revisar ejemplos de recorridos verticales para documentar un avance sin exponer datos privados.", fuentes.videos, "¿Qué puede mostrar una sola toma del proyecto?", ["instagram", "tiktok"], 91],
    ["Preguntas frecuentes de nuevos proveedores", "Explorar consultas de búsqueda y agrupar las dudas por etapa de colaboración.", fuentes.busquedas, "¿Qué te hubiera gustado saber antes de presentar tu propuesta?", ["facebook", "gbp"], 89],
    ["Mensajes de seguimiento entre equipos", "Identificar herramientas útiles para registrar la respuesta al cierre de una conversación comercial.", fuentes.whatsapp, "¿La última persona en responder se queda con la tarea?", ["instagram", "facebook"], 86],
    ["Ideas para presentar un caso de éxito", "Revisar ejemplos públicos de mensajes corporativos y separar la evidencia de las afirmaciones promocionales.", fuentes.anuncios, "¿Cómo se demuestra un avance sin revelar información de clientes?", ["facebook", "instagram"], 82],
    ["Datos locales para evaluar un proyecto", "Seleccionar fuentes oficiales para preparar un diagnóstico inicial de la zona de interés.", fuentes.estadistica, "¿Qué dato deberías comprobar antes de presentar un proyecto?", ["gbp", "facebook"], 76],
  ],
]

// El índice también identifica el tema correspondiente en cada marca.
const plan: [Status, Format, Channel[], number, number, AgentKey | null, number][] = [
  // Estado, formato, canales, días desde hoy, hora local, responsable, correcciones.
  ["pending_approval", "carousel", ["instagram", "facebook"], 0, 12, null, 0],
  ["pending_approval", "reel_video", ["instagram", "tiktok"], 0, 14, null, 1],
  ["pending_approval", "single_image", ["facebook", "instagram", "gbp"], 0, 16, null, 0],
  ["pending_approval", "carousel", ["facebook", "instagram"], 1, 10, null, 0],
  ["pending_approval", "text_post", ["facebook"], 2, 16, null, 0],
  ["idea", "single_image", ["instagram"], 6, 12, "director", 0],
  ["brief_ready", "carousel", ["facebook", "instagram"], 5, 12, "creator", 0],
  ["script_ready", "gbp_update", ["gbp"], 4, 11, "copy", 0],
  ["copy_ready", "single_image", ["instagram", "facebook"], 4, 9, "designer", 0],
  ["design_ready", "reel_video", ["instagram", "tiktok"], 3, 15, "video", 0],
  ["design_ready", "reel_video", ["tiktok", "instagram"], 3, 17, "video", 0],
  ["changes_requested", "carousel", ["instagram", "facebook"], -1, 18, "copy", 1],
  ["approved", "single_image", ["instagram", "facebook"], 2, 17, "smm", 0],
  ["scheduled", "carousel", ["instagram", "facebook"], 0, 18, "smm", 1],
  ["scheduled", "gbp_update", ["gbp"], 0, 20, "smm", 0],
  ["scheduled", "reel_video", ["instagram", "tiktok"], 1, 13, "smm", 0],
  ["scheduled", "single_image", ["facebook"], 3, 11, "smm", 0],
  ["published", "text_post", ["facebook"], -1, 11, null, 0],
  ["published", "carousel", ["instagram", "facebook"], -4, 13, null, 1],
  ["published", "reel_video", ["tiktok", "instagram", "facebook"], -8, 15, null, 0],
  ["published", "gbp_update", ["gbp"], -11, 10, null, 0],
  ["published", "single_image", ["instagram", "gbp"], -16, 12, null, 0],
  ["published", "carousel", ["facebook", "instagram"], -23, 17, null, 0],
  ["rejected", "single_image", ["facebook"], -5, 10, null, 0],
]

const zone = "America/Tijuana"
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: zone })
const localHour = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" })

// El desplazamiento se obtiene para cada día. Así se conservan las horas locales
// aunque haya un cambio de horario entre la siembra y la fecha objetivo.
function calendar(now: Date) {
  const midnight = Date.parse(localDay.format(now) + "T00:00:00Z")
  const day = (d: number) => new Date(midnight + d * 86400000).toISOString().slice(0, 10)
  const slot = (d: number, h: number) => {
    const reference = midnight + d * 86400000 + 18 * 3600000
    return new Date(reference + (h - Number(localHour.format(reference))) * 3600000).toISOString()
  }
  const ago = (hours: number) => new Date(now.getTime() - hours * 3600000).toISOString()
  return {day, slot, ago}
}

function id(group: number, index: number) {
  return "ffffffff-" + String(group).padStart(4, "0") + "-4000-8000-" + String(index + 1).padStart(12, "0")
}

function scriptFor(format: Format, title: string, hook: string, detail: string, cta: string) {
  if (format === "carousel") {
    return ["Lámina 1 · " + hook, "Lámina 2 · " + detail.split(". ")[0] + ".", "Lámina 3 · " + (detail.split(". ")[1] || title), "Lámina 4 · " + cta].join("\n")
  }
  if (format === "reel_video") {
    return [
      "0–5 s · Abre con la vista general. Voz en off\n" + hook,
      "5–24 s · Alterna una toma en movimiento con dos acercamientos. Voz y subtítulos\n" + detail,
      "24–30 s · Portada de cierre con logotipo\n" + cta,
    ].join("\n\n")
  }
  return [title, hook, detail, cta].join("\n\n")
}

const costos = [0.062, 0.138, 0.094, 0.076, 0.28, 0.74, 0.022]
const acciones = ["Tema detectado", "Brief elaborado", "Guion redactado", "Textos por canal", "Artes listos", "Montaje vertical", "Programación registrada"]
const salidas = ["idea", "brief_ready", "script_ready", "copy_ready", "design_ready", "video_ready", "scheduled"]

export function makeSeed(now: Date = new Date()): StudioData {
  const {day, slot, ago} = calendar(now)
  const brands: StudioData["brands"] = [
    {
      id: id(1, 0), slug: "bravat", name: "Bravat", active: true, created_at: ago(65 * 24),
      brand_md: [
        "# Bravat", "Ayudamos a las inmobiliarias de México a organizar prospectos, propiedades, tareas y comisiones en un solo lugar.",
        "## A quién hablamos", "Dueños de inmobiliarias, responsables de ventas y asesores independientes.",
        "## Voz y tono", "Habla de tú. Abre con una situación de trabajo real y propón una acción que se pueda tomar hoy. Explica la IA con un ejemplo sencillo.",
        "## Reglas", "Usa «inmobiliaria» para referirte al negocio. Verifica precios, promociones y vigencias antes de publicar. Evita prometer cierres o ahorros sin evidencia.",
      ].join("\n\n"),
      palette: ["#3089ba", "#2474a1", "#17324b", "#e6f3fa", "#f6fafe", "#ffffff"],
      banned_words: ["agencia", "agencias", "ventas garantizadas"],
      approved_ctas: ["Prueba 14 días gratis · $0 hoy", "Agenda una demostración", "Guarda esta guía para tu próxima visita", "Conoce Bravat"],
    },
    {
      id: id(1, 1), slug: "grupo-corca", name: "Grupo Corca", active: true, created_at: ago(61 * 24),
      brand_md: [
        "# Grupo Corca", "Compartimos cómo colaboran nuestros equipos para llevar proyectos de la propuesta a la ejecución.",
        "## A quién hablamos", "Empresas, proveedores y aliados interesados en desarrollar proyectos en México.",
        "## Voz y tono", "Cercano, profesional y claro. Narra en primera persona del plural. Usa ejemplos de colaboración y señala el siguiente paso.",
        "## Reglas", "Solicita autorización antes de nombrar a un cliente o mostrar instalaciones. Documenta la fuente de cada cifra.",
      ].join("\n\n"),
      palette: ["#1a7a67", "#155e52", "#17324b", "#e6f6f2", "#f8fbfd", "#ffffff"],
      banned_words: ["agencia", "agencias", "rendimiento garantizado"],
      approved_ctas: ["Conoce nuestros proyectos", "Agenda una reunión", "Comparte esta guía con tu equipo", "Cuéntanos tu propuesta"],
    },
  ]
  const agents: StudioData["agents"] = perfiles.map(([key, name, role_description, system_prompt, model_name], i) => ({
    id: id(2, i), key, name, role_description, system_prompt, model_name, is_active: true, sort_order: i + 1,
  }))
  const data: StudioData = { brands, agents, trends: [], pieces: [], metrics: [], runs: [], events: [] }
  brands.forEach((brand, b) => {
    const brand_id = brand.id
    ideas[b].forEach(([title, summary, source_url, hook_suggestion, channel_fit, impact_score], i) => {
      data.trends.push({
        id: id(3, b * 100 + i), brand_id, title, summary, source_url, hook_suggestion, channel_fit, impact_score,
        status: "new", created_at: ago(3 + 5 * i + b),
      })
    })
    const temas = b ? corca : bravat
    temas.forEach(([title, pillar, hook, detail, art], i) => {
      const [stage, format, channels, target, hour, assigned, revision_count] = plan[i]
      const status = b && i === 4 ? "published" : b && i === 16 ? "approved" : stage
      const delta = b && i === 4 ? -19 : target
      const piece_id = id(4, b * 100 + i)
      const published = status === "published"
      const scheduled = status === "scheduled" || published
      const approved = status === "approved" || scheduled
      const age = delta < 0 ? Math.abs(delta) * 24 + 12 : i + 2
      const created_at = ago(age + 36)
      const video = format === "reel_video"
      const cta = brand.approved_ctas[art === 2 ? 2 : [3, 4].includes(art) ? 1 : art === 6 ? 3 : 0]
      const goal = art === 2 ? "Aumentar las veces que se guarda el contenido" : b ? "Recibir solicitudes de colaboración" : "Conseguir solicitudes de demostración"
      const asset = (suffix: string) => "/arte/" + brand.slug + "/" + art + "-" + suffix + ".svg"
      const hasBrief = status !== "idea"
      const hasScript = hasBrief && status !== "brief_ready"
      const hasCopy = hasScript && status !== "script_ready"
      const hasArt = hasCopy && status !== "copy_ready" && format !== "text_post" && format !== "gbp_update"
      const revision = video ? "Aumentar el tamaño de los subtítulos y mantener la portada dos segundos." : "Abrir con una pregunta concreta y dejar un solo llamado a la acción."
      const rejection = "Faltan datos validados para respaldar la proyección. Archivar hasta tener el corte del trimestre."
      const notes = status === "rejected" ? rejection : revision_count ? revision : ""
      const byChannel: Record<Channel, string> = {
        gbp: title + "\n\n" + detail + " Escríbenos para conocer los siguientes pasos.",
        facebook: hook + "\n\n" + detail,
        instagram: hook + "\n\n" + detail + "\n\n" + (video ? "¿Qué detalle mostrarías primero?" : "¿Cómo lo haces en tu equipo?"),
        tiktok: "Mira esto antes de tu próxima visita. " + hook + "\n" + detail,
      }
      const piece: Piece = {
        id: piece_id, brand_id, trend_id: null, title, pillar, goal, format, channels: [...channels], status,
        assigned_agent_key: assigned,
        brief: hasBrief ? {
          audiencia: b ? "Responsables de proyectos y aliados" : "Asesores y dueños de inmobiliarias en México",
          objetivo: goal, pilar: pillar, tono: b ? "Profesional y cercano" : "Directo, práctico y cercano",
          enfoque: hook, cta,
        } : {},
        script: hasScript ? scriptFor(format, title, hook, detail, cta) : "",
        ...(hasCopy ? {hooks_ab: {a: hook, b: title}} : {}),
        copy_by_channel: hasCopy ? Object.fromEntries(channels.map(ch => [ch, byChannel[ch]])) : {},
        cta: hasBrief ? cta : "",
        hashtags: hasCopy && format !== "gbp_update" ? [
          b ? "#GrupoCorca" : "#Bravat", b ? "#Proyectos" : "#Inmobiliarias", "#" + pillar.replaceAll(" ", ""),
        ] : [],
        design_assets: hasArt ? [["11", "1:1", "Cuadrado"], ["45", "4:5", "Vertical"], ["916", "9:16", "Pantalla completa"]].map(
          ([code, ratio, label]) => ({url: asset(code), ratio, label}),
        ) : [],
        // La muestra no simula enlaces a publicaciones ni archivos privados de terceros.
        video_url: null, video_thumbnail_url: video && hasArt ? asset("916") : null,
        target_date: day(delta), scheduled_for: scheduled ? slot(delta, hour) : null,
        published_at: published ? slot(delta, hour) : null, published_urls: {},
        reviewer_notes: notes, revision_count, created_at, updated_at: published ? slot(delta, hour) : ago(age),
      }
      data.pieces.push(piece)
      function event(action: "approved" | "scheduled" | "changes_requested" | "rejected", comment: string, when: number, agent: AgentKey | null = null) {
        data.events.push({
          id: id(5, data.events.length), piece_id, reviewer_id: null, action, target_agent_key: agent, comment, created_at: ago(age + when),
        })
      }
      if (revision_count) event("changes_requested", revision, status === "changes_requested" ? 0 : 14, video ? "video" : "copy")
      if (status === "rejected") event("rejected", rejection, 0)
      if (approved) event("approved", revision_count ? "Ajustes revisados. Se aprueba la nueva versión." : "Texto y formato aprobados.", scheduled ? 2 : 0)
      if (scheduled) event("scheduled", "Programación de ejemplo registrada.", 0, "smm")

      // Cada registro final se acompaña de la secuencia que lo produjo.
      const runs = (step: number, when: string, failed = false, post = false) => {
        const agent = agents[step]
        const unit = 1 + ((i * 17 + step * 3 + b * 5) % 19) / 20
        const cost = failed ? 0 : Math.round(costos[step] * unit * 10000) / 10000
        const error = "El servicio de video no respondió a tiempo. Vuelve a intentar el montaje."
        const output_preview = (post ? "Publicación de ejemplo" : acciones[step]) + " · " + title
        data.runs.push({
          id: id(6, data.runs.length), piece_id, brand_id, agent_key: agent.key,
          status: failed ? "failed" : "succeeded", model_used: agent.model_name,
          tokens_input: step < 4 ? Math.round(1400 * unit) : 0,
          tokens_output: step < 4 ? Math.round(510 * unit) : 0,
          cost_usd: cost, duration_ms: Math.round(unit * [5300, 8900, 13000, 6500, 38000, 71000, 1620][step]),
          error_message: failed ? error : null, output_preview: failed ? "" : output_preview,
          output: failed ? {} : { ejemplo: true, titulo: title },
          output_stage: failed ? null : post ? "published" : salidas[step], created_at: when,
        })
      }
      runs(0, created_at)
      if (hasBrief) runs(1, ago(age + 32))
      if (hasScript) runs(2, ago(age + 28))
      if (hasCopy) runs(3, ago(age + 24))
      if (hasArt) runs(4, ago(age + 20))
      if (video && status !== "design_ready") runs(5, ago(age + 16))
      if (revision_count && status !== "changes_requested") {
        if (!video) runs(3, ago(age + 10))
        runs(video ? 5 : 4, ago(age + 6))
      }
      if (i === 9) runs(5, ago(age), true)
      if (scheduled) runs(6, ago(age))
      if (published) {
        runs(6, slot(delta, hour), false, true)
        channels.forEach((channel, j) => {
          const impressions = 1200 + ((i * 1601 + j * 971 + b * 733) % 8100)
          const clicks = Math.round(impressions * (0.018 + (i % 4) / 120))
          data.metrics.push({
            id: id(7, data.metrics.length), piece_id, channel, recorded_at: day(delta),
            impressions, reach: Math.round(impressions * 0.79), clicks,
            likes: Math.round(impressions * 0.036), comments: 3 + (i + j * 9) % 20,
            shares: 7 + (2 * i + j * 5) % 37, leads_generated: Math.round(clicks * (0.035 + j * 0.009)),
          })
        })
      }
    })
  })
  return data
}
