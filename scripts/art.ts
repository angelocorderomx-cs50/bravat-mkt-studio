/**
 * Láminas de muestra. Todas las ilustraciones son formas vectoriales locales.
 * Cada proporción tiene su propia composición y margen de seguridad.
 */
import { mkdirSync, writeFileSync } from "node:fs"

const themes = [
  {
    titles: [["¿Quién retoma", "la conversación?"], ["¿Quién dará", "el siguiente paso?"]],
    categories: ["Seguimiento", "Procesos"],
    bg: ["#f5fbff", "#daeffd", "#88cbf6"], ink: "#123756", accent: "#126ca9",
  },
  {
    titles: [["Una visita", "en 30 segundos."], ["Desde el sitio", "del proyecto."]],
    categories: ["Recorridos", "Trabajo de campo"],
    bg: ["#11294a", "#624563", "#ffa073", "#ffd791", "#555273"], ink: "#fff9ef", accent: "#ffe5bd",
  },
  {
    titles: [["Cerraste la venta.", "¿Ya te pagaron?"], ["Cada pago", "en su lugar."]],
    categories: ["Comisiones", "Administración"],
    bg: ["#06393e", "#07605f", "#0e897b"], ink: "#f2fffa", accent: "#ffd989",
  },
  {
    titles: [["De la visita", "a la firma."], ["Ideas que", "se concretan."]],
    categories: ["Ventas", "Estrategia"],
    bg: ["#eaeefe", "#c4d9ff", "#7ca8fa"], ink: "#122e64", accent: "#2756b9",
  },
  {
    titles: [["Más tiempo", "con ayuda de IA."], ["Tu equipo", "y la IA."]],
    categories: ["Productividad", "Innovación"],
    bg: ["#231849", "#392373", "#6552b1"], ink: "#fcf8ff", accent: "#dcc5ff",
  },
  {
    titles: [["¿Qué busca", "tu cliente?"], ["Hablemos de", "tu proyecto."]],
    categories: ["Clientes", "Alianzas"],
    bg: ["#fff5de", "#ffdec1", "#f6aa82"], ink: "#472e36", accent: "#a33828",
  },
]

const each = (n: number, draw: (i: number) => string) => Array.from({length: n}, (_, i) => draw(i)).join("")
const url = (id: string) => "url(#" + id + ")"
const num = (n: number) => +n.toFixed(2)
const rect = (x: number, y: number, w: number, h: number, r: number, color: string, attrs = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}" ${attrs}/>`
const circle = (x: number, y: number, r: number, color: string, attrs = "") =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${attrs}/>`
const path = (d: string, color: string, attrs = "") => `<path d="${d}" fill="${color}" ${attrs}/>`
const stroke = (d: string, color: string, w: number, attrs = "") =>
  path(d, "none", `stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${attrs}`)
const group = (transform: string, children: string, attrs = "") => `<g transform="${transform}" ${attrs}>${children}</g>`
const text = (x: number, y: number, content: string, size: number, color: string, space = 0, anchor = "start") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="700" letter-spacing="${space}">${content}</text>`
function grad(id: string, colors: string[], x = 0, y = 1) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x}" y2="${y}">` +
    colors.map((c, i) => `<stop offset="${num(i / (colors.length - 1))}" stop-color="${c}"/>`).join("") +
    "</linearGradient>"
}
const shine = (x: number, y: number, size: number, fill: string) =>
  group("translate(" + x + " " + y + ") scale(" + num(size / 48) + ")", path("M0 -48 Q4 -4 48 0 Q4 4 0 48 Q-4 4 -48 0 Q-4 -4 0 -48", fill))
const drop = 'filter="url(#shadow)"'
const check = stroke("M-13 0L-4 9L15 -11", "#fff", 7)
const halo = (color: string) =>
  each(4, i => circle(0, 45, 205 + i * 60, "none", `stroke="${color}" stroke-width="1.3" opacity="0.28"`))

