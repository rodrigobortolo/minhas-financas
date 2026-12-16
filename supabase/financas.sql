-- Tabela das finanças e regras de segurança.
-- No Supabase: SQL Editor → cole tudo → Run.
-- Aqui não precisa de e-mail: cada conta só vê e altera as próprias linhas (coluna dono).
-- Mesmo assim, desligue o cadastro de contas novas (veja o README), para ninguém criar uma conta no seu projeto.

create table if not exists public.financas (
  id            text primary key,                         -- ex.: l-m4k2x9-ab12 (lançamento), c-... (conta)
  dono          uuid not null default auth.uid()          -- quem é o dono da linha
                references auth.users (id) on delete cascade,
  tipo          text not null,                            -- conta, cartao, categoria, lanc, recorrente, orcamento, meta, invest, perfil
  perfil        text not null default 'p1',               -- de qual perfil é (Controle Novo = p1, Controle Real…)
  d             jsonb not null,                           -- os dados: descrição, valor, data, categoria...
  atualizado_em timestamptz not null default now()
);

-- Quem já tinha criado a tabela antes dos perfis (v1.6): acrescenta a coluna. Pode rodar de novo sem problema.
alter table public.financas add column if not exists perfil text not null default 'p1';

create index if not exists financas_dono on public.financas (dono);
create index if not exists financas_perfil on public.financas (dono, perfil);

alter table public.financas enable row level security;

-- Cada conta só enxerga e mexe nas próprias linhas. Quem não entrou não vê nada.
drop policy if exists "so o dono" on public.financas;
create policy "so o dono" on public.financas
  for all to authenticated
  using      (dono = auth.uid())
  with check (dono = auth.uid());

-- Permissões da tabela (projetos novos do Supabase não liberam sozinhos).
-- Repare que "anon" (quem não entrou) não recebe nada.
grant select, insert, update, delete on public.financas to authenticated;
