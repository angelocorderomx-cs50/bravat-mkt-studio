import { chooseBrief } from "./creative";
import { brandIssues } from "./brandRules";
import { learningContext, learningPatch, demoMemory } from "./learning";
import type { Action, StudioData, AgentKey, Status, User } from "./types";
import { validAgent, channels, day, roles } from "./studio";
const id = () => crypto.randomUUID();
const fail = (why: string): never => {
  throw new Error(why);
};
export function simulate(
  source: StudioData,
  a: Action,
  role: User["role"] = "supervisor",
): StudioData {
  const d = structuredClone(source),
    now = new Date().toISOString();
  d.learnings ??= d.brands.flatMap(demoMemory);
  if (a.type === "design") {
    const p =
      d.pieces.find((x) => x.id === a.piece_id && x.brand_id === a.brand_id) ??
      fail("Pieza desconocida.");
    const b =
      d.brands.find((x) => x.id === a.brand_id && x.active) ??
      fail("Marca inactiva.");
    if (
      p.status !== "pending_approval" ||
      p.updated_at !== a.expected_updated_at ||
      p.is_sample
    )
      fail("La pieza cambió.");
    const patch = chooseBrief(p, a.composition, a.variation, a.headline);
    const issues = brandIssues(b, { brief: patch });
    if (issues.length) fail(issues.join(" "));
    p.brief = { ...p.brief, ...patch };
    p.revision_count++;
    p.updated_at = now;
  } else if (a.type === "learning") {
    const row =
      d.learnings.find((r) => r.id === a.id) ??
      fail("No encontramos la regla.");
    const change = learningPatch(row, a);
    if (change) Object.assign(row, change, { updated_at: now });
    else d.learnings = d.learnings.filter((r) => r.id !== a.id);
  } else if (a.type === "brand") {
    const b = d.brands.find((b) => b.id === a.id) ?? fail("Marca desconocida.");
    Object.assign(b, {
      brand_md: a.brand_md,
      palette: a.palette,
      banned_words: a.banned_words,
      approved_ctas: a.approved_ctas,
    });
  } else if (a.type === "agent") {
    const ag =
      d.agents.find((x) => x.key === a.key) ?? fail("Agente desconocido.");
    Object.assign(ag, {
      model_name: a.model_name,
      system_prompt: a.system_prompt,
      is_active: a.is_active,
    });
  } else if (a.type === "convert") {
    const t =
      d.trends.find((x) => x.id === a.trend_id && x.status === "new") ??
      fail("Esta tendencia ya se usó.");
    if (!a.channels.length || !a.goal.trim())
      fail("Elige un canal y un objetivo.");
    t.status = "selected";
    d.pieces.unshift({
      id: id(),
      title: t.title,
      trend_id: t.id,
      brand_id: t.brand_id,
      status: "idea",
      assigned_agent_key: "director",
      goal: a.goal,
      pillar: "Educación",
      target_date: a.target_date,
      format: a.format,
      channels: a.channels,
      script: "",
      brief: {},
      copy_by_channel: {},
      hashtags: [],
      cta: "",
      design_assets: [],
      video_url: null,
      video_thumbnail_url: null,
      published_urls: {},
      reviewer_notes: "",
      revision_count: 0,
      created_at: now,
      updated_at: now,
      published_at: null,
      scheduled_for: null,
    });
  } else if (a.type === "review") {
    const p =
      d.pieces.find((x) => x.id === a.piece_id) ??
      fail("No encontramos la pieza.");
    if (
      (role !== "supervisor" && role !== "admin") ||
      p.status !== "pending_approval" ||
      p.updated_at !== a.expected_updated_at
    )
      fail(
        "La decisión requiere una versión vigente y el perfil de Director o Admin.",
      );
    if (a.action !== "approved" && !a.comment.trim())
      fail("Agrega una nota antes de continuar.");
    if (a.action === "changes_requested") {
      if (!a.target_agent_key || !validAgent(a.target_agent_key, p.format))
        fail("Selecciona un agente compatible.");
      p.revision_count++;
    }
    p.status = a.action;
    p.updated_at = now;
    p.reviewer_notes = a.comment;
    p.assigned_agent_key =
      a.action === "approved"
        ? "smm"
        : a.action === "changes_requested"
          ? a.target_agent_key!
          : null;
    d.events.unshift({
      id: id(),
      reviewer_id: "demo",
      piece_id: p.id,
      action: a.action,
      comment: a.comment,
      target_agent_key: a.target_agent_key || null,
      created_at: now,
    });
    // Solo en la demostración se guarda la nota local tal cual, sin llamar a Gemini.
    const event = d.events[0];
    const sourceRule = {
      brand_id: p.brand_id,
      source_piece_id: p.id,
      source_event_id: event.id,
      occurrences: 1,
      is_active: true,
      is_promoted: false,
      times_applied: 0,
      successes: 0,
      created_at: now,
      updated_at: now,
    };
    const title = (s: string) => s.trim().split(/\s+/).slice(0, 8).join(" ");
    if (a.action === "approved") {
      for (const rule of d.learnings)
        if (
          rule.brand_id === p.brand_id &&
          p.applied_learning_ids?.includes(rule.id)
        )
          rule.successes++;
      if (!p.revision_count)
        for (const channel of new Set(p.channels)) {
          const body = p.copy_by_channel[channel];
          if (body?.trim())
            d.learnings.unshift({
              ...sourceRule,
              id: id(),
              agent_key: "all",
              channel,
              learning_type: "golden_example",
              title: title(p.title),
              rule_text: [p.title, p.hooks_ab?.a, p.hooks_ab?.b, body, p.cta]
                .filter(Boolean)
                .join("\n"),
              confidence: 100,
            });
        }
    } else {
      const agent = a.action === "rejected" ? "all" : a.target_agent_key!;
      const kind = a.action === "rejected" ? "avoid" : "do";
      const note = a.comment.trim();
      const existing = d.learnings.find(
        (r) =>
          r.brand_id === p.brand_id &&
          r.agent_key === agent &&
          r.learning_type === kind &&
          r.channel === null &&
          r.rule_text.toLowerCase() === note.toLowerCase(),
      );
      if (existing) {
        existing.occurrences++;
        existing.confidence = Math.min(100, existing.confidence + 15);
        existing.is_promoted = true;
        existing.updated_at = now;
      } else
        d.learnings.unshift({
          ...sourceRule,
          id: id(),
          agent_key: agent,
          channel: null,
          learning_type: kind,
          title: title(note),
          rule_text: note,
          confidence: kind === "avoid" ? 80 : 50,
        });
      d.learned_events = [...(d.learned_events ?? []), event.id];
    }
  } else {
    const ag =
      d.agents.find((x) => x.key === a.agent_key && x.is_active) ??
      fail("Este agente está en pausa.");
    const b =
      d.brands.find((x) => x.id === a.brand_id) ?? fail("Marca desconocida.");
    const p = d.pieces.find((x) => x.id === a.piece_id && x.brand_id === b.id);
    if (!p) {
      if (a.piece_id || ag.key !== "researcher") fail("Falta la pieza.");
      d.trends.unshift({
        id: id(),
        brand_id: b.id,
        title: "Preguntas para la primera llamada · " + (d.trends.length + 1),
        status: "new",
        summary:
          "Ejemplo de investigación para identificar necesidades desde el primer contacto.",
        source_url: "https://trends.google.com/trends/",
        hook_suggestion: "¿Qué te gustaría resolver en esta llamada?",
        channel_fit: ["instagram", "facebook"],
        impact_score: 83,
        created_at: now,
      });
    } else {
      if (
        (p.assigned_agent_key !== ag.key &&
          !(ag.key === "smm" && p.status === "published")) ||
        ["rejected", "pending_approval"].includes(p.status)
      )
        fail("Este agente no puede actuar en esta etapa.");
      if (ag.key !== "smm") {
        const { ids } = learningContext(
          d.learnings,
          b.id,
          ag.key,
          p.channels,
          p.id,
        );
        const used = new Set(p.applied_learning_ids);
        for (const r of d.learnings)
          if (ids.includes(r.id) && !used.has(r.id)) {
            r.times_applied++;
            used.add(r.id);
          }
        p.applied_learning_ids = [...used];
      }
      const next = (s: Status, k: AgentKey | null) => {
        p.status = s;
        p.assigned_agent_key = k;
        p.updated_at = now;
      };
      const ready = () => next("pending_approval", null);
      const t = d.trends.find((x) => x.id === p.trend_id);
      switch (ag.key) {
        case "researcher":
          next("idea", "director");
          break;
        case "director":
          p.brief = {
            Objetivo: p.goal,
            Tono: "Claro y cercano",
            Enfoque: t?.hook_suggestion || p.title,
          };
          next("brief_ready", "creator");
          break;
        case "creator":
          p.script = [p.title, t?.summary || p.goal, b.approved_ctas[0]].join(
            "\n\n",
          );
          next("script_ready", "copy");
          break;
        case "copy":
          p.hooks_ab = {
            a: t?.hook_suggestion || p.title,
            b: "¿Cómo empezar? " + p.title,
          };
          p.cta = b.approved_ctas[0] || "Conoce más";
          p.hashtags = ["#" + b.name.replaceAll(" ", "")];
          p.copy_by_channel = Object.fromEntries(
            p.channels.map((c) => [
              c,
              (c === "instagram" ? "✨ " : "") +
                (t?.hook_suggestion || p.title) +
                "\n\n" +
                (t?.summary || p.goal),
            ]),
          );
          if (validAgent("designer", p.format)) next("copy_ready", "designer");
          else ready();
          break;
        case "designer":
          p.design_assets = ["1:1", "4:5", "9:16"].map((ratio) => ({
            url: "/arte/" + b.slug + "/1-" + ratio.replace(":", "") + ".svg",
            ratio,
            label: "Arte de muestra",
          }));
          if (p.format === "reel_video") next("design_ready", "video");
          else ready();
          break;
        case "video":
          p.video_thumbnail_url = p.design_assets.at(-1)?.url || null;
          ready();
          break;
        case "smm": {
          if (
            !d.events.some(
              (e) => e.piece_id === p.id && e.action === "approved",
            )
          )
            fail("Falta la aprobación.");
          if (p.status === "approved") {
            if (!a.scheduled_for || Date.parse(a.scheduled_for) <= Date.now())
              fail("Elige una fecha futura.");
            p.scheduled_for = a.scheduled_for!;
            next("scheduled", "smm");
            d.events.unshift({
              id: id(),
              reviewer_id: null,
              piece_id: p.id,
              action: "scheduled",
              target_agent_key: "smm",
              comment: "Programación simulada",
              created_at: now,
            });
          } else if (
            p.status === "scheduled" &&
            p.scheduled_for &&
            Date.parse(p.scheduled_for) <= Date.now()
          ) {
            p.published_at = now;
            next("published", null);
          } else if (p.status === "published") {
            p.channels.forEach((channel) => {
              if (
                !d.metrics.some(
                  (m) =>
                    m.piece_id === p.id &&
                    m.channel === channel &&
                    m.recorded_at === day(),
                )
              )
                d.metrics.push({
                  piece_id: p.id,
                  id: id(),
                  channel,
                  recorded_at: day(),
                  impressions: 120,
                  clicks: 9,
                  likes: 14,
                  comments: 3,
                  reach: 90,
                  shares: 2,
                  leads_generated: 1,
                });
            });
          } else fail("La pieza todavía no está lista para esta acción.");
        }
      }
    }
    d.runs.unshift({
      id: id(),
      agent_key: ag.key,
      brand_id: b.id,
      piece_id: p?.id || null,
      created_at: now,
      status: "succeeded",
      tokens_input: 1200,
      tokens_output: 300,
      duration_ms: 1500,
      model_used: ag.model_name,
      cost_usd: 0.05,
      error_message: null,
      output_preview:
        "Simulación de " +
        roles[ag.key].toLowerCase() +
        (p ? " · " + p.channels.map((c) => channels[c]).join(", ") : ""),
    });
  }
  return d;
}