function followup(groupBrand: boolean) {
  const orbit = group("rotate(-19)", '<ellipse rx="323" ry="109" fill="none" stroke="#4697ce" stroke-dasharray="7 10" stroke-width="2.2"/>')
  const person = circle(0, 0, 48, "#b8e9ff") +
    path("M-42 22Q-39 -21 -27 -31C-10 -46 12 -43 23 -28Q33 -19 32 10L35 30L15 43L-20 40Z", "#203661") +
    path("M-39 27Q-19 11 0 17Q21 13 40 26A48 48 0 0 1 -39 27", "#398bde") +
    path("M-11 7L-11 22Q-3 39 11 23L11 5Z", "#da865c") +
    path("M-18 -13Q-14 -4 -1 -22Q8 -5 22 -10Q23 12 9 16Q-7 20 -14 6Q-22 7 -23 -1Q-24 -8 -18 -6Z", "#ffbc8a") +
    circle(-4, -3, 1.65, "#18364c") + circle(14, -3, 1.65, "#18364c") +
    stroke("M1 8Q6 12 11 7", "#a24a3c", 1.6)
  const main = group("rotate(-6)",
    rect(-201, -115, 402, 230, 32, "#fff", 'stroke="#fafdff" stroke-width="3"') +
    group("translate(-128 -39)", person) +
    text(-58, -48, groupBrand ? "Nuevo proyecto" : "Nuevo prospecto", 26, "#123756", -0.8) +
    text(-58, -9, "Mariana López", 20, "#4882aa", -0.45) +
    rect(-174, 30, 348, 57, 17, "#eaf6ff") +
    rect(-153, 45, 26, 26, 5, "none", 'stroke="#217dbc" stroke-width="3"') +
    stroke("M-146 42v8M-134 42v8M-152 55h23", "#217dbc", 3) +
    text(-109, 66, "Hoy  ·  12:30 p. m.", 22, "#265980", -0.4), drop)
  const call = group("translate(121 121) rotate(5)",
    rect(-117, -37, 234, 74, 37, url("teal")) +
    circle(-75, 0, 21, "#ffffff", 'opacity=".22"') + group("translate(-75 1) scale(.8)", check) +
    text(-39, 8, "Confirmada", 24, "#fff", -0.5), drop)
  return halo("#fff") + orbit +
    group("translate(-12 -15) rotate(9)", rect(-188, -106, 376, 212, 31, "#69b4ea")) + main + call +
    group("translate(218 -115) rotate(10)",
      rect(-54, -44, 108, 79, 25, url("blue")) + path("M-26 31l-5 24l32 -24", "#1878be") +
      each(3, i => circle(-22 + i * 22, -4, 6.5, "#fff")), drop) +
    shine(-248, -91, 23, "#fffffe") + shine(266, 34, 15, "#fff") +
    circle(-263, 121, 10, "#fff") + circle(-285, 139, 6, "#3089ba")
}

