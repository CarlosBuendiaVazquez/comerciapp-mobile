// Verifica roles, tiendas y estados (fase3 + roles_tiendas) en PostgreSQL embebido (PGlite).
// Uso: npm run test.db
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const leer = f => fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
const FASE3 = leer('20261128000000_fase3_control_stock.sql');
const ROLES = leer('20261129000000_roles_tiendas.sql');

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const GER_A = '00000000-0000-0000-0000-0000000000a2';
const GER_B = '00000000-0000-0000-0000-0000000000b2';
const SUP = '00000000-0000-0000-0000-0000000000c3';
const PEND = '00000000-0000-0000-0000-0000000000d4';

const entorno = `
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
grant all on storage.objects to authenticated;
grant execute on function storage.foldername(text) to authenticated;
create publication supabase_realtime;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
`;

let ok = 0, fallos = 0;
const check = (n, c, extra = '') => { if (c) { ok++; console.log('  ✔', n); } else { fallos++; console.log('  ✘', n, extra); } };

const herramientas = db => {
  const q = async sql => (await db.query(sql)).rows;
  const falla = async sql => { try { await db.query(sql); return false; } catch { return true; } };
  const error = async sql => { try { await db.query(sql); return null; } catch (e) { return e.message; } };
  const como = async (uid, fn) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
    try { return await fn(); } finally { await db.exec('reset role;'); }
  };
  return { q, falla, error, como };
};

