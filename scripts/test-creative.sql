-- Aislar estos escenarios de las demás pruebas de Studio.
begin;
set local role service_role;
do $$
declare
  b uuid := (select id from public.brands where slug='bravat');
  other_brand uuid := (select id from public.brands where slug='grupo-corca');
  a uuid := (select user_id from public.studio_members where role='admin');
  d uuid := (select user_id from public.studio_members where role='supervisor');
  signature text := 'public.studio_choose_design(uuid,uuid,uuid,timestamptz,jsonb)';
  p public.content_pieces;
  original public.content_pieces;
  run_id uuid;
  ref uuid;
  url text;
  invalid jsonb;
  patch jsonb := '{"Composición":"Foco","Variación visual":"opción-2","Titular visual":"Tu siguiente cita","Diseños previos":"Editorial","Plano visual":"","Enfoque visual":"Contraste","Adaptación de marca":"Paleta de marca"}';
begin
  assert not has_function_privilege('anon',signature,'execute');
  assert not has_function_privilege('authenticated',signature,'execute');
  assert has_function_privilege('service_role',signature,'execute');
  assert not (select prosecdef from pg_proc where oid=signature::regprocedure);
  insert into public.visual_references(brand_id,note,fingerprint)
    values(b,'Conservar imagen',repeat('0',64));
  insert into public.visual_references(brand_id,note,project_url,fingerprint)
    values(b,'Composición','https://www.behance.net/gallery/123/Dise%C3%B1o-3D',repeat('1',64)) returning id into ref;
  update public.visual_references set note='Contraste' where id=ref;
  assert (select note='Contraste' and project_url is not null from public.visual_references where id=ref);
  insert into public.visual_references(brand_id,note,project_url,fingerprint)
    values(b,'Fotografía','https://ideas.ejemplo.com/notas/dise%C3%B1o?a=1&b=2',repeat('3',64)) returning id into ref;
  update public.visual_references set note='Encuadre' where id=ref;
  assert (select note='Encuadre' and project_url='https://ideas.ejemplo.com/notas/dise%C3%B1o?a=1&b=2' from public.visual_references where id=ref);
  foreach url in array array['http://www.behance.net/gallery/123/Proyecto','https://www.behance.net.ejemplo.org/gallery/123/Proyecto',
    'http://ideas.ejemplo.com/nota','https://localhost/','https://privado.local/doc','https://127.0.0.1/','https://ejemplo.com:9000/',
    'https://usuario@ejemplo.com/','https://ejemplo.com/foto?token=demo','https://ejemplo.com/uno dos','https://ejemplo.com/doc#ancla',
    'https://www.behance.net/gallery/123/%2Fbad','https://www.behance.net/gallery/abc/Uno','https://www.behance.net/gallery/123/Uno?tracking=x'] loop
    begin
      insert into public.visual_references(brand_id,project_url,fingerprint) values(b,url,repeat('2',64));
      assert false;
    exception when check_violation then null; end;
  end loop;

  insert into public.content_pieces (brand_id,title,format,channels,status,brief,script,copy_by_channel)
    values(b,'Pieza original','carousel',array['instagram'],'pending_approval',
      '{"Composición":"Editorial","objetivo":"Conservar","Fuentes consultadas":"Datos privados"}',
      'Guion de prueba','{"instagram":"Texto original"}') returning * into p;
  original := p;
  assert not public.studio_choose_design(gen_random_uuid(),b,p.id,p.updated_at,patch);
  assert not public.studio_choose_design(d,other_brand,p.id,p.updated_at,patch);
  assert not public.studio_choose_design(d,b,p.id,null,patch);
  update public.brands set active=false where id=b;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.brands set active=true where id=b;
  foreach invalid in array array[null::jsonb,'[]'::jsonb,'{}'::jsonb,'null'::jsonb,
    patch||'{"status":"approved"}',patch||'{"Composición":"  "}',patch||'{"Titular visual":null}',
    patch||'{"Diseños previos":[]}',patch||'{"Variación visual":3}',patch||'{"Composición":"[PRUEBA N8N]"}'] loop
    assert not public.studio_choose_design(a,b,p.id,p.updated_at,invalid);
  end loop;
  insert into public.agent_runs (piece_id,brand_id,agent_key,status,model_used)
    values(p.id,b,'designer','running','En proceso') returning id into run_id;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.agent_runs set status='succeeded' where id=run_id;
  assert public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  assert not public.studio_choose_design(d,b,p.id,p.updated_at,'{"Composición":"Diagonal"}');
  select * into p from public.content_pieces where id=original.id;
  assert p.updated_at<>original.updated_at and p.revision_count=1;
  assert p.brief=original.brief||patch;
  assert to_jsonb(p)-array['brief','revision_count','updated_at']=to_jsonb(original)-array['brief','revision_count','updated_at'];
  assert not public.studio_choose_design(d,b,p.id,p.updated_at,patch);
  assert (select count(*)=1 from public.agent_runs where piece_id=p.id and requested_by=a
    and agent_key='designer' and output_stage='design_choice' and status='succeeded'
    and model_used='Selección manual' and cost_usd=0 and tokens_input=0 and tokens_output=0
    and output_preview='Foco' and output->'previous'='{"Composición":"Editorial"}'
    and output->'selected'=patch);

  assert public.studio_choose_design(d,b,p.id,p.updated_at,'{"Composición":"Diagonal"}');
  select * into p from public.content_pieces where id=original.id;
  assert p.revision_count=2 and p.brief->>'Composición'='Diagonal' and p.brief->>'objetivo'='Conservar';
  assert not exists(select 1 from public.approval_events where piece_id=p.id);
  assert (select count(*)=2 from public.agent_runs where piece_id=p.id and output_stage='design_choice');
  update public.content_pieces set is_sample=true where id=p.id returning * into p;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.content_pieces set is_sample=false,buffer_selected_channels=channels where id=p.id returning * into p;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.content_pieces set buffer_selected_channels='{}',buffer_post_ids='{"instagram":"post"}' where id=p.id returning * into p;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.content_pieces set buffer_post_ids='{}',status='rejected' where id=p.id returning * into p;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
  update public.content_pieces set status='pending_approval',title='[PRUEBA N8N] Simulación' where id=p.id returning * into p;
  assert not public.studio_choose_design(a,b,p.id,p.updated_at,patch);
end;
$$;
rollback;