function architecture() {
  const ridge = path("M-450 130L-350 76L-310 62L-282 66L-181 28L-120 44L65 35L121 70L175 72L262 20L290 25L365 -5L451 -11V520H-450Z", "#8b6079", 'opacity=".52"')
  const city = each(30, i => {
    const y = 82 + i * 71 % 46
    const x = -450 + i * 30
    return rect(x, y, 31, 255, 0, i % 2 ? "#6f5971" : "#665571") +
      each(3, j => rect(x + 5 + j * 8, y + 7, 4, 5, 0, i % 4 ? "#fbb675" : "#b39193"))
  })
  const tower = group("translate(45 -160)",
    path("M-174 51L24 -19L189 19V670H-174Z", "#232f4b") +
    path("M-159 58L22 -9V670H-159Z", url("window")) +
    path("M33 -8L172 27V670H33Z", "#3c455d") +
    each(8, i => rect(-153 + i * 23, 58 - i * 8, 4, 655, 0, "#192f49")) +
    each(7, i => rect(36 + i * 22, 0 + i * 5, 5, 660, 0, "#182741")) +
    each(12, k => {
      const y = k * 43
      const l = 64 - k * 6
      const r = 40 - k * 4
      return group("translate(0 " + y + ")",
        path("M-186 " + l + "L24 0L194 " + r + "v11L24 13L-186 " + (l + 11) + "Z", "#162c49") +
        path("M-186 " + l + "L24 0V6L-186 " + (l + 7) + "Z", "#ffe2b2") +
        path("M24 0L194 " + r + "v8L24 6Z", "#b68e8c") +
        path("M-185 " + (l + 28) + "L24 28L189 " + (r + 25) + "v14L24 44L-185 " + (l + 42) + "Z", "#162e4b", 'opacity=".55"') +
        stroke("M-185 " + (l + 27) + "L24 27L189 " + (r + 25), "#d7b3a1", 1.6) +
        rect(k % 2 ? 43 : 112, 22 + (k % 2 ? 0 : 12) - k, 16, 17, 0, "#ffc884", 'opacity=".9"'))
    }) +
    rect(9, 9, 9, 500, 0, "#1c2d49") + rect(24, 5, 7, 500, 0, "#14233c"))
  const palm = path("M-2 0Q15 109 4 360H21Q16 126 3 0Z", "#152940") +
    each(9, i => group("rotate(" + (i * 39) + ")", path("M0 0C28 -26 69 -18 79 13L62 4L62 9L48 1L48 5L32 -2L31 1L16 -2L0 4Z", "#152940")))
  return circle(-150, -60, 140, "#ffce8f", 'opacity=".13"') +
    circle(-150, -60, 114, "#ffde94", 'opacity=".24"') + circle(-150, -60, 88, "#ffe7af") +
    each(5, i => stroke("M" + (-450 + i * 28) + " " + (-63 + i * 17) + " h" + (215 - i * 31), "#ffe3b0", 2, 'opacity=".68"')) +
    ridge + city + group("translate(-280 33) scale(.58)", tower) + tower +
    group("translate(-252 29) rotate(-8) scale(1.18)", palm) + group("translate(273 64) scale(1.48)", palm) +
    group("translate(373 -36) rotate(16) scale(1.85)", palm) +
    path("M-477 209L-265 193L-110 246L29 207L177 248L343 184L467 161V605H-477Z", "#152940")
}

function payments() {
  const coin = rect(-92, -9, 184, 19, 0, url("goldEdge")) +
    '<ellipse cy="9" rx="92" ry="23" fill="url(#goldEdge)"/><ellipse cy="-9" rx="92" ry="23" fill="#ffe18c" stroke="#fff0be" stroke-width="3"/><ellipse cy="-9" rx="74" ry="17" fill="#f7b542"/>'
  const stack = (n: number) => each(n, i => group("translate(0 " + (-i * 22) + ")", coin))
  return halo("#6de0cc") +
    group("translate(-95 -24) rotate(-11)",
      path("M-101 -141H101V147L81 134L60 147L40 134L20 147L0 134L-20 147L-40 134L-60 147L-80 134L-101 147Z", url("paper")) +
      circle(0, -74, 37, url("teal")) + group("translate(0 -74) scale(1.5)", check) +
      each(3, i => rect(-71, -12 + i * 27, 94 + (i % 2) * 42, 11, 5, "#abdacc")) +
      stroke("M-77 74H77", "#8abfb0", 3, 'stroke-dasharray="4 7"'), drop) +
    group("translate(147 107)", stack(6), drop) + group("translate(-181 134) scale(.81)", stack(3), drop) +
    group("translate(1 15) rotate(13)",
      circle(7, 13, 125, url("goldEdge")) +
      circle(0, 0, 124, url("gold"), 'stroke="#fff1b0" stroke-width="4"') +
      circle(0, 0, 105, "none", 'stroke="#d58923" stroke-width="5"') +
      circle(1, 3, 100, "none", 'stroke="#ffed99" stroke-width="3"') +
      text(-2, 59, "$", 162, "#bc6f1e", -5, "middle") +
      text(-6, 54, "$", 162, "#fff0a6", -5, "middle"), drop) +
    shine(165, -126, 31, "#ffe390") + shine(203, -153, 11, "#ffe390") + shine(-263, -63, 17, "#fff")
}

