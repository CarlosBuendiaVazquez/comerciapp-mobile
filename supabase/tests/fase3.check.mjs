// Verifica la migración de Fase 3 en un PostgreSQL embebido (PGlite) que simula Supabase.
// Uso: npm run test.db
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const ruta = new URL('../migrations/20261128000000_fase3_control_stock.sql', import.meta.url);
const migracion = fs.readFileSync(ruta, 'utf8');

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
const P1 = '11111111-1111-4111-8111-111111111111';
const M1 = '22222222-2222-4222-8222-222222222221';
const M2 = '22222222-2222-4222-8222-222222222222';

// Entorno mínimo de Supabase: roles, auth.uid(), storage y publicación realtime
const entornoSupabase = `
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects to authenticated;
grant execute on function storage.foldername(text) to authenticated;
create publication supabase_realtime;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
insert into auth.users values ('${A}', 'a@tienda.mx'), ('${B}', 'b@tienda.mx');
`;

let ok = 0, fallos = 0;
const check = (n, c, extra = '') => { if (c) { ok++; console.log('  ✔', n); } else { fallos++; console.log('  ✘', n, extra); } };

const nuevaBD = async (antes = '') => {
  const db = new PGlite();
  await db.exec(entornoSupabase + antes);
  return db;
};

const helpers = db => {
  const q = async sql => (await db.query(sql)).rows;
  const falla = async sql => { try { await db.query(sql); return false; } catch { return true; } };
  const como = async (rol, uid, fn) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${rol};`);
    try { return await fn(); } finally { await db.exec('reset role;'); }
  };
  return { q, falla, como };
};

/* -------------------- Proyecto nuevo -------------------- */
console.log('\nProyecto nuevo');
{
  const db = await nuevaBD();
  await db.exec(migracion);
  await db.exec(migracion); // idempotente
  check('la migración se puede correr dos veces', true);
  const { q, falla, como } = helpers(db);

  await como('anon', null, async () => {
    check('sin sesión no lee productos', (await falla('select * from productos')) || (await q('select * from productos')).length === 0);
    check('sin sesión no registra movimientos', await falla(`select registrar_movimiento('${M1}', '${P1}', 1)`));
  });

  await como('authenticated', A, async () => {
    const r = await q(`insert into productos (id, nombre, cantidad, stock_minimo, codigo_barras, updated_at)
                       values ('${P1}', 'Coca-Cola 600ml', 10, 5, '7501055300075', '2026-11-28T10:00:00Z') returning usuario_id`);
    check('crea producto con id generado en el celular y usuario automático', r[0].usuario_id === A);
    const dup = await q(`insert into productos (id, nombre) values ('${P1}', 'Duplicado') on conflict (id) do nothing returning id`);
    check('reenviar el mismo alta no duplica (upsert ignore)', dup.length === 0 && (await q('select count(*)::int n from productos'))[0].n === 1);
    check('no puede crear a nombre de otro usuario', await falla(`insert into productos (nombre, usuario_id) values ('X', '${B}')`));
    check('rechaza cantidad negativa', await falla(`insert into productos (nombre, cantidad) values ('X', -1)`));
    check('rechaza nombre vacío', await falla(`insert into productos (nombre) values ('   ')`));
    check('código de barras repetido en su inventario se rechaza', await falla(`insert into productos (nombre, codigo_barras) values ('Otra', '7501055300075')`));

    check('movimiento −1 → 9', (await q(`select registrar_movimiento('${M1}', '${P1}', -1) as c`))[0].c === 9);
    check('reintento del mismo movimiento no descuenta otra vez', (await q(`select registrar_movimiento('${M1}', '${P1}', -1) as c`))[0].c === 9);
    check('otro movimiento +3 se suma → 12', (await q(`select registrar_movimiento('${M2}', '${P1}', 3) as c`))[0].c === 12);
    check('nunca baja de 0', (await q(`select registrar_movimiento(gen_random_uuid(), '${P1}', -500) as c`))[0].c === 0);
    const hist = await q(`select delta, cantidad_resultante from movimientos order by created_at, delta`);
    check('queda historial de movimientos', hist.length === 3);
    const u = (await q(`select updated_at from productos where id='${P1}'`))[0].updated_at.toISOString();
    check('los movimientos no cambian updated_at', u === '2026-11-28T10:00:00.000Z', u);

    // Gana el más reciente
    const viejo = await q(`update productos set nombre='Edición vieja', updated_at='2026-11-28T09:00:00Z'
                           where id='${P1}' and updated_at <= '2026-11-28T09:00:00Z' returning id`);
    check('una edición más antigua que la del servidor se descarta', viejo.length === 0);
    const nuevo = await q(`update productos set nombre='Coca-Cola 600 ml', updated_at='2026-11-28T11:00:00Z'
                           where id='${P1}' and updated_at <= '2026-11-28T11:00:00Z' returning nombre`);
    check('una edición más reciente se aplica', nuevo[0]?.nombre === 'Coca-Cola 600 ml');
    await q(`update productos set stock_minimo = 8 where id='${P1}'`);
    const tocado = (await q(`select updated_at from productos where id='${P1}'`))[0].updated_at;
    check('editar sin mandar updated_at (Postman) pone la hora actual', tocado > new Date('2026-11-28T11:00:00Z'));

    check('sube foto a su carpeta', (await q(`insert into storage.objects (bucket_id, name) values ('fotos-productos', '${A}/${P1}.jpg') returning id`)).length === 1);
    check('no sube foto a la carpeta de otro', await falla(`insert into storage.objects (bucket_id, name) values ('fotos-productos', '${B}/x.jpg')`));
  });

  await como('authenticated', B, async () => {
    check('otro usuario NO ve productos ajenos', (await q('select * from productos')).length === 0);
    check('otro usuario NO puede editar productos ajenos', (await q(`update productos set nombre='Hack' where id='${P1}' returning id`)).length === 0);
    check('otro usuario NO puede borrar productos ajenos', (await q(`delete from productos where id='${P1}' returning id`)).length === 0);
    check('otro usuario NO puede mover stock ajeno', await falla(`select registrar_movimiento(gen_random_uuid(), '${P1}', -1)`));
    check('…y ese intento no deja movimiento guardado', (await q('select * from movimientos')).length === 0);
    check('el mismo código de barras sí se permite en otro negocio', (await q(`insert into productos (nombre, codigo_barras) values ('Coca B', '7501055300075') returning id`)).length === 1);
    check('no ve historial ajeno', (await q('select * from movimientos')).length === 0);
  });

  check('producto ajeno sigue intacto', (await q(`select nombre from productos where id='${P1}'`))[0].nombre === 'Coca-Cola 600 ml');

  await como('authenticated', A, async () => {
    check('borra su producto', (await q(`delete from productos where id='${P1}' returning id`)).length === 1);
    check('borrar un producto borra su historial', (await q('select * from movimientos')).length === 0);
  });

  check('bucket de fotos creado', (await q(`select public from storage.buckets where id='fotos-productos'`))[0]?.public === true);
  check('productos en tiempo real', (await q(`select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='productos'`)).length === 1);
}

/* -------------------- Tabla del prototipo anterior -------------------- */
console.log('\nProyecto con la tabla del prototipo anterior');
{
  const db = await nuevaBD(`
    create table public.productos (id uuid primary key default gen_random_uuid(), nombre text not null, categoria text not null,
      stock int default 0, precio text not null default '$0', created_at timestamptz default now());
    create table public.actividades (id uuid primary key default gen_random_uuid(), titulo text, subtitulo text, tipo text);
    create function public.registrar_actividad_producto() returns trigger language plpgsql as $$
      begin insert into public.actividades (titulo) values (new.stock::text); return new; end $$;
    create trigger tr_producto_actividad after insert or update on public.productos
      for each row execute function public.registrar_actividad_producto();
    insert into public.productos (nombre, categoria, stock) values ('Pan dulce', 'Panadería', 7);
  `);
  const { q, como } = helpers(db);
  await db.exec(migracion);
  const cols = (await q(`select column_name from information_schema.columns where table_name='productos'`)).map(r => r.column_name);
  check('stock se renombra a cantidad (sin perder datos)', cols.includes('cantidad') && !cols.includes('stock') && (await q(`select cantidad from productos`))[0].cantidad === 7);
  check('se quita el trigger viejo que rompería los cambios', (await q(`select 1 from pg_trigger where tgname='tr_producto_actividad'`)).length === 0);
  await como('authenticated', A, async () => {
    check('se puede crear sin categoria ni precio', (await q(`insert into productos (nombre) values ('Leche') returning id`)).length === 1);
  });
  check('los productos viejos sin usuario quedan ocultos (asignarlos o borrarlos)', (await q(`select count(*)::int n from productos where usuario_id is null`))[0].n === 1);
}

console.log(`\n${ok} correctas, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
