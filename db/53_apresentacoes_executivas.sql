begin;
create table if not exists apresentacoes_executivas (
 id uuid primary key default gen_random_uuid(),
 operacao_id uuid not null references operacoes(id) on delete cascade,
 titulo text not null check (length(titulo) between 1 and 160),
 periodo_inicio date not null,
 periodo_fim date not null check (periodo_fim >= periodo_inicio),
 manifesto jsonb not null check (jsonb_typeof(manifesto) = 'object' and octet_length(manifesto::text) <= 1500000),
 criado_por uuid default auth.uid(),
 origem text not null default 'manual' check (origem in ('manual','agente')),
 check ((origem = 'manual' and criado_por is not null) or (origem = 'agente' and criado_por is null)),
 criado_em timestamptz not null default now(),
 publicado_em timestamptz,
 check (publicado_em is null or publicado_em >= criado_em)
);
create index if not exists apresentacoes_executivas_op on apresentacoes_executivas(operacao_id, criado_em desc);
alter table apresentacoes_executivas enable row level security;
alter table apresentacoes_executivas force row level security;
drop policy if exists apresentacoes_leitura on apresentacoes_executivas;
create policy apresentacoes_leitura on apresentacoes_executivas for select to authenticated using (
 operacao_id in (select operacoes_do_usuario()) and
 (publicado_em is not null or operacao_id in (select operacoes_editaveis_do_usuario()))
);
drop policy if exists apresentacoes_criacao on apresentacoes_executivas;
create policy apresentacoes_criacao on apresentacoes_executivas for insert to authenticated with check (
 criado_por = auth.uid() and origem = 'manual' and publicado_em is null and
 operacao_id in (select operacoes_do_usuario()) and operacao_id in (select operacoes_editaveis_do_usuario())
);
drop policy if exists apresentacoes_publicacao on apresentacoes_executivas;
create policy apresentacoes_publicacao on apresentacoes_executivas for update to authenticated using (
 publicado_em is null and operacao_id in (select operacoes_do_usuario()) and operacao_id in (select operacoes_editaveis_do_usuario())
) with check (
 publicado_em is not null and operacao_id in (select operacoes_do_usuario()) and operacao_id in (select operacoes_editaveis_do_usuario())
);
revoke all on apresentacoes_executivas from anon, authenticated;
grant select, insert on apresentacoes_executivas to authenticated;
grant update(publicado_em) on apresentacoes_executivas to authenticated;
notify pgrst, 'reload schema';
commit;
