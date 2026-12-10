-- =====================================================================
-- Comparador de Preços — estrutura do banco no Supabase (PostgreSQL)
--
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- A segurança fica AQUI, no banco: as políticas de Row Level Security (RLS)
-- decidem quem pode ler e quem pode alterar cada tabela. A chave pública
-- usada pelo site não consegue passar por cima dessas regras.
-- =====================================================================

-- ---------- Tabelas ----------

create table if not exists public.supermercados (
  id    text primary key
        check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  nome  text not null
        check (char_length(btrim(nome)) between 1 and 80)
);

create table if not exists public.produtos (
  id             text primary key
                 check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 80),
  -- Nome genérico mostrado na tela inicial (ex.: "Café"). Vazio = usa o nome do produto.
  tipo           text not null default '' check (char_length(tipo) <= 80),
  nome           text not null check (char_length(btrim(nome)) between 1 and 80),
  unidade        text not null default '' check (char_length(unidade) <= 80),
  categoria      text not null check (char_length(btrim(categoria)) between 1 and 80),
  ativo          boolean not null default true,
  atualizado_em  timestamptz not null default now()
);

-- Preço em centavos inteiros (evita erros de arredondamento). Máximo: R$ 100.000,00.
create table if not exists public.precos (
  produto_id       text not null references public.produtos (id) on delete cascade,
  supermercado_id  text not null references public.supermercados (id) on delete cascade,
  centavos         integer not null check (centavos > 0 and centavos <= 10000000),
  primary key (produto_id, supermercado_id)
);

-- Para bancos criados com uma versão anterior deste arquivo.
alter table public.produtos add column if not exists tipo text not null default ''
  check (char_length(tipo) <= 80);

-- Quem é administrador. Só pode ser preenchida pelo painel do Supabase (SQL Editor).
create table if not exists public.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade
);

-- ---------- Data de atualização automática ----------

create or replace function public.marcar_atualizacao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists produtos_atualizado_em on public.produtos;
create trigger produtos_atualizado_em
  before update on public.produtos
  for each row execute function public.marcar_atualizacao();

-- ---------- Quem é administrador ----------

-- security definer: consulta a tabela admins sem depender das políticas dela.
create or replace function public.eh_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------- Row Level Security ----------

alter table public.supermercados enable row level security;
alter table public.produtos      enable row level security;
alter table public.precos        enable row level security;
alter table public.admins        enable row level security;

-- Visitantes podem LER supermercados, produtos ativos e seus preços.
drop policy if exists "leitura publica" on public.supermercados;
create policy "leitura publica" on public.supermercados
  for select to anon, authenticated using (true);

drop policy if exists "leitura publica" on public.produtos;
create policy "leitura publica" on public.produtos
  for select to anon, authenticated using (ativo or public.eh_admin());

drop policy if exists "leitura publica" on public.precos;
create policy "leitura publica" on public.precos
  for select to anon, authenticated using (
    exists (select 1 from public.produtos p
            where p.id = produto_id and (p.ativo or public.eh_admin()))
  );

-- Somente administradores podem ALTERAR.
drop policy if exists "admin altera" on public.supermercados;
create policy "admin altera" on public.supermercados
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "admin altera" on public.produtos;
create policy "admin altera" on public.produtos
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "admin altera" on public.precos;
create policy "admin altera" on public.precos
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Cada usuário logado só enxerga a própria linha (para o painel saber se é admin).
drop policy if exists "ver a si mesmo" on public.admins;
create policy "ver a si mesmo" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- Defesa em profundidade: visitantes anônimos não têm nem a permissão de escrita.
revoke insert, update, delete, truncate on all tables in schema public from anon;
revoke insert, update, delete, truncate on public.admins from authenticated;

-- ---------- Salvar produto + preços numa única transação ----------

-- Remove a versão anterior da função (sem o parâmetro p_tipo), se existir.
drop function if exists public.salvar_produto(text, text, text, text, boolean, jsonb, boolean);

create or replace function public.salvar_produto(
  p_id         text,
  p_tipo       text,
  p_nome       text,
  p_unidade    text,
  p_categoria  text,
  p_ativo      boolean,
  p_precos     jsonb,
  p_novo       boolean
)
returns void
language plpgsql
security invoker            -- roda com as permissões de quem chamou: o RLS continua valendo
set search_path = ''
as $$
begin
  if not public.eh_admin() then
    raise exception 'acesso negado' using errcode = '42501';
  end if;
  if jsonb_typeof(p_precos) is distinct from 'object' or p_precos = '{}'::jsonb then
    raise exception 'informe ao menos um preço' using errcode = '23514';
  end if;

  if p_novo then
    insert into public.produtos (id, tipo, nome, unidade, categoria, ativo)
    values (p_id, btrim(coalesce(p_tipo, '')), btrim(p_nome), btrim(coalesce(p_unidade, '')), btrim(p_categoria), p_ativo);
  else
    update public.produtos
       set tipo = btrim(coalesce(p_tipo, '')), nome = btrim(p_nome), unidade = btrim(coalesce(p_unidade, '')),
           categoria = btrim(p_categoria), ativo = p_ativo
     where id = p_id;
    if not found then
      raise exception 'produto não encontrado' using errcode = 'P0002';
    end if;
  end if;

  delete from public.precos where produto_id = p_id;
  insert into public.precos (produto_id, supermercado_id, centavos)
  select p_id, e.key, (e.value #>> '{}')::integer
    from jsonb_each(p_precos) as e;
end;
$$;

revoke execute on function public.salvar_produto(text, text, text, text, text, boolean, jsonb, boolean) from public, anon;
grant  execute on function public.salvar_produto(text, text, text, text, text, boolean, jsonb, boolean) to authenticated;