/* ===================== Proyecto nuevo ===================== */
console.log('\nProyecto nuevo (fase3 + roles)');
{
  const db = new PGlite();
  await db.exec(entorno);
  await db.exec(FASE3);
  await db.exec(ROLES);
  await db.exec(ROLES); // idempotente
  check('las migraciones se pueden correr dos veces', true);
  const { q, falla, error, como } = herramientas(db);

  // Usuarios: el trigger crea su perfil "pendiente"
  await db.exec(`insert into auth.users (id, email) values
    ('${ADMIN}','admin@x.mx'), ('${GER_A}','ger.a@x.mx'), ('${GER_B}','ger.b@x.mx'), ('${SUP}','sup@x.mx'), ('${PEND}','nuevo@x.mx')`);
  check('cada usuario nuevo queda como "pendiente"',
    (await q(`select count(*)::int n from perfiles where rol = 'pendiente'`))[0].n === 5);

  // El primer admin se nombra desde el SQL Editor
  await db.exec(`update perfiles set rol = 'admin' where id = '${ADMIN}'`);

  let TA, TB;
  await como(ADMIN, async () => {
    TA = (await q(`insert into tiendas (nombre) values ('Centro') returning id`))[0].id;
    TB = (await q(`insert into tiendas (nombre) values ('Playa') returning id`))[0].id;
    check('admin crea tiendas', !!TA && !!TB);
    check('nombre de tienda repetido se rechaza', await falla(`insert into tiendas (nombre) values ('centro')`));
    check('admin ve todos los perfiles', (await q('select * from perfiles')).length === 5);
    check('gerente sin tienda se rechaza', await falla(`update perfiles set rol = 'gerente' where id = '${GER_A}'`));
    await q(`update perfiles set rol = 'gerente', tienda_id = '${TA}' where id = '${GER_A}'`);
    await q(`update perfiles set rol = 'gerente', tienda_id = '${TB}' where id = '${GER_B}'`);
    await q(`update perfiles set rol = 'supervisor' where id = '${SUP}'`);
    check('admin asigna roles y tiendas', (await q(`select count(*)::int n from perfiles where rol <> 'pendiente'`))[0].n === 4);
    check('no se puede quitar al único admin', await falla(`update perfiles set rol = 'supervisor' where id = '${ADMIN}'`));
  });

  // Pendiente: no ve ni hace nada
  await como(PEND, async () => {
    check('pendiente solo ve su propio perfil', (await q('select rol from perfiles')).map(r => r.rol).join() === 'pendiente');
    check('pendiente no ve tiendas', (await q('select * from tiendas')).length === 0);
    check('pendiente no puede crear productos', await falla(`insert into productos (nombre, tienda_id) values ('X', '${TA}')`));
    check('pendiente no se puede auto-ascender', (await q(`update perfiles set rol = 'admin' where id = '${PEND}' returning id`)).length === 0);
  });

  // Gerente de la tienda A
  let P1;
  await como(GER_A, async () => {
    const r = await q(`insert into productos (nombre, categoria, cantidad, stock_minimo, precio_venta, estado)
                       values ('Coca-Cola 600ml', 'Bebidas', 12, 5, 18.50, 'activo')
                       returning id, tienda_id, precio_venta, estado, usuario_id`);
    P1 = r[0].id;
    check('gerente crea en su tienda aunque no la mande', r[0].tienda_id === TA);
    check('…y queda en borrador: sin precio y "pendiente_precio" aunque intente activarlo',
      r[0].precio_venta === null && r[0].estado === 'pendiente_precio', JSON.stringify(r[0]));
    check('…y queda registrado quién lo creó', r[0].usuario_id === GER_A);
    check('gerente NO crea en otra tienda', await falla(`insert into productos (nombre, tienda_id) values ('X', '${TB}')`));
    check('gerente edita nombre y categoría', (await q(`update productos set nombre = 'Coca 600', categoria = 'Refrescos' where id = '${P1}' returning id`)).length === 1);
    const e1 = await error(`update productos set precio_venta = 20 where id = '${P1}'`);
    check('gerente NO puede poner precio', /Administrador/.test(e1 ?? ''), e1);
    check('gerente NO puede activar', /Administrador/.test((await error(`update productos set estado = 'activo' where id = '${P1}'`)) ?? ''));
    check('gerente NO puede mover de tienda', await falla(`update productos set tienda_id = '${TB}' where id = '${P1}'`));
    check('gerente actualiza stock (−1 → 11)', (await q(`select registrar_movimiento(gen_random_uuid(), '${P1}', -1) as c`))[0].c === 11);
    check('gerente NO puede eliminar', (await q(`delete from productos where id = '${P1}' returning id`)).length === 0);
    check('gerente NO ve costos', (await q('select * from producto_costos')).length === 0);
    check('gerente NO puede guardar costos', await falla(`insert into producto_costos values ('${P1}', 10)`));
    check('gerente solo ve su tienda', (await q('select nombre from tiendas')).map(r => r.nombre).join() === 'Centro');
    check('gerente sube fotos a la carpeta de su tienda', (await q(`insert into storage.objects (bucket_id, name) values ('fotos-productos', '${TA}/f.jpg') returning id`)).length === 1);
    check('gerente NO sube fotos a otra tienda', await falla(`insert into storage.objects (bucket_id, name) values ('fotos-productos', '${TB}/f.jpg')`));
  });

  let P2;
  await como(GER_B, async () => {
    P2 = (await q(`insert into productos (nombre, codigo_barras, cantidad) values ('Coca-Cola 600ml', '7501055300075', 3) returning id`))[0].id;
    check('mismo código de barras permitido en otra tienda', !!P2);
    check('código repetido en la misma tienda se rechaza', await falla(`insert into productos (nombre, codigo_barras) values ('Otra', '7501055300075')`));
    check('gerente B NO ve productos de la tienda A', (await q(`select * from productos where id = '${P1}'`)).length === 0);
    check('gerente B NO mueve stock de la tienda A', await falla(`select registrar_movimiento(gen_random_uuid(), '${P1}', -1)`));
  });

  // Supervisor
  await como(SUP, async () => {
    check('supervisor ve productos de todas las tiendas', (await q('select * from productos')).length === 2);
    check('supervisor ve todas las tiendas', (await q('select * from tiendas')).length === 2);
    check('supervisor NO edita productos', (await q(`update productos set nombre = 'X' returning id`)).length === 0);
    check('supervisor NO crea productos', await falla(`insert into productos (nombre, tienda_id) values ('X', '${TA}')`));
    const e = await error(`select registrar_movimiento(gen_random_uuid(), '${P1}', -1)`);
    check('supervisor NO mueve stock', /rol no permite/.test(e ?? ''), e);
    check('supervisor NO ve costos', (await q('select * from producto_costos')).length === 0);
    check('supervisor NO borra', (await q('delete from productos returning id')).length === 0);
    check('supervisor ve el historial de movimientos', (await q('select * from movimientos')).length === 1);
  });

  // Admin: precios, activación y ganancias
  await como(ADMIN, async () => {
    check('activar sin precio se rechaza', await falla(`update productos set estado = 'activo' where id = '${P1}'`));
    const a = await q(`update productos set precio_venta = 18.50, estado = 'activo' where id = '${P1}' returning estado, precio_venta`);
    check('admin pone precio y activa', a[0].estado === 'activo' && Number(a[0].precio_venta) === 18.5);
    await q(`insert into producto_costos (producto_id, precio_costo) values ('${P1}', 12.00)
             on conflict (producto_id) do update set precio_costo = excluded.precio_costo`);
    const g = await q(`select sum((p.precio_venta - c.precio_costo) * p.cantidad)::numeric(10,2) as margen
                       from productos p join producto_costos c on c.producto_id = p.id where p.estado = 'activo'`);
    check('admin calcula el margen del inventario ((18.50 − 12) × 11 = 71.50)', Number(g[0].margen) === 71.5, g[0].margen);
    check('admin crea producto ya activo con precio', (await q(`insert into productos (nombre, tienda_id, precio_venta, estado) values ('Agua', '${TB}', 10, 'activo') returning estado`))[0].estado === 'activo');
    check('admin mueve stock en cualquier tienda', (await q(`select registrar_movimiento(gen_random_uuid(), '${P2}', 2) as c`))[0].c === 5);
    check('admin elimina productos', (await q(`delete from productos where id = '${P2}' returning id`)).length === 1);
  });

  await como(GER_A, async () => {
    check('el gerente ve el precio que puso el admin', Number((await q(`select precio_venta from productos where id = '${P1}'`))[0].precio_venta) === 18.5);
    check('el gerente no puede cambiarlo', await falla(`update productos set precio_venta = 1 where id = '${P1}'`));
  });

  await como(null, async () => {
    check('sin sesión no se ve nada', (await falla('select * from productos')) || (await q('select * from productos')).length === 0);
  });
}

