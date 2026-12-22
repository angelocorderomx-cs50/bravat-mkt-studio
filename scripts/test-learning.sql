-- Solo se ejecuta en PostgreSQL efímero. Los datos y las decisiones se revierten.
begin;
set local role service_role;
do $$
declare
  b uuid := (select id from public.brands where slug='bravat');
  other_brand uuid := (select id from public.brands where slug='grupo-corca');
  reviewer uuid := (select user_id from public.studio_members where role='supervisor');
  first_rule uuid := (select id from public.agent_learnings where brand_id=b order by id limit 1);
  second_rule uuid;
  foreign_rule uuid;
  learned uuid;
  matched uuid;
  event uuid;
  piece public.content_pieces;
  task jsonb;
  lease_id uuid;
  result_id uuid;
begin
  assert (select count(*)=4 from public.agent_learnings where brand_id=b and channel is null and agent_key='all');
  assert (select count(*)=2 from public.agent_learnings where learning_type='avoid');
  assert (select count(*)=2 from public.agent_learnings where learning_type='do');
  assert not has_table_privilege('anon','public.agent_learnings','select');
  assert has_table_privilege('authenticated','public.agent_learnings','select');
  assert not has_table_privilege('authenticated','public.agent_learnings','update');
  assert not has_table_privilege('authenticated','public.learning_jobs','insert');
  assert not has_function_privilege('authenticated','public.studio_claim_learning(uuid)','execute');
  assert not has_function_privilege('anon','public.studio_save_learning(uuid,text,text,text,text,uuid)','execute');
  assert public.studio_claim_learning() is null;

  insert into public.agent_learnings(brand_id,learning_type,title,rule_text)
    values(other_brand,'avoid','Privado','Solo Grupo Corca') returning id into foreign_rule;
  begin
    insert into public.content_pieces(brand_id,title,format,channels,applied_learning_ids)
      values(b,'No cruza marcas','single_image',array['facebook'],array[first_rule,foreign_rule]);
    assert false;
  exception when raise_exception then assert sqlerrm like '%otra marca%'; end;
  assert (select times_applied=0 from public.agent_learnings where id=first_rule);

  insert into public.content_pieces
    (brand_id,title,format,channels,status,copy_by_channel,hooks_ab,cta,applied_learning_ids)
  values(b,'El primer contacto con el cliente de la inmobiliaria en México','single_image',array['gbp','instagram'],'pending_approval',
    '{"gbp":"Texto para Google","instagram":"Texto para Instagram"}','{"a":"Gancho","b":"Alternativa"}',
    'Conoce Bravat',array[first_rule,first_rule]) returning * into piece;
  assert piece.applied_learning_ids=array[first_rule];
  insert into public.content_pieces(id,brand_id,title,format,channels,applied_learning_ids)
    values(piece.id,b,'Reintento','single_image',array['gbp'],array[first_rule])
    on conflict(id) do nothing;
  assert (select times_applied=1 from public.agent_learnings where id=first_rule);
  select id into second_rule from public.agent_learnings where brand_id=b and id<>first_rule order by id limit 1;
  update public.content_pieces set applied_learning_ids=array[second_rule,first_rule,second_rule]
    where id=piece.id returning * into piece;
  assert cardinality(piece.applied_learning_ids)=2;
  assert (select sum(times_applied)=2 from public.agent_learnings);
  delete from public.agent_learnings where id=second_rule;
  update public.content_pieces set applied_learning_ids=array[first_rule]
    where id=piece.id returning * into piece;
  assert second_rule=any(piece.applied_learning_ids);
  perform public.studio_action(reviewer,jsonb_build_object('type','review','action','approved',
    'piece_id',piece.id,'expected_updated_at',piece.updated_at));
  assert (select successes=1 from public.agent_learnings where id=first_rule);
  assert (select count(*)=2 from public.agent_learnings where source_piece_id=piece.id
    and learning_type='golden_example' and agent_key='all' and confidence=100);
  assert exists(select 1 from public.agent_learnings where source_piece_id=piece.id
    and title='El primer contacto con el cliente de la' and channel='gbp' and rule_text like '%Gancho%Texto para Google%Conoce Bravat%'
    and rule_text not like '%Texto para Instagram%');
  assert exists(select 1 from public.content_pieces p where p.id=piece.id and public.studio_approved(p));

  for n in 1..3 loop
    insert into public.content_pieces(brand_id,title,format,channels,status,copy_by_channel)
      values(b,'Ajuste editorial','single_image',array['facebook'],'pending_approval',
        '{"facebook":"Texto para revisar"}') returning * into piece;
    perform public.studio_action(reviewer,jsonb_build_object('type','review',
      'action',case when n=3 then 'rejected' else 'changes_requested' end,
      'target_agent_key','copy','piece_id',piece.id,'expected_updated_at',piece.updated_at,
      'comment','Sé directo'));
    task:=public.studio_claim_learning(piece.id);
    assert task->>'agent_key'=case when n=3 then 'all' else 'copy' end;
    assert task->>'comment'='Sé directo' and task->'channels'='["facebook"]'::jsonb;
    assert task->>'piece_id'=piece.id::text and task->>'brand_id'=b::text;
    event:=(task->>'id')::uuid;
    assert public.studio_claim_learning(piece.id) is null;
    begin
      perform public.studio_save_learning(event,'do','Directo','Usa frases breves','gbp');
      assert false;
    exception when raise_exception then assert sqlerrm like '%canal%'; end;
    if n=1 then
      learned:=public.studio_save_learning(event,'do','Directo','Usa frases breves','facebook');
      assert (select learning_type='do' and confidence=50 and occurrences=1 and not is_promoted
                from public.agent_learnings where id=learned);
      update public.agent_learnings set is_active=false where id=learned;
      assert public.studio_save_learning(event,'do','Directo','Usa frases breves','facebook')=learned;
      assert (select occurrences=1 from public.agent_learnings where id=learned);
      update public.content_pieces set status='pending_approval' where id=piece.id returning * into piece;
      perform public.studio_action(reviewer,jsonb_build_object('type','review','action','approved',
        'piece_id',piece.id,'expected_updated_at',piece.updated_at));
      assert not exists(select 1 from public.agent_learnings where source_piece_id=piece.id
                         and learning_type='golden_example');
    elsif n=2 then
      matched:=public.studio_save_learning(event,'do','Directo','USA   FRASES breves.','facebook');
      assert matched=learned;
      assert (select occurrences=2 and confidence>50 and not is_active and is_promoted
               from public.agent_learnings where id=matched);
    else
      matched:=public.studio_save_learning(event,'do','Exceso','Evita exagerar',null,foreign_rule);
      assert matched<>foreign_rule and matched<>learned;
      assert (select agent_key='all' and confidence>=80 and learning_type='avoid'
               from public.agent_learnings where id=matched);
    end if;
  end loop;
  assert (select count(*)=3 from public.learning_jobs where status='done');
  assert public.studio_claim_learning() is null;

  lease_id:=public.claim_studio_day(b,date '2040-02-01');
  insert into public.agent_runs(brand_id,agent_key,model_used,status,daily_lease)
    select b,stage,'simulado','succeeded',lease_id
      from unnest(array['researcher','director','creator','copy']) stage;
  result_id:=public.finish_studio_day(b,date '2040-02-01',lease_id,
    '[{"title":"Idea","summary":"Prueba","hook_suggestion":"Gancho","impact_score":90}]',0,
    jsonb_build_object('title','Nueva pieza','format','text_post','goal','Informar','pillar','Orden',
      'script','Guion','copy_by_channel',jsonb_build_object('facebook','A','instagram','B','gbp','C','tiktok','D'),
      'brief','{}'::jsonb,'hooks_ab','{}'::jsonb,'cta','Conoce Bravat','hashtags','[]'::jsonb,
      'applied_learning_ids',array[first_rule,first_rule]));
  assert (select applied_learning_ids=array[first_rule] from public.content_pieces where id=result_id);
  assert (select times_applied=2 from public.agent_learnings where id=first_rule);
end;
$$;

-- El token de otra persona autenticada no da acceso a las decisiones de Studio.
reset role;
select set_config('request.jwt.claim.sub',(select id::text from auth.users u
  where not exists(select 1 from public.studio_members m where m.user_id=u.id) limit 1),true);
set local role authenticated;
do $$
begin
  assert auth.uid() is not null;
  assert not exists(select 1 from public.agent_learnings);
  assert not exists(select 1 from public.learning_jobs);
end;
$$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.studio_members where role='supervisor'),true);
set local role authenticated;
do $$
begin
  assert exists(select 1 from public.agent_learnings);
  assert (select count(*)=3 from public.learning_jobs);
  begin
    delete from public.agent_learnings;
    assert false;
  exception when insufficient_privilege then null; end;
  begin
    update public.learning_jobs set status='pending';
    assert false;
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
