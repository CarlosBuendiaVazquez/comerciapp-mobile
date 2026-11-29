-- =====================================================================
-- ComerciApp · Categorías cerradas
-- Requiere 20261128000000_fase3_control_stock.sql y 20261129000000_roles_tiendas.sql.
-- Ejecutar completo en Supabase → SQL Editor. Es idempotente.
--
-- La lista debe coincidir con CATEGORIAS_PRODUCTO en src/models/producto.ts
-- (una prueba automática lo comprueba).
--
-- Se usa un trigger y no un CHECK porque un CHECK se revisa en CADA actualización
-- de la fila: un producto viejo con otra categoría ya no podría ni mover su stock.
-- El trigger solo valida cuando se crea un producto o se cambia su categoría.
-- =====================================================================

begin;

create or replace function public.categorias_validas()
returns text[]
language sql
immutable
as $$
  select array[
    'Bebidas',
    'Abarrotes',
    'Botanas y dulces',
    'Lácteos y refrigerados',
    'Panadería y tortillería',
    'Carnes y embutidos',
    'Frutas y verduras',
    'Limpieza del hogar',
    'Higiene y cuidado personal',
    'Mascotas',
    'Papelería y varios',
    'General'
  ]::text[]
$$;

grant execute on function public.categorias_validas() to authenticated;

create or replace function public.productos_validar_categoria()
returns trigger
language plpgsql
as $$
begin
  if new.categoria is not null
     and (tg_op = 'INSERT' or new.categoria is distinct from old.categoria)
     and not (new.categoria = any (public.categorias_validas())) then
    raise exception 'Categoría no válida: %. Usa una de la lista.', new.categoria using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists tr_productos_categoria on public.productos;
create trigger tr_productos_categoria
  before insert or update of categoria on public.productos
  for each row execute function public.productos_validar_categoria();

commit;
