#!/usr/bin/env bash
# Prova de isolamento entre usuários (RLS) da tabela estado_app, num Postgres LOCAL e descartável (só socket Unix, em /tmp).
# Nunca toca no Supabase de produção. O Supabase real traz o esquema `auth`; aqui ele é simulado com o mínimo (auth.users e auth.uid()).
# Uso: scripts/testar-rls.sh   (precisa do Postgres 16 instalado; se rodar como root, usa o usuário "postgres" ou "nobody")
set -euo pipefail
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
DIR=$(mktemp -d /tmp/buda-rls.XXXXXX)
chmod 755 "$DIR"
COMO=""
if [ "$(id -u)" = "0" ]; then
  USUARIO=postgres; id postgres >/dev/null 2>&1 || USUARIO=nobody
  chown "$USUARIO" "$DIR"; COMO="runuser -u $USUARIO --"
fi
$COMO "$BIN/initdb" -D "$DIR/dados" -A trust -U admin >/dev/null
$COMO "$BIN/pg_ctl" -D "$DIR/dados" -o "-c listen_addresses='' -c unix_socket_directories=$DIR" -l "$DIR/log" -w start >/dev/null
trap '$COMO "$BIN/pg_ctl" -D "$DIR/dados" -m immediate stop >/dev/null 2>&1; rm -rf "$DIR"' EXIT
PSQL="$COMO $BIN/psql -h $DIR -U admin -d postgres -v ON_ERROR_STOP=1 -q -X"
$PSQL <<'SQL'
create role authenticated nologin;
create role anon nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
SQL
cat "$RAIZ"/supabase/migrations/*.sql | $PSQL
$PSQL <<'SQL'
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
create temp table resultado(teste text, ok boolean);
grant all on resultado to authenticated, anon;
-- A grava o dele
set role authenticated; select set_config('request.jwt.claim.sub', :'A', false) \g /dev/null
insert into public.estado_app (user_id, dados) values (:'A', '{"dono":"A"}');
-- A não lê nem altera o de B, nem cria em nome de B
reset role;
insert into public.estado_app (user_id, dados) values (:'B', '{"dono":"B"}');
set role authenticated; select set_config('request.jwt.claim.sub', :'A', false) \g /dev/null
insert into resultado select 'A lê só o próprio', count(*) = 1 and bool_and(user_id = :'A'::uuid) from public.estado_app;
with u as (update public.estado_app set dados = '{"dono":"A-invadiu"}' where user_id = :'B' returning 1)
insert into resultado select 'A não altera o de B', count(*) = 0 from u;
do $$ begin
  begin insert into public.estado_app (user_id, dados) values ('00000000-0000-0000-0000-00000000000c', '{}'); insert into resultado values ('A não cria em nome de outro usuário (política)', false);
  exception when others then insert into resultado values ('A não cria em nome de outro usuário (política)', true); end;
end $$;
do $$ begin
  begin update public.estado_app set user_id = '00000000-0000-0000-0000-00000000000b' where user_id = '00000000-0000-0000-0000-00000000000a'; insert into resultado values ('A não transfere o próprio registro para B', false);
  exception when others then insert into resultado values ('A não transfere o próprio registro para B', true); end;
end $$;
do $$ begin
  begin delete from public.estado_app; insert into resultado select 'ninguém apaga pela API (sem grant de delete)', false;
  exception when insufficient_privilege then insert into resultado values ('ninguém apaga pela API (sem grant de delete)', true); end;
end $$;
-- B continua com o dado intacto e sem sessão ninguém lê
select set_config('request.jwt.claim.sub', :'B', false) \g /dev/null
insert into resultado select 'B lê só o próprio e intacto', count(*) = 1 and bool_and(dados->>'dono' = 'B') from public.estado_app;
reset role; set role anon;
do $$ begin
  begin perform 1 from public.estado_app; insert into resultado values ('anônimo não lê', false);
  exception when insufficient_privilege then insert into resultado values ('anônimo não lê', true); end;
end $$;
reset role;
select teste, case when ok then 'PASS' else 'FAIL' end as status from resultado order by 1;
select case when bool_and(ok) then 'TODOS PASSARAM' else 'HÁ FALHAS' end from resultado;
SQL
