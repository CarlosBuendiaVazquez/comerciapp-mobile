-- =====================================================================
-- ComerciApp · Fase 3 · Control de stock offline-first
--
-- Ejecutar completo en Supabase → SQL Editor. Es idempotente: se puede
-- volver a correr sin romper nada.
--
-- Modelo de datos
--   productos    → inventario de cada usuario (cada cuenta = un negocio)
--   movimientos  → historial de entradas/salidas de piezas (+3, −1…)
--   storage      → bucket "fotos-productos" para las fotos
--
-- Decisiones para que el modo offline sincronice sin perder datos
--   • El id de cada producto lo genera la app (UUID), así un producto
--     creado sin internet ya tiene su id antes de llegar al servidor.
--   • La cantidad NO se sobrescribe: se mandan movimientos (+/−) con la
--     función registrar_movimiento(). Si dos celulares venden sin
--     internet, las ventas se suman en vez de pisarse.
--   • Cada movimiento lleva un id propio: si la app reintenta el envío,
--     el servidor lo ignora (no se descuenta dos veces).
--   • Nombre, código, mínimo y foto usan "gana el cambio más reciente"
--     comparando updated_at (la hora en que se hizo el cambio).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Limpieza de la versión anterior (asistencia, dashboard, roles)
-- ---------------------------------------------------------------------
drop trigger if exists tr_producto_actividad on public.productos;
drop function if exists public.registrar_actividad_producto();
drop function if exists public.ajustar_stock(text, integer);

-- ---------------------------------------------------------------------
-- 1. Tabla productos
-- ---------------------------------------------------------------------
create table if not exists public.productos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  codigo_barras text,
  nombre        text not null,
  cantidad      integer not null default 0,
  stock_minimo  integer not null default 5,
  foto_url      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Si ya existía la tabla del prototipo anterior, se adapta sin borrar datos
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'productos' and column_name = 'stock')
     and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'productos' and column_name = 'cantidad') then
    alter table public.productos rename column stock to cantidad;
  end if;
end $$;

alter table public.productos add column if not exists usuario_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.productos add column if not exists codigo_barras text;
alter table public.productos add column if not exists cantidad integer not null default 0;
alter table public.productos add column if not exists stock_minimo integer not null default 5;
alter table public.productos add column if not exists foto_url text;
alter table public.productos add column if not exists created_at timestamptz not null default now();
alter table public.productos add column if not exists updated_at timestamptz not null default now();
alter table public.productos alter column usuario_id set default auth.uid();

-- Columnas viejas que ya no usa la app (categoria, precio…) dejan de ser obligatorias
do $$
declare c record;
begin
  for c in
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'productos' and is_nullable = 'NO'
      and column_name not in ('id', 'usuario_id', 'nombre', 'cantidad', 'stock_minimo', 'created_at', 'updated_at')
  loop
    execute format('alter table public.productos alter column %I drop not null', c.column_name);
  end loop;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'productos_cantidades_validas') then
    alter table public.productos add constraint productos_cantidades_validas
      check (cantidad >= 0 and stock_minimo >= 0) not valid;  -- no falla por datos viejos
  end if;
  if not exists (select 1 from pg_constraint where conname = 'productos_nombre_valido') then
    alter table public.productos add constraint productos_nombre_valido
      check (char_length(btrim(nombre)) between 1 and 80) not valid;
  end if;
end $$;

create index if not exists productos_usuario_idx on public.productos (usuario_id, nombre);
-- Un mismo código de barras no se repite dentro del inventario de un usuario
create unique index if not exists productos_codigo_unico
  on public.productos (usuario_id, codigo_barras) where codigo_barras is not null;

-- Si se edita sin mandar updated_at (p. ej. desde Postman), se pone la hora actual.
-- Los movimientos de cantidad NO cambian updated_at (no compiten con las ediciones).
create or replace function public.productos_tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at is not distinct from old.updated_at
     and (new.nombre, new.codigo_barras, new.stock_minimo, new.foto_url)
         is distinct from (old.nombre, old.codigo_barras, old.stock_minimo, old.foto_url) then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists tr_productos_updated_at on public.productos;
