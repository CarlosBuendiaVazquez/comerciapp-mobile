-- =====================================================================
-- ComerciApp · Roles, tiendas y estados de producto
-- Requiere haber corrido antes 20261128000000_fase3_control_stock.sql.
-- Ejecutar completo en Supabase → SQL Editor. Es idempotente.
--
-- Roles (tabla perfiles)
--   pendiente   Se registró; espera que el Administrador le asigne rol y tienda. No ve nada.
--   gerente     Encargado de Inventario / Gerente de Tienda: agrega y edita productos
--               de SU tienda y actualiza stock. No pone ni cambia precios.
--   supervisor  Supervisor de Zona: ve todas las tiendas, no edita nada.
--   admin       Administrador General: todo, asigna roles, ve ganancias, cambia precios.
--
-- Estados de producto
--   pendiente_precio  Borrador creado por un gerente. No se vende ni aparece en el inventario.
--   activo            El Administrador puso precio y lo activó.
--
-- Las reglas se cumplen en la base de datos (RLS + triggers): aunque alguien use
-- Postman con su token, un gerente no puede poner precios ni ver costos.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Tiendas
-- ---------------------------------------------------------------------
create table if not exists public.tiendas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (char_length(btrim(nombre)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists tiendas_nombre_unico on public.tiendas (lower(btrim(nombre)));

-- ---------------------------------------------------------------------
-- 2. Perfiles (un perfil por usuario de Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  nombre     text,
  rol        text not null default 'pendiente',
  tienda_id  uuid references public.tiendas (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Adaptar la tabla perfiles del prototipo de octubre (roles admin / empleado)
alter table public.perfiles add column if not exists email text;
alter table public.perfiles add column if not exists nombre text;
alter table public.perfiles add column if not exists tienda_id uuid references public.tiendas (id) on delete set null;
alter table public.perfiles add column if not exists created_at timestamptz not null default now();
alter table public.perfiles drop constraint if exists perfiles_rol_check;
update public.perfiles set rol = 'pendiente' where rol is null or rol not in ('pendiente', 'gerente', 'supervisor', 'admin');
alter table public.perfiles alter column rol set default 'pendiente';
alter table public.perfiles alter column rol set not null;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol in ('pendiente', 'gerente', 'supervisor', 'admin'));
alter table public.perfiles drop constraint if exists perfiles_gerente_con_tienda;
alter table public.perfiles add constraint perfiles_gerente_con_tienda
  check (rol <> 'gerente' or tienda_id is not null) not valid;

-- Cada usuario nuevo recibe un perfil "pendiente"
create or replace function public.crear_perfil_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, email, nombre, rol)
  values (new.id, new.email, new.raw_user_meta_data ->> 'nombre', 'pendiente')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.crear_perfil_nuevo_usuario();

-- Usuarios que ya existían sin perfil
insert into public.perfiles (id, email, rol)
select u.id, u.email, 'pendiente' from auth.users u
where not exists (select 1 from public.perfiles p where p.id = u.id);

-- ---------------------------------------------------------------------
-- 3. Funciones de rol (SECURITY DEFINER: leen perfiles sin pasar por RLS,
--    así las políticas no se llaman a sí mismas en bucle)
-- ---------------------------------------------------------------------
create or replace function public.mi_rol()
returns text language sql stable security definer set search_path = ''
as $$ select rol from public.perfiles where id = (select auth.uid()) $$;

create or replace function public.mi_tienda()
returns uuid language sql stable security definer set search_path = ''
as $$ select tienda_id from public.perfiles where id = (select auth.uid()) $$;

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select rol = 'admin' from public.perfiles where id = (select auth.uid())), false) $$;

revoke all on function public.mi_rol() from public, anon;
revoke all on function public.mi_tienda() from public, anon;
revoke all on function public.es_admin() from public, anon;
grant execute on function public.mi_rol() to authenticated;
grant execute on function public.mi_tienda() to authenticated;
grant execute on function public.es_admin() to authenticated;

-- Nunca dejar el sistema sin Administrador
create or replace function public.perfiles_conservar_un_admin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.rol = 'admin' and (tg_op = 'DELETE' or new.rol <> 'admin')
     and (select count(*) from public.perfiles where rol = 'admin') <= 1 then
    raise exception 'Debe quedar al menos un Administrador General' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists tr_perfiles_un_admin on public.perfiles;
