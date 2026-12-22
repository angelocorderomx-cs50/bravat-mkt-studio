-- Se ejecuta en la base efímera con datos de prueba, nunca en producción.
begin;
do $$
declare
 a uuid:=(select user_id from public.studio_members where role='admin');
 d uuid:=(select user_id from public.studio_members where role='supervisor');
 person jsonb;
 claim uuid;
 invitation uuid;
 n integer;
 h text;
begin
 assert not has_function_privilege('anon','public.studio_manage_invite(uuid,jsonb)','execute');
 assert not has_function_privilege('authenticated','public.studio_manage_invite(uuid,jsonb)','execute');
 assert not has_schema_privilege('authenticated','studio_private','usage');
 assert not has_table_privilege('service_role','studio_private.invitations','select');
 assert has_function_privilege('service_role','public.studio_manage_invite(uuid,jsonb)','execute');
 begin
  perform public.studio_manage_invite(d,'{"op":"list"}');assert false;
 exception when raise_exception then assert sqlerrm like 'Solo un Admin%';end;
 for n in 1..2 loop
  h:=repeat(n::text,64);
  person:=public.studio_manage_invite(a,jsonb_build_object('op','invite','role',case n when 1 then 'director' else 'admin' end,
      'name','Nombre','email','Usuario'||n||'@example.com','hash',h));
  assert person->>'email'='usuario'||n||'@example.com';
  assert public.studio_manage_invite(null,jsonb_build_object('op','check','hash',h)) is null;
  perform public.studio_manage_invite(a,jsonb_build_object('op','delivered','hash',h));
  begin
    perform public.studio_manage_invite(a,person||jsonb_build_object('op','invite','hash',h));assert false;
  exception when raise_exception then assert sqlerrm like 'Ya existe%';end;
  assert (public.studio_manage_invite(a,'{"op":"list"}')::text not like '%'||h||'%');
  assert not (public.studio_manage_invite(null,jsonb_build_object('op','check','hash',h)) ? 'claim');
  claim:=(public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',h))->>'claim')::uuid;
  assert claim is not null;
  assert public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',h)) is null;
  begin
    insert into auth.users(id,email) values(claim,'otra@example.com');assert false;
  exception when raise_exception then assert sqlerrm like 'Invitación inválida%';end;
  insert into auth.users(id,email) values(claim,person->>'email');
  assert exists(select 1 from public.studio_members where user_id=claim and role=case n when 1 then 'supervisor' else 'admin' end);
  assert public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',h)) is null;
  assert jsonb_array_length(public.studio_manage_invite(a,'{"op":"list"}')->'invites')=0;
 end loop;
 assert jsonb_array_length(public.studio_manage_invite(a,'{"op":"list"}')->'members')=4;
 perform public.studio_manage_invite(a,jsonb_build_object('op','invite','role','admin','name','','email','prueba@example.com','hash',repeat('a',64)));
 perform public.studio_manage_invite(a,jsonb_build_object('op','failed','hash',repeat('a',64)));
 invitation:=(public.studio_manage_invite(a,'{"op":"list"}')#>>'{invites,0,id}')::uuid;
 begin
   perform public.studio_manage_invite(a,jsonb_build_object('op','resend','hash',repeat('b',64),'id',invitation));assert false;
 exception when raise_exception then assert sqlerrm like 'Espera%';end;
 update studio_private.invitations set last_attempt=now()-interval '70 seconds' where id=invitation;
 perform public.studio_manage_invite(a,jsonb_build_object('op','resend','hash',repeat('b',64),'id',invitation));
 perform public.studio_manage_invite(a,jsonb_build_object('op','delivered','hash',repeat('b',64)));
 assert public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',repeat('a',64))) is null;
 claim:=(public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',repeat('b',64)))->>'claim')::uuid;
 perform public.studio_manage_invite(null,jsonb_build_object('op','release','claim',claim,'hash',repeat('b',64)));
 assert public.studio_manage_invite(null,jsonb_build_object('op','check','hash',repeat('b',64))) is not null;
 update studio_private.invitations set expires_at=now()-interval '1 second' where id=invitation;
 assert public.studio_manage_invite(null,jsonb_build_object('op','claim','hash',repeat('b',64))) is null;
 perform public.studio_manage_invite(a,jsonb_build_object('op','cancel','id',invitation));
 assert jsonb_array_length(public.studio_manage_invite(a,'{"op":"list"}')->'invites')=0;
end;
$$;
set local role service_role;
do $$
begin
 assert public.studio_manage_invite((select user_id from public.studio_members where role='admin' limit 1),'{"op":"list"}') ? 'members';
end;
$$;
rollback;
