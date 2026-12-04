-- ═══════════════════════════════════════════════════════════════════════
--  54. O que cada pessoa vê
--
--  Na tela Equipe, cada pessoa tem uma caixinha por área do menu. O papel
--  continua decidindo o que ela FAZ (leitor só olha, editor grava); aqui
--  fica só o que ela VÊ.
--
--  Duas listas por pessoa:
--    ocultas → áreas comuns que ela não vê. Vazia = vê tudo, como antes.
--    extras  → áreas fechadas (Automações, Tráfego pago) liberadas para
--              ela. Só o admin da plataforma mexe nesta.
--
--  O proprietário vê tudo. O admin da plataforma vê tudo em toda empresa.
--  A trava é no proxy (src/lib/acesso-areas-proxy.ts), que chama
--  `areas_bloqueadas`. As listas de áreas abaixo espelham
--  src/lib/acesso-areas.ts: scripts/testar-acesso-areas.mjs confere.
--
--  A tabela não tem política: tudo passa pelas funções, que conferem quem
--  pede. Sem esta migração o sistema segue como antes (áreas fechadas só
--  para o admin da plataforma).
--
--  Executar depois de 53. Pode rodar de novo.
-- ═══════════════════════════════════════════════════════════════════════

create table if not exists membros_areas (
  membro_id      uuid primary key references membros(id) on delete cascade,
  ocultas        text[] not null default '{}',
  extras         text[] not null default '{}',
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid
);
alter table membros_areas enable row level security;
alter table membros_areas force row level security;

create or replace function areas_conhecidas()
returns text[] language sql immutable as $$
  select array['envios','pedidos','trafego','promocoes','automacoes','mercado-livre','financeiro','conversa','vendas','produtos']
$$;

create or replace function areas_restritas()
returns text[] language sql immutable as $$
  select array['automacoes','trafego']
$$;

-- As áreas fechadas para quem está logado, na empresa aberta. Sem empresa
-- aberta (ou uma que a pessoa não enxerga), vale a mais fechada de todas
-- as empresas dela.
create or replace function areas_bloqueadas(p_operacao uuid default null)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_saida text[];
begin
  if eh_admin_plataforma() then return '{}'; end if;
  if p_operacao is not null and p_operacao in (select operacoes_visiveis_do_usuario()) then
    select o.organizacao_id into v_org from operacoes o where o.id = p_operacao;
  end if;

  with meus as (
    select m.papel::text as papel, coalesce(a.ocultas, '{}') as ocultas, coalesce(a.extras, '{}') as extras
    from membros m
    left join membros_areas a on a.membro_id = m.id
    where m.usuario_id = auth.uid()
      and (v_org is null or m.organizacao_id = v_org)
  )
  select coalesce(array_agg(distinct x order by x), '{}') into v_saida
  from (
    -- fechada: abre só se toda empresa em jogo liberou
    select r as x from unnest(areas_restritas()) r
    where not exists (select 1 from meus)
       or exists (select 1 from meus where not (r = any(meus.extras)))
    union
    select h from meus, unnest(meus.ocultas) h
    where meus.papel <> 'proprietario'
  ) t;
  return v_saida;
end;
$$;

-- O que a tela Equipe mostra. Quem não é admin da plataforma não vê `extras`.
create or replace function areas_da_empresa(p_organizacao uuid)
returns table (membro_id uuid, ocultas text[], extras text[])
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_admin boolean := eh_admin_plataforma();
begin
  if not v_admin and coalesce(papel_na_organizacao(p_organizacao)::text, '') not in ('proprietario', 'administrador') then
    raise exception 'Só proprietário ou administrador vê o que cada um vê.' using errcode = '42501';
  end if;
  return query
    select a.membro_id, a.ocultas, case when v_admin then a.extras else '{}'::text[] end
    from membros_areas a
    join membros m on m.id = a.membro_id
    where m.organizacao_id = p_organizacao;
end;
$$;

-- `p_extras` nulo = não mexe nas áreas fechadas (é o que a tela manda
-- quando quem salva não é o admin da plataforma).
create or replace function definir_areas_membro(p_membro uuid, p_ocultas text[], p_extras text[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m membros;
  v_admin boolean := eh_admin_plataforma();
  v_ocultas text[] := array(select distinct x from unnest(coalesce(p_ocultas, '{}')) x order by x);
  v_extras text[];
begin
  select * into v_m from membros where id = p_membro;
  if v_m.id is null then raise exception 'Esse membro não existe.'; end if;
  if not v_admin and coalesce(papel_na_organizacao(v_m.organizacao_id)::text, '') not in ('proprietario', 'administrador') then
    raise exception 'Só proprietário ou administrador escolhe o que cada um vê.' using errcode = '42501';
  end if;
  if v_m.papel::text = 'proprietario' and cardinality(v_ocultas) > 0 then
    raise exception 'O proprietário vê tudo.';
  end if;
  if exists (select 1 from unnest(v_ocultas) x where not (x = any(areas_conhecidas())) or x = any(areas_restritas())) then
    raise exception 'Área desconhecida.';
  end if;

  select a.extras into v_extras from membros_areas a where a.membro_id = p_membro;
  v_extras := coalesce(v_extras, '{}');
  if p_extras is not null then
    if not v_admin then
      raise exception 'Só o admin da plataforma libera Automações e Tráfego pago.' using errcode = '42501';
    end if;
    if exists (select 1 from unnest(p_extras) x where not (x = any(areas_restritas()))) then
      raise exception 'Área desconhecida.';
    end if;
    v_extras := array(select distinct x from unnest(p_extras) x order by x);
  end if;

  insert into membros_areas (membro_id, ocultas, extras, atualizado_em, atualizado_por)
  values (p_membro, v_ocultas, v_extras, now(), auth.uid())
  on conflict (membro_id) do update
    set ocultas = excluded.ocultas, extras = excluded.extras,
        atualizado_em = now(), atualizado_por = auth.uid();
end;
$$;

revoke all on table membros_areas from public, anon, authenticated;
revoke all on function areas_bloqueadas(uuid) from public;
revoke all on function areas_da_empresa(uuid) from public;
revoke all on function definir_areas_membro(uuid, text[], text[]) from public;
grant execute on function areas_bloqueadas(uuid) to authenticated;
grant execute on function areas_da_empresa(uuid) to authenticated;
grant execute on function definir_areas_membro(uuid, text[], text[]) to authenticated;

-- ═══════════════════════════════════════════════════════════════════════
--  CONFERIR, logado:
--     select areas_bloqueadas(null);   -- admin: {}; os demais: {automacoes,trafego}
-- ═══════════════════════════════════════════════════════════════════════
