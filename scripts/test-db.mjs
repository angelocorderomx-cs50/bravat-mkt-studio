// PostgreSQL efímero en memoria. No hay red, credenciales ni escrituras en Supabase.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const migration = readFileSync("supabase/migrations/001_init.sql", "utf8");
const protectTests = readFileSync("supabase/migrations/002_proteger_pruebas.sql", "utf8");
const seed = readFileSync("supabase/seed.sql", "utf8");
const supervisor = randomUUID(), admin = randomUUID(), outsider = randomUUID();

async function first(sql, args = []) {
  const { rows } = await db.query(sql, args);
  return Object.values(rows[0])[0];
}

const act = (payload, user = supervisor) =>
  first("select studio_action($1,$2)", [user, JSON.stringify(payload)]);
const update = payload => first("select agent_update($1)", [JSON.stringify(payload)]);
const finish = (run, output) =>
  update({ run_id: run.run_id, status: "succeeded", output, cost_usd: 0.1234, tokens_input: 40 });
const getPiece = id => first("select to_jsonb(p) from content_pieces p where id=$1", [id]);
const fails = (promise, pattern) => assert.rejects(promise, pattern);

async function verify() {
  // Sustitutos mínimos de los roles, Auth y Storage provistos por Supabase.
  await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage to authenticated, service_role;
  grant select, insert on storage.objects to authenticated;
  `);
  await db.exec(migration);
  await db.exec(protectTests);
  await db.exec(readFileSync("supabase/migrations/003_pipeline_diario.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/004_logos.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/005_buffer.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/006_learning_loop.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/007_studio_invitations.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/008_visual_references.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/009_creative_studio.sql","utf8"));
  await db.exec(readFileSync("supabase/migrations/010_agency_engine.sql","utf8"));
  await db.exec(seed.replace("incluir_ejemplos boolean := true", "incluir_ejemplos boolean := false"));
  assert.equal(await first("select count(*)::int from content_pieces"), 0);
  assert.equal(await first("select count(*)::int from brands"), 2);
  assert.equal(await first("select count(*)::int from agents"), 7);
  await db.exec(seed);
  const pieceCount = await first("select count(*)::int from content_pieces where is_sample");
  assert.ok(pieceCount >= 8);
  await db.exec(seed);
  assert.equal(await first("select count(*)::int from content_pieces"), pieceCount);
  for (const table of ["content_pieces","trends","agent_runs"]) {
    assert.equal(await first("select count(distinct brand_id)::int from " + table), 2);
  }
  assert.equal(await first("select count(distinct brand_id)::int from channel_metrics join content_pieces on piece_id=content_pieces.id"), 2);
  assert.ok(await first("select count(*)::int from trends where is_sample") >= 6);
  assert.equal(await first("select count(*)::int from studio_members"), 0);

  await db.query("insert into auth.users values ($1),($2),($3)", [supervisor,admin,outsider]);
  await db.query("insert into studio_members values ($1,'supervisor'),($2,'admin')", [supervisor,admin]);
  await db.exec(readFileSync("scripts/test-buffer-sql.sql","utf8"));
  await db.exec(readFileSync("scripts/test-learning.sql","utf8"));
  await db.exec(readFileSync("scripts/test-invitations.sql","utf8"));
  await db.exec(readFileSync("scripts/test-creative.sql","utf8"));
  console.log("✓ Referencias web y de Behance, selección de diseño por Admin y Director con control de versión.");
  assert.equal(await first("select public from storage.buckets where id='studio-art'"),false);
  await db.exec("set role anon");
  await fails(first("select count(*) from brands"), /permission denied/);
  await db.exec("set role authenticated");
  await first("select set_config('request.jwt.claim.sub',$1,false)", [outsider]);
  assert.equal(await first("select count(*)::int from brands"), 0);
  await fails(db.exec("insert into storage.objects values ('studio-art','prueba.webp')"), /row-level security/);
  await first("select set_config('request.jwt.claim.sub',$1,false)", [supervisor]);
  assert.equal(await first("select count(*)::int from studio_members"), 1);
  assert.equal(await first("select count(*)::int from brands"), 2);
  await db.exec("insert into storage.objects values ('studio-art','prueba.webp')");
  await fails(db.exec("insert into storage.objects values ('otro','prueba.webp')"), /row-level security/);
  await fails(db.exec("update content_pieces set status='approved'"), /permission denied/);
  await fails(act({ type:"agent" }), /permission denied/);
  await fails(update({}), /permission denied/);
  await db.exec("set role service_role");
  await fails(act({ type:"brand" }, outsider), /sin acceso/);
  const brand = await first("select to_jsonb(b) from brands b where slug='bravat'");
  const other = await first("select id from brands where id <> $1", [brand.id]);
  const dispatch = (pieceId, agent, scheduled = null, id = brand.id) =>
    first("select dispatch_agent($1,$2,$3,$4,$5)", [admin,id,pieceId,agent,scheduled]);
  const sample = await first("select to_jsonb(p) from content_pieces p where brand_id=$1 and status='pending_approval' limit 1", [brand.id]);
  await fails(dispatch(sample.id,"smm"), /ejemplo/);
  await fails(act({ type:"review", piece_id:sample.id, action:"approved", expected_updated_at:sample.updated_at }), /ejemplo/);
  await fails(act({ type:"convert",trend_id:await first("select id from trends limit 1") }), /ejemplo/);
  console.log("✓ Migración, semilla mínima y completa, roles, RLS y aislamiento de ejemplos");

  const agentEdit = { type:"agent", key:"researcher", is_active:false, model_name:"modelo", system_prompt:"Investiga el tema" };
  assert.equal((await act(agentEdit,admin)).is_active, false);
  await fails(dispatch(null,"researcher"), /activo/);
  await act({ ...agentEdit, is_active:true },admin);
  const rule = { type:"brand", id:brand.id, brand_md:"Guía actualizada", palette:["#ffffff"], banned_words:[], approved_ctas:["Escríbenos"] };
  assert.equal((await act(rule,admin)).brand_md, rule.brand_md);
  const research = await dispatch(null,"researcher");
  assert.equal(research.piece,null);
  await fails(dispatch(null,"researcher"), /en curso/);
  const idea = {
    title:"Prueba de publicaciones", summary:"Qué preguntan los clientes", source_url:"https://example.org/datos",
    hook_suggestion:"¿Qué quieren ver?", channel_fit:["instagram"], impact_score:90,
  };
  const result = await finish(research,idea);
  assert.equal(result.requested_by,admin);
  assert.equal(result.output_stage,"idea");
  assert.equal(result.cost_usd,0.1234);
  await fails(finish(research,idea), /terminó/);
  const trendId = await first("select id from trends where not is_sample");
  const conversion = { type:"convert", trend_id:trendId, format:"reel_video", channels:["instagram"], goal:"Generar citas", target_date:"2030-03-01" };
  const created = await act(conversion,admin);
  await fails(act(conversion), /disponible/);
  const id = created.id;
  const start = (agent, time) => dispatch(id,agent,time);
  const run = async (agent, data) => finish(await start(agent),data);
  await fails(dispatch(id,"director",null,other), /marca/);
  await fails(start("smm"), /etapa/);
  await fails(start("copy"), /etapa/);
  const director = await start("director");
  assert.equal(director.trend.id,trendId);
  await fails(start("director"), /en curso/);
  await update({ run_id:director.run_id, status:"failed", error_message:"Servicio no disponible" });
  assert.equal((await getPiece(id)).status,"idea");
  const brief = { brief:{ tono:"Cercano" }, pillar:"Ventas", goal:"Generar citas", format:"reel_video", channels:["instagram"] };
  await run("director",brief);
  await run("creator",{ script:"Primera escena" });
  const copy = { copy_by_channel:{ instagram:"Contenido" }, hooks_ab:{ a:"A",b:"B" }, cta:"Escríbenos", hashtags:["#Ventas"] };
  const writer = await start("copy");
  await fails(finish(writer,{ ...copy, copy_by_channel:{ facebook:"Otro canal" } }), /canal/);
  await finish(writer,copy);
  const design = { design_assets:[{ url:"storage://studio-art/pieza.webp",ratio:"9:16",label:"Portada" }] };
  await run("designer",design);
  assert.equal((await getPiece(id)).status,"design_ready");
  const video = { video_url:"https://example.org/reel",video_thumbnail_url:"storage://studio-art/portada.webp" };
  assert.equal((await run("video",video)).output_stage,"video_ready");
  const pending = await getPiece(id);
  assert.deepEqual(pending.hooks_ab,copy.hooks_ab);
  assert.equal(pending.status,"pending_approval");
  console.log("✓ Investigación, conversión única, producción por etapa, costos, reintentos y rechazo de duplicados");

  await fails(start("smm"), /etapa/);
  const approve = { type:"review", action:"approved", piece_id:id, expected_updated_at:pending.updated_at, comment:"" };
  await fails(act(approve,outsider), /sin acceso/);
  await fails(act({ ...approve,action:"rejected" }), /motivo/);
  const revise = { ...approve, action:"changes_requested", comment:"Actualizar textos", target_agent_key:"copy" };
  await fails(act({ ...revise,target_agent_key:"smm" }), /agente/);
  const changed = await act(revise);
  assert.equal(changed.revision_count,1);
  assert.equal(changed.assigned_agent_key,"copy");
  await fails(start("creator"), /etapa/);
  await run("copy",{ ...copy,copy_by_channel:{ instagram:"Texto actualizado" } });
  assert.equal((await getPiece(id)).video_url,null);
  await run("designer",design);
  await run("video",video);
  await fails(act(approve), /cambió/);
  const beforeLogo = (await getPiece(id)).updated_at;
  await db.query("update brands set logo_path=null where id=$1",[brand.id]);
  await fails(act({...approve,expected_updated_at:beforeLogo}),/cambió/);
  await fails(act({...approve,expected_updated_at:(await getPiece(id)).updated_at}),/logo/);
  await fails(db.query("update brands set logo_path='/assets/grupo-corca-logo.png' where id=$1",[brand.id]),/valid_studio_logo/);
  await db.query("update brands set logo_path='/assets/bravat-logo.png' where id=$1",[brand.id]);
  const reviewed = await act({ ...approve, expected_updated_at:(await getPiece(id)).updated_at },admin);
  assert.equal(reviewed.logo_path,"/assets/bravat-logo.png");
  await db.query("update brands set logo_path=$2 where id=$1",[brand.id,"storage://studio-art/"+brand.id+"/logos/"+randomUUID()+".png"]);
  assert.equal((await getPiece(id)).logo_path,reviewed.logo_path);
  await fails(db.query("update content_pieces set logo_path=null where id=$1",[id]),/logo/);
  console.log("✓ La revisión exige el logo correcto y conserva su versión aunque cambie la marca.");
  assert.equal(reviewed.status,"approved");
  await fails(act(approve), /pendiente/);
  const inFuture = new Date(Date.now()+3_600_000).toISOString();
  const smm = await start("smm",inFuture);
  await fails(finish(smm,{ published_urls:{ instagram:"https://example.org/post" } }), /fecha/);
  await fails(finish(smm,{ scheduled_for:new Date(Date.now()+7_200_000).toISOString() }), /fecha/);
  await finish(smm,{ scheduled_for:inFuture });
  await fails(start("smm"), /hora/);
  // Avanzar únicamente la fecha de prueba sin esperar una hora ni publicar nada.
  await db.query("update content_pieces set scheduled_for=now()-interval '1 second' where id=$1",[id]);
  const publish = await start("smm");
  await fails(finish(publish,{ published_urls:{ facebook:"https://example.org/post" } }), /enlace/);
  await finish(publish,{ published_urls:{ instagram:"https://example.org/post" } });
  assert.equal((await getPiece(id)).status,"published");
  const metric = { channel:"instagram", recorded_at:"2030-03-01", impressions:30, reach:27, clicks:8, likes:5, comments:2, shares:1, leads_generated:2 };
  await run("smm",{ metrics:[metric] });
  await run("smm",{ metrics:[{ ...metric,leads_generated:3 }] });
  assert.equal(await first("select sum(leads_generated)::int from channel_metrics where piece_id=$1",[id]),3);
  await db.query("update content_pieces set script='Versión alterada' where id=$1",[id]);
  await fails(start("smm"), /aprobación/);
  console.log("✓ Correcciones, autorización por versión, programación, publicación y métricas sin doble conteo");

  for (const format of ["text_post","gbp_update","single_image","carousel"]) {
    await finish(await dispatch(null,"researcher"),idea);
    const trend_id = await first("select id from trends where not is_sample and status='new'");
    const p = await act({ ...conversion, trend_id, format });
    const step = async (key, value) => finish(await dispatch(p.id,key),value);
    await step("director",{ ...brief, format });
    await step("creator",{ script:"Contenido breve" });
    await step("copy",copy);
    if (["single_image","carousel"].includes(format)) await step("designer",design);
    const ready = await getPiece(p.id);
    assert.equal(ready.status,"pending_approval");
    await act({ ...approve, piece_id:p.id, expected_updated_at:ready.updated_at, action:"rejected", comment:"Sin autorización" });
    await fails(dispatch(p.id,"smm"), /etapa/);
  }
  console.log("✓ Los cinco formatos llegan a revisión. Las piezas rechazadas quedan bloqueadas.");

  const marker = "[PRUEBA N8N] Verificación 1234abcd";
  const source = "https://bravat-mkt-studio.vercel.app/ajustes#prueba-n8n";
  async function readyForReview(topic, script) {
    await finish(await dispatch(null,"researcher"),topic);
    const trend_id = await first("select id from trends where not is_sample and status='new'");
    const p = await act({ ...conversion, trend_id, format:"text_post" });
    await finish(await dispatch(p.id,"director"),{ ...brief, format:"text_post" });
    await finish(await dispatch(p.id,"creator"),{ script });
    await finish(await dispatch(p.id,"copy"),copy);
    return getPiece(p.id);
  }
  for (const [topic,script] of [
    [{ ...idea, title:marker }, "Texto común"],
    [{ ...idea, source_url:source }, "Texto común"],
    [idea, marker.toLowerCase()],
  ]) {
    const p = await readyForReview(topic,script);
    assert.equal(p.status,"pending_approval");
    // Sigue protegida aunque solo la tendencia o el texto conserven la marca.
    await db.query("update content_pieces set title='Otro título' where id=$1",[p.id]);
    const review = { ...approve, piece_id:p.id, expected_updated_at:(await getPiece(p.id)).updated_at };
    await fails(act(review), /prueba de n8n/);
    await fails(act({ ...review, action:"changes_requested", target_agent_key:"director", comment:"Cambiar idea" }), /prueba de n8n/);
    for (const status of ["scheduled","published"]) {
      await fails(db.query("update content_pieces set status=$2 where id=$1",[p.id,status]), /prueba de n8n/);
    }
    await fails(db.query("update content_pieces set trend_id=null, script='' where id=$1",[p.id]), /identificación/);
    await fails(dispatch(p.id,"smm"), /etapa/);
    assert.equal(await first("select count(*)::int from approval_events where piece_id=$1",[p.id]),0);
    const rejected = await act({ ...review, action:"rejected", comment:"Fin del ensayo" });
    assert.equal(rejected.status,"rejected");
  }

  // La aprobación histórica y un trabajo ya iniciado pierden validez si la
  // fuente resulta ser de prueba, aunque la pieza no haya cambiado.
  const prior = await readyForReview(idea,"Contenido ordinario");
  await act({ ...approve, piece_id:prior.id, expected_updated_at:prior.updated_at });
  const priorRun = await dispatch(prior.id,"smm");
  await db.query("update trends set source_url=$2 where id=$1",[prior.trend_id,source]);
  await fails(db.query("update trends set source_url=$2 where id=$1",[prior.trend_id,idea.source_url]), /identificación/);
  await fails(finish(priorRun,{ scheduled_for:inFuture }), /aprobación/);
  await update({ run_id:priorRun.run_id, status:"failed", error_message:"Ensayo bloqueado" });
  await fails(dispatch(prior.id,"smm"), /aprobación/);
  assert.equal((await getPiece(prior.id)).scheduled_for,null);
  const today="2027-01-10";
  const bid=prior.brand_id;
  const take=()=>first("select claim_studio_day($1,$2)",[bid,today]);
  const ticket=await take();
  assert.ok(ticket);
  assert.equal(await take(),null);
  const finishDay=()=>first("select finish_studio_day($1,$2,$3,$4,$5,$6)",[bid,today,ticket,
    JSON.stringify([{title:"Ejemplo",summary:"Propuesta",hook_suggestion:"Una pregunta",impact_score:91}]),0,
    JSON.stringify({title:"Prueba diaria",goal:"Objetivo",pillar:"Ventas",format:"carousel",brief:{objetivo:"Ventas"},script:"Guion de prueba",
    copy_by_channel:{facebook:"FB",instagram:"IG",gbp:"GB",tiktok:"TT"},hooks_ab:{a:"A",b:"B"},cta:"Escribe",hashtags:["#Tijuana"]})]);
  await fails(finishDay(),/Faltan etapas/);
  for(const key of ["researcher","director","creator","copy"])
    await db.query("insert into agent_runs(brand_id,daily_lease,agent_key,status,model_used) values ($1,$2,$3,'succeeded','gemini-2.5-flash')",[bid,ticket,key]);
  const produced=await finishDay();
  const done=await getPiece(produced);
  assert.equal(done.status,"pending_approval");
  assert.equal(done.channels.length,4);
  assert.equal(await take(),null);
  await fails(finishDay(),/terminó/);
  assert.equal(await first("select count(*)::int from agent_runs where piece_id=$1",[produced]),4);
  const correction={type:"review",action:"changes_requested",piece_id:produced,expected_updated_at:done.updated_at,comment:"Cambiar color",target_agent_key:"designer"};
  await fails(act(correction,outsider),/sin acceso/);
  await fails(act({...correction,target_agent_key:"researcher"}),/producción/);
  assert.equal((await act(correction)).status,"changes_requested");
  console.log("✓ Turno único por marca y día, cuatro agentes, cuatro canales y revisión por Admin y Director.");

  // Fase 1: Verificación de competitor_intel, brand_design_tokens y agent_critic_logs.
  await db.query(
    "insert into public.brand_design_tokens (brand_id, primary_colors, typography, logo_url, visual_rules, safe_zones) values ($1, $2, $3, $4, $5, $6) on conflict (brand_id) do nothing",
    [bid, JSON.stringify({ primary: "#3089ba" }), JSON.stringify({ display_font: "Plus Jakarta Sans" }), "/assets/bravat-logo.png", "Minimo 30% whitespace", JSON.stringify({ "4:5": { top: 72, right: 68, bottom: 84, left: 68 } })]
  );
  await fails(
    db.query("insert into public.brand_design_tokens (brand_id) values ($1)", [bid]),
    /unique|duplicate/
  );
  await db.query(
    "insert into public.competitor_intel (brand_id, competitor_name, url, scraped_summary, visual_references, sources) values ($1, 'Competidor Demo', 'https://example.org/datos', $2, $3, $4)",
    [bid, JSON.stringify({ value_proposition: "CRM" }), JSON.stringify({ palette: ["#111"] }), ["https://example.org/datos"]]
  );
  await fails(
    db.query("insert into public.competitor_intel (brand_id, competitor_name, url) values ($1, 'Invalido', 'sin-protocolo')", [bid]),
    /competitor_intel_url_check/
  );
  await db.query(
    "insert into public.agent_critic_logs (brand_id, agent_role, iteration, score, passed, feedback, web_sources_used) values ($1, 'copy', 1, 8.75, true, $2, $3)",
    [bid, JSON.stringify({ score: 8.75, fix_instructions: [] }), ["https://example.org/datos"]]
  );
  await fails(
    db.query("insert into public.agent_critic_logs (brand_id, agent_role, iteration, score, passed) values ($1, 'copy', 1, 11, true)", [bid]),
    /agent_critic_logs_score_check/
  );
  await db.exec("set role authenticated");
  await first("select set_config('request.jwt.claim.sub',$1,false)", [outsider]);
  assert.equal(await first("select count(*)::int from public.competitor_intel"), 0);
  assert.equal(await first("select count(*)::int from public.brand_design_tokens"), 0);
  assert.equal(await first("select count(*)::int from public.agent_critic_logs"), 0);
  await first("select set_config('request.jwt.claim.sub',$1,false)", [supervisor]);
  assert.equal(await first("select count(*)::int from public.competitor_intel"), 1);
  assert.equal(await first("select count(*)::int from public.brand_design_tokens"), 1);
  assert.equal(await first("select count(*)::int from public.agent_critic_logs"), 1);
  await fails(db.exec("delete from public.agent_critic_logs"), /permission denied/);
  await db.exec("set role service_role");
  console.log("✓ Fase 1: competitor_intel, brand_design_tokens y agent_critic_logs con RLS y restricciones.");
}

try {
  await verify();
} catch (error) {
  console.error(error.message, error.detail ?? "", error.where ?? "", error.stack?.split("\n").filter(line => line.includes("test-db")).join("\n"));
  process.exitCode = 1;
} finally {
  await db.close();
}