function sales() {
  const columns = each(5, i => {
    const top = 114 - i * 43
    const height = 44 + i * 23
    return group("translate(" + (-173 + i * 76) + " " + top + ")",
      path("M0 0L76 -20L14 -45L-62 -24Z", i === 4 ? "#ffcf98" : "#f9fcff") +
      path("M0 0L-62 -24V" + (height - 24) + "L0 " + height + "Z", i === 4 ? "#d35435" : "#3154ad") +
      path("M0 0L76 -20V" + (height - 20) + "L0 " + height + "Z", i === 4 ? url("peach") : url("stair")) +
      stroke("M-62 -24L0 0L76 -20", "#fff", 2))
  })
  const curved = "M-244 18Q-104 33 -10 -116"
  return halo("#f7fbff") + group("rotate(-5)", columns, drop) +
    group("translate(124 -98)",
      stroke("M0 -88V0", "#13346d", 8) + circle(0, -96, 8, "#13346d") +
      path("M3 -86C42 -115 66 -54 115 -82L102 -57L120 -25C62 4 43 -57 3 -27Z", url("peach")) +
      stroke("M35 -64L46 -53L66 -73", "#fff6de", 6)) +
    stroke(curved, "#2856bf", 6, 'stroke-dasharray="9 15"') +
    stroke("M-40 -112L-6 -122L2 -89", "#2856bf", 7) + shine(-132, -94, 25, "#fff") + shine(237, 78, 20, "#fff")
}

function intelligence() {
  const star = [
    path("M0 -184Q-15 -7 -184 0L0 0Z", "#ede5ff"),
    path("M0 -184Q15 -7 184 0L0 0Z", url("lilac")),
    path("M0 184Q-15 7 -184 0L0 0Z", url("lilac")),
    path("M0 184Q15 7 184 0L0 0Z", url("ice")),
  ].join("")
  const orbit = '<ellipse rx="310" ry="93" fill="none" stroke="#dbc9ff" stroke-width="2" opacity=".71"/>'
  return halo("#c1abed") + group("rotate(-18)", orbit) + group("rotate(16)", orbit) +
    group("rotate(8)", star, drop) +
    group("translate(174 53) scale(.48) rotate(8)", star) +
    shine(-174, -82, 42, "#ffe9ae") + shine(114, -136, 21, "#fff") + shine(-131, 138, 25, "#f7cfff") +
    circle(-268, 11, 10, "#ffde9a") + circle(230, -126, 8, "#dbbdff") + circle(-113, -104, 5, "#eee6ff")
}

function clients() {
  const home = path("M-90 4L0 -76L90 4V95H-90Z", "#fff8e9") +
    path("M-18 96V40Q-18 22 0 22Q18 22 18 40V96Z", "#994542") +
    stroke("M-107 8L0 -87L107 8", "#994542", 17) + circle(0, -19, 17, "#ef8a69")
  return halo("#fff") +
    group("translate(73 -24) rotate(7)",
      rect(-144, -132, 310, 257, 78, url("peach")) +
      path("M113 69L146 164L49 110Z", "#e56242") +
      group("translate(10 -8) scale(.9)", home), drop) +
    group("translate(-120 12) rotate(-9)",
      rect(-125, -96, 250, 194, 60, "#fff8ea") +
      path("M-90 65L-103 137L-20 85Z", "#fff8ea") +
      text(0, 53, "?", 155, "#a54339", -5, "middle"), drop) +
    shine(267, 20, 18, "#fff") + shine(-192, -146, 25, "#a54339") + shine(-153, -162, 11, "#a54339")
}

