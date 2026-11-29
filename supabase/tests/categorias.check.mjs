// Verifica las categorías cerradas en PostgreSQL embebido (PGlite).
// Uso: npm run test.db
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const leer = f => fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
const MIGRACIONES = ['20261128000000_fase3_control_stock.sql', '20261129000000_roles_tiendas.sql', '20261129130000_categorias.sql'];

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const GER = '00000000-0000-0000-0000-0000000000a2';

let ok = 0, fallos = 0;
const check = (n, c, extra = '') => { if (c) { ok++; console.log('  ✔', n); } else { fallos++; console.log('  ✘', n, extra); } };

const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant execute on function storage.foldername(text) to authenticated;
create publication supabase_realtime;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
`);

console.log('\nCategorías cerradas');
// Un producto de antes con una categoría que ya no está en la lista
await db.exec(MIGRACIONES.slice(0, 2).map(leer).join('\n'));
await db.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'a@x.mx'), ('${GER}', 'g@x.mx');
  update perfiles set rol = 'admin' where id = '${ADMIN}';
  insert into tiendas (id, nombre) values ('11111111-1111-4111-8111-111111111111', 'Centro');
  update perfiles set rol = 'gerente', tienda_id = '11111111-1111-4111-8111-111111111111' where id = '${GER}';
  insert into productos (id, nombre, tienda_id, categoria, cantidad)
  values ('22222222-2222-4222-8222-222222222222', 'Producto viejo', '11111111-1111-4111-8111-111111111111', 'Refrescos', 5);`);
await db.exec(leer(MIGRACIONES[2]));
await db.exec(leer(MIGRACIONES[2])); // idempotente
check('la migración se puede correr dos veces', true);

const q = async sql => (await db.query(sql)).rows;
const falla = async sql => { try { await db.query(sql); return false; } catch { return true; } };
const como = async (uid, fn) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
};
const VIEJO = '22222222-2222-4222-8222-222222222222';

await como(GER, async () => {
  check('acepta una categoría de la lista', (await q(`insert into productos (nombre, categoria) values ('Coca', 'Bebidas') returning id`)).length === 1);
  check('acepta sin categoría', (await q(`insert into productos (nombre) values ('Sin categoría') returning id`)).length === 1);
  check('rechaza una categoría inventada (p. ej. desde Postman)', await falla(`insert into productos (nombre, categoria) values ('X', 'Inventada')`));
  check('distingue acentos: "Lacteos y refrigerados" no es válida', await falla(`insert into productos (nombre, categoria) values ('X', 'Lacteos y refrigerados')`));
  check('el producto viejo con "Refrescos" conserva su categoría…', (await q(`select categoria from productos where id = '${VIEJO}'`))[0].categoria === 'Refrescos');
  check('…y puede mover su stock', (await q(`select registrar_movimiento(gen_random_uuid(), '${VIEJO}', -1) as c`))[0].c === 4);
  check('…y editar otros datos sin tocar la categoría', (await q(`update productos set nombre = 'Producto viejo 2', categoria = categoria where id = '${VIEJO}' returning id`)).length === 1);
  check('…pero no cambiarla a una inválida', await falla(`update productos set categoria = 'Otra' where id = '${VIEJO}'`));
  check('…y sí a una de la lista', (await q(`update productos set categoria = 'Bebidas' where id = '${VIEJO}' returning categoria`))[0].categoria === 'Bebidas');
});

console.log(`\n${ok} correctas, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