create trigger tr_perfiles_un_admin
  before update or delete on public.perfiles
  for each row execute function public.perfiles_conservar_un_admin();

-- ---------------------------------------------------------------------
-- 4. Productos: tienda, categoría, precio y estado
-- ---------------------------------------------------------------------
alter table public.productos add column if not exists tienda_id uuid references public.tiendas (id) on delete cascade;
alter table public.productos add column if not exists categoria text;
alter table public.productos add column if not exists precio_venta numeric(10,2);
alter table public.productos add column if not exists estado text not null default 'pendiente_precio';
alter table public.productos alter column usuario_id drop not null; -- ahora indica quién lo creó

-- Productos sin tienda (de la fase anterior) → "Tienda principal"
do $$
declare v_tienda uuid;
begin
  if exists (select 1 from public.productos where tienda_id is null) then
    select id into v_tienda from public.tiendas where lower(nombre) = 'tienda principal';
    if v_tienda is null then
      insert into public.tiendas (nombre) values ('Tienda principal') returning id into v_tienda;
    end if;
    update public.productos set tienda_id = v_tienda where tienda_id is null;
  end if;
end $$;
alter table public.productos alter column tienda_id set not null;

alter table public.productos drop constraint if exists productos_estado_valido;
alter table public.productos add constraint productos_estado_valido
  check (estado in ('pendiente_precio', 'activo'));
alter table public.productos drop constraint if exists productos_activo_con_precio;
alter table public.productos add constraint productos_activo_con_precio
  check (estado <> 'activo' or (precio_venta is not null and precio_venta > 0));
alter table public.productos drop constraint if exists productos_precio_valido;
alter table public.productos add constraint productos_precio_valido
  check (precio_venta is null or precio_venta >= 0);

-- El código de barras ahora es único dentro de cada tienda
drop index if exists public.productos_codigo_unico;
create unique index if not exists productos_codigo_tienda_unico
  on public.productos (tienda_id, codigo_barras) where codigo_barras is not null;
create index if not exists productos_tienda_idx on public.productos (tienda_id, estado, nombre);

-- updated_at también cambia con categoría, precio y estado
create or replace function public.productos_tocar_updated_at()
returns trigger language plpgsql
as $$
begin
  if new.updated_at is not distinct from old.updated_at
     and (new.nombre, new.codigo_barras, new.stock_minimo, new.foto_url, new.categoria, new.precio_venta, new.estado)
         is distinct from (old.nombre, old.codigo_barras, old.stock_minimo, old.foto_url, old.categoria, old.precio_venta, old.estado) then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- Reglas de negocio que RLS (por filas) no puede expresar por columnas
create or replace function public.productos_reglas_por_rol()
returns trigger language plpgsql
as $$
declare v_rol text;
begin
  -- SQL Editor / service_role (sin usuario): sin restricciones
  if (select auth.uid()) is null then return new; end if;
  v_rol := public.mi_rol();

  if tg_op = 'INSERT' then
    if v_rol = 'gerente' then
      new.tienda_id := coalesce(new.tienda_id, public.mi_tienda());
    end if;
    if v_rol is distinct from 'admin' then
      -- El gerente crea en borrador: sin precio y sin vender
      new.precio_venta := null;
      new.estado := 'pendiente_precio';
    end if;
    new.usuario_id := (select auth.uid());
    return new;
  end if;

  if v_rol is distinct from 'admin' then
    if new.precio_venta is distinct from old.precio_venta or new.estado is distinct from old.estado then
      raise exception 'Solo el Administrador General puede poner precios o activar productos' using errcode = '42501';
    end if;
    if new.tienda_id is distinct from old.tienda_id then
      raise exception 'Solo el Administrador General puede mover productos de tienda' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tr_productos_reglas_por_rol on public.productos;
create trigger tr_productos_reglas_por_rol
  before insert or update on public.productos
  for each row execute function public.productos_reglas_por_rol();