function poster(corca: boolean, themeIndex: number, height: number) {
  const theme = themes[themeIndex]
  const title = theme.titles[Number(corca)]
  const landscape = themeIndex === 1
  const shift = height === 720 ? 0 : height === 900 ? 32 : 131
  const cy = height === 720 ? 504 : height === 900 ? 586 : 760
  const scale = height === 720 ? 0.95 : height === 900 ? 1.07 : 1.15
  const wordmark = corca ? "Grupo Corca" : "Bravat"
  const heading = Math.min(82, Math.floor(1080 / Math.max(...title.map(s => s.length))))
  const draw = [followup, architecture, payments, sales, intelligence, clients][themeIndex]
  const defs = [
    grad("bg", theme.bg),
    grad("blue", ["#44bdfa", "#1878be"]),
    grad("teal", ["#19bb9c", "#13866f"], 1, 1),
    grad("paper", ["#fff", "#d2f3e6"], 1, 1),
    grad("window", ["#ffcb91", "#d88672", "#6a6279", "#2d415b"]),
    grad("gold", ["#fff9c2", "#ffc653", "#f0a232", "#ffda68"], 1, 1),
    grad("goldEdge", ["#e1922b", "#f5ac36", "#ffda65", "#cf761c", "#8e490c"], 1, 0),
    grad("stair", ["#acccff", "#547fdc"], 1, 1),
    grad("peach", ["#ffab78", "#e56242"], 0, 1),
    grad("lilac", ["#c9b3ff", "#8d77ee", "#edc4ff"], 1, 1),
    grad("ice", ["#76d5f5", "#e6faff"], 1, 1),
    '<filter id="shadow" x="-55%" y="-55%" width="210%" height="230%"><feGaussianBlur in="SourceAlpha" stdDeviation="10"/><feOffset dy="14"/><feColorMatrix type="matrix" values="0 0 0 0 .06  0 0 0 0 .1  0 0 0 0 .24  0 0 0 .19 0"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
  ]
  const sigil = corca ?
    path("M36 6A20 20 0 1 0 36 34L28 26A9 9 0 1 1 28 14Z", theme.ink) :
    group("translate(-14 -12) scale(1.6)", path("M9 8h12a7 7 0 0 1 5 12.7A6.4 6.4 0 0 1 23 33H9l7.5-5h6.2a2.6 2.6 0 1 0 0-5.2H9l7.5-5h4.8a2.4 2.4 0 1 0 0-4.8H9Z", theme.ink))
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" width="720" height="${height}" role="img">`,
    `<title>${wordmark} · ${title.join(" ")}</title>`,
    "<defs>" + defs.join("") + "</defs>",
    rect(0, 0, 720, height, 0, url("bg")),
    group("translate(360 " + cy + ") scale(" + scale + ")", draw(corca)),
    group("translate(0 " + shift + ")",
      group("translate(50 40) scale(.85)", sigil) +
      text(91, 68, wordmark, 29, theme.ink, -1.2) +
      text(669, 64, theme.categories[Number(corca)].toUpperCase(), 15, theme.ink, 2.1, "end") +
      text(46, 171, title[0], heading, theme.ink, -heading * 0.052) +
      text(46, 171 + heading, title[1], heading, theme.accent, -heading * 0.052)),
    height === 720 || landscape ? "" :
      group("translate(360 " + (height === 900 ? 852 : 1089) + ")",
        stroke("M-19 0H19M9 -10L19 0L9 10", theme.ink, 3)),
    "</svg>",
  ].join("\n")
}

for (const slug of ["bravat", "grupo-corca"]) {
  const dir = "public/arte/" + slug
  mkdirSync(dir, {recursive: true})
  for (const i of themes.keys()) {
    for (const [suffix, height] of Object.entries({"11":720, "45":900, "916":1280})) {
      writeFileSync(dir + "/" + (i + 1) + "-" + suffix + ".svg", poster(slug === "grupo-corca", i, height), "utf8")
    }
  }
}