create trigger tr_productos_updated_at
  before update on public.productos
  for each row execute function public.productos_tocar_updated_at();

-- ---------------------------------------------------------------------
-- 2. Movimientos de stock (historial + sincronización segura)
-- ---------------------------------------------------------------------
create table if not exists public.movimientos (
  id                  uuid primary key,                       -- lo genera la app
  producto_id         uuid not null references public.productos (id) on delete cascade,
  usuario_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  delta               integer not null check (delta <> 0 and abs(delta) <= 10000),
  cantidad_resultante integer,
  realizado_en        timestamptz not null default now(),     -- hora en el celular
  created_at          timestamptz not null default now()      -- hora en que llegó al servidor
);

create index if not exists movimientos_producto_idx on public.movimientos (producto_id, realizado_en desc);

-- Aplica un movimiento una sola vez y devuelve la cantidad resultante.
-- SECURITY INVOKER: corre con los permisos del usuario, así RLS impide tocar productos ajenos.
create or replace function public.registrar_movimiento(
  p_id uuid,
  p_producto_id uuid,
  p_delta integer,
  p_realizado_en timestamptz default now()
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cantidad integer;
begin
  insert into public.movimientos (id, producto_id, delta, realizado_en)
  values (p_id, p_producto_id, p_delta, coalesce(p_realizado_en, now()))
  on conflict (id) do nothing;

  if not found then
    -- Ya se había aplicado (reintento): solo se informa la cantidad actual
    select cantidad into v_cantidad from public.productos where id = p_producto_id;
    return v_cantidad;
  end if;

  update public.productos
     set cantidad = greatest(0, cantidad + p_delta)
   where id = p_producto_id
  returning cantidad into v_cantidad;

  if not found then
    raise exception 'Producto no encontrado' using errcode = 'P0002';
  end if;

  update public.movimientos set cantidad_resultante = v_cantidad where id = p_id;
  return v_cantidad;
end;
$$;

revoke all on function public.registrar_movimiento(uuid, uuid, integer, timestamptz) from public, anon;
grant execute on function public.registrar_movimiento(uuid, uuid, integer, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Row Level Security: cada usuario solo ve y modifica lo suyo
-- ---------------------------------------------------------------------
alter table public.productos   enable row level security;
alter table public.movimientos enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('productos', 'movimientos')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy productos_select_propios on public.productos
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy productos_insert_propios on public.productos
  for insert to authenticated with check (usuario_id = (select auth.uid()));
create policy productos_update_propios on public.productos
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));
create policy productos_delete_propios on public.productos
  for delete to authenticated using (usuario_id = (select auth.uid()));

create policy movimientos_select_propios on public.movimientos
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy movimientos_insert_propios on public.movimientos
  for insert to authenticated with check (usuario_id = (select auth.uid()));
create policy movimientos_update_propios on public.movimientos
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 4. Storage: fotos de productos (carpeta por usuario)
--    Ruta: fotos-productos/<usuario_id>/<producto_id>-<fecha>.jpg
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('fotos-productos', 'fotos-productos', true)
on conflict (id) do nothing;

drop policy if exists fotos_select_propias on storage.objects;
drop policy if exists fotos_insert_propias on storage.objects;
drop policy if exists fotos_update_propias on storage.objects;
drop policy if exists fotos_delete_propias on storage.objects;

create policy fotos_select_propias on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-productos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fotos_insert_propias on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fotos-productos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fotos_update_propias on storage.objects
  for update to authenticated
  using (bucket_id = 'fotos-productos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fotos_delete_propias on storage.objects
  for delete to authenticated
  using (bucket_id = 'fotos-productos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- 5. Tiempo real (los cambios de otro dispositivo llegan al instante)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'productos'
  ) then
    alter publication supabase_realtime add table public.productos;
  end if;
end $$;

commit;