-- ---------------------------------------------------------------------
-- 5. Costos: tabla aparte, solo para el Administrador (ganancias)
-- ---------------------------------------------------------------------
create table if not exists public.producto_costos (
  producto_id  uuid primary key references public.productos (id) on delete cascade,
  precio_costo numeric(10,2) not null check (precio_costo >= 0),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. Movimientos: solo admin y gerente mueven stock
-- ---------------------------------------------------------------------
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
  if public.mi_rol() is null or public.mi_rol() not in ('admin', 'gerente') then
    raise exception 'Tu rol no permite actualizar el stock' using errcode = '42501';
  end if;

  insert into public.movimientos (id, producto_id, delta, realizado_en)
  values (p_id, p_producto_id, p_delta, coalesce(p_realizado_en, now()))
  on conflict (id) do nothing;

  if not found then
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

-- ---------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------
alter table public.tiendas         enable row level security;
alter table public.perfiles        enable row level security;
alter table public.productos       enable row level security;
alter table public.movimientos     enable row level security;
alter table public.producto_costos enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('tiendas', 'perfiles', 'productos', 'movimientos', 'producto_costos')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- tiendas
create policy tiendas_select on public.tiendas for select to authenticated
  using ((select public.mi_rol()) in ('admin', 'supervisor') or id = (select public.mi_tienda()));
create policy tiendas_admin_insert on public.tiendas for insert to authenticated
  with check ((select public.es_admin()));
create policy tiendas_admin_update on public.tiendas for update to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));
create policy tiendas_admin_delete on public.tiendas for delete to authenticated
  using ((select public.es_admin()));

-- perfiles: cada quien ve el suyo; el admin ve y edita todos
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select public.es_admin()));
create policy perfiles_admin_update on public.perfiles for update to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

-- productos
create policy productos_select on public.productos for select to authenticated
  using (
    (select public.mi_rol()) in ('admin', 'supervisor')
    or ((select public.mi_rol()) = 'gerente' and tienda_id = (select public.mi_tienda()))
  );
create policy productos_insert on public.productos for insert to authenticated
  with check (
    (select public.es_admin())
    or ((select public.mi_rol()) = 'gerente' and tienda_id = (select public.mi_tienda()))
  );
create policy productos_update on public.productos for update to authenticated
  using (
    (select public.es_admin())
    or ((select public.mi_rol()) = 'gerente' and tienda_id = (select public.mi_tienda()))
  )
  with check (
    (select public.es_admin())
    or ((select public.mi_rol()) = 'gerente' and tienda_id = (select public.mi_tienda()))
  );
create policy productos_delete_admin on public.productos for delete to authenticated
  using ((select public.es_admin()));

-- movimientos: se ven si se ve el producto; los registra admin o gerente
create policy movimientos_select on public.movimientos for select to authenticated
  using (exists (select 1 from public.productos p where p.id = producto_id));
create policy movimientos_insert on public.movimientos for insert to authenticated
  with check (usuario_id = (select auth.uid()) and (select public.mi_rol()) in ('admin', 'gerente'));
create policy movimientos_update on public.movimientos for update to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

-- costos: solo admin
create policy costos_admin on public.producto_costos for all to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

-- ---------------------------------------------------------------------
-- 8. Fotos: carpeta por tienda  fotos-productos/<tienda_id>/<archivo>.jpg
-- ---------------------------------------------------------------------
drop policy if exists fotos_select_propias on storage.objects;
drop policy if exists fotos_insert_propias on storage.objects;
drop policy if exists fotos_update_propias on storage.objects;
drop policy if exists fotos_delete_propias on storage.objects;
drop policy if exists fotos_select_tienda on storage.objects;
drop policy if exists fotos_insert_tienda on storage.objects;
drop policy if exists fotos_update_tienda on storage.objects;
drop policy if exists fotos_delete_tienda on storage.objects;

create policy fotos_select_tienda on storage.objects for select to authenticated
  using (bucket_id = 'fotos-productos' and (select public.mi_rol()) in ('admin', 'supervisor', 'gerente'));
create policy fotos_insert_tienda on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-productos' and (
    (select public.es_admin()) or (storage.foldername(name))[1] = (select public.mi_tienda())::text));
create policy fotos_update_tienda on storage.objects for update to authenticated
  using (bucket_id = 'fotos-productos' and (
    (select public.es_admin()) or (storage.foldername(name))[1] = (select public.mi_tienda())::text));
create policy fotos_delete_tienda on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-productos' and (select public.es_admin()));

-- ---------------------------------------------------------------------
-- 9. Tiempo real: el admin ve al instante registros nuevos y pendientes
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'perfiles') then
    alter publication supabase_realtime add table public.perfiles;
  end if;
end $$;

commit;

-- ---------------------------------------------------------------------
-- Después de correrla: nombra al primer Administrador General (cambia el correo)
--   update public.perfiles set rol = 'admin' where email = 'admin@tu-negocio.com';
-- ---------------------------------------------------------------------