/* ===================== Datos de octubre y de la fase 3 ===================== */
console.log('\nProyecto con datos anteriores');
{
  const db = new PGlite();
  await db.exec(entorno + `
    insert into auth.users (id, email) values ('${ADMIN}','admin@x.mx'), ('${GER_A}','emp@x.mx');
    create table public.perfiles (id uuid primary key, email text, rol text, nombre text);
    alter table public.perfiles add constraint perfiles_rol_check check (rol in ('admin','empleado'));
    insert into public.perfiles values ('${ADMIN}','admin@x.mx','admin',null), ('${GER_A}','emp@x.mx','empleado',null);
  `);
  await db.exec(FASE3);
  await db.exec(`insert into productos (nombre, cantidad, usuario_id) values ('Pan dulce', 7, '${ADMIN}')`);
  await db.exec(ROLES);
  const { q } = herramientas(db);
  check('el rol "empleado" de octubre pasa a "pendiente"', (await q(`select rol from perfiles where id='${GER_A}'`))[0].rol === 'pendiente');
  check('el admin de octubre sigue siendo admin', (await q(`select rol from perfiles where id='${ADMIN}'`))[0].rol === 'admin');
  const p = (await q(`select p.estado, p.cantidad, t.nombre from productos p join tiendas t on t.id = p.tienda_id`))[0];
  check('productos previos pasan a "Tienda principal" en borrador, sin perder stock',
    p.nombre === 'Tienda principal' && p.estado === 'pendiente_precio' && p.cantidad === 7, JSON.stringify(p));
}

console.log(`\n${ok} correctas, ${fallos} fallidas`);
process.exit(fallos ? 1 : 0);
