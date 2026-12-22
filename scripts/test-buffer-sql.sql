-- Solo para el PostgreSQL efímero de scripts/test-db.mjs, después de sembrar y crear al revisor.
begin;
set local role service_role;
do $$
declare
  bravat uuid := (select id from public.brands where slug='bravat');
  corca uuid := (select id from public.brands where slug='grupo-corca');
  reviewer uuid := (select user_id from public.studio_members where role='supervisor');
  first_channel jsonb := '{"organization_id":"org","organization_name":"Estudio","network":"facebook","channel_id":"primero","display_name":"Uno","status":"connected"}';
  second_channel jsonb := first_channel || '{"channel_id":"segundo","display_name":"Dos"}';
  all_channels jsonb := jsonb_build_array(first_channel,second_channel);
  draft public.content_pieces;
begin
  assert bravat is not null and corca is not null and reviewer is not null;
  assert not has_table_privilege('authenticated','public.channel_connections','select');
  assert not has_table_privilege('anon','public.channel_connections','select');
  assert not has_function_privilege('authenticated','public.studio_buffer_sync(jsonb)','execute');
  assert not has_function_privilege('anon','public.studio_buffer_assign(text,uuid,text,boolean)','execute');

  perform public.studio_buffer_sync(all_channels);
  assert (select count(*)=2 from public.channel_connections where not enabled and brand_id is null);
  begin
    perform public.studio_buffer_assign('primero',corca,'facebook',true);
    assert false;
  exception when raise_exception then assert sqlerrm like '%Bravat%'; end;
  begin
    update public.channel_connections set brand_id=corca where channel_id='primero';
    assert false;
  exception when raise_exception then assert sqlerrm like '%Bravat%'; end;
  perform public.studio_buffer_assign('primero',bravat,'facebook',true);
  perform public.studio_buffer_sync(all_channels);
  assert (select enabled and brand_id=bravat from public.channel_connections where channel_id='primero');
  begin
    perform public.studio_buffer_assign('segundo',bravat,'instagram',true);
    assert false;
  exception when raise_exception then assert sqlerrm like '%otra red%'; end;
  begin
    perform public.studio_buffer_sync(jsonb_build_array(second_channel,second_channel));
    assert false;
  exception when raise_exception then assert sqlerrm like '%más de una vez%'; end;
  assert (select enabled from public.channel_connections where channel_id='primero');

  perform public.studio_buffer_assign('segundo',bravat,'facebook',true);
  assert (select not enabled and brand_id is null from public.channel_connections where channel_id='primero');
  perform public.studio_buffer_sync(jsonb_build_array(second_channel||'{"status":"disconnected"}'));
  assert (select status='disconnected' and not enabled and brand_id=bravat from public.channel_connections where channel_id='segundo');
  begin
    perform public.studio_buffer_assign('segundo',bravat,'facebook',true);
    assert false;
  exception when raise_exception then assert sqlerrm like '%no está conectado%'; end;
  perform public.studio_buffer_sync(all_channels);
  assert (select status='connected' and not enabled and brand_id=bravat from public.channel_connections where channel_id='segundo');
  perform public.studio_buffer_assign('segundo',bravat,'facebook',true);
  perform public.studio_buffer_sync('[]');
  assert not exists (select 1 from public.channel_connections where enabled or status='connected');
  perform public.studio_buffer_sync(jsonb_build_array(second_channel||'{"organization_id":"otra"}'));
  assert (select brand_id is null and not enabled from public.channel_connections where channel_id='segundo');
  perform public.studio_buffer_assign('segundo',bravat,'facebook',true);
  perform public.studio_buffer_assign(null,bravat,'facebook',false);
  assert not exists (select 1 from public.channel_connections where brand_id is not null);

  begin
    insert into public.content_pieces(brand_id,title,format,channels,buffer_selected_channels)
      values (corca,'Marca no autorizada','text_post',array['facebook'],array['facebook']);
    assert false;
  exception when raise_exception then assert sqlerrm like '%Bravat%'; end;
  insert into public.content_pieces(brand_id,title,format,channels,status)
    values (bravat,'Solo ejemplo local','text_post',array['facebook'],'pending_approval') returning * into draft;
  perform public.studio_action(reviewer,jsonb_build_object('type','review','piece_id',draft.id,
    'action','approved','expected_updated_at',draft.updated_at));
  update public.content_pieces set buffer_selected_channels=array['facebook'],
    buffer_post_ids='{"facebook":"post-1"}',buffer_due_at='{"facebook":null}',status='scheduled'
    where id=draft.id returning * into draft;
  assert public.studio_approved(draft);
  draft.script:='Contenido reemplazado';
  assert not public.studio_approved(draft);
end;
$$;
rollback;
