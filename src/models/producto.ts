/** Categorías cerradas del catálogo. */
export const CATEGORIAS_PRODUCTO = [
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
] as const;

export type CategoriaProducto = (typeof CATEGORIAS_PRODUCTO)[number];

/** Estado de un producto: el gerente lo crea en borrador y el admin lo activa con precio. */
export type EstadoProducto = 'pendiente_precio' | 'activo';

/** Producto tal como vive en Supabase (tabla `productos`, + costo para el admin). */
export interface Producto {
  id: string;
  tienda_id: string;
  codigo_barras: string | null;
  nombre: string;
  categoria: string | null;
  cantidad: number;
  stock_minimo: number;
  foto_url: string | null;
  precio_venta: number | null;
  estado: EstadoProducto;
  updated_at: string;
  created_at?: string;
  usuario_id?: string | null;
  /** Solo lo recibe el Administrador (tabla `producto_costos`). */
  precio_costo?: number | null;
}

/** Datos que captura el formulario. Los precios y la tienda solo los usa el Administrador. */
export interface DatosProducto {
  nombre: string;
  codigo_barras: string | null;
  categoria?: string | null;
  cantidad: number;
  stock_minimo: number;
  tienda_id?: string;
  precio_venta?: number | null;
  precio_costo?: number | null;
}

/** Campos que se editan con "gana el cambio más reciente" (la cantidad va por movimientos). */
export type CambiosProducto = Partial<
  Pick<Producto, 'nombre' | 'codigo_barras' | 'categoria' | 'stock_minimo' | 'foto_url' | 'precio_venta' | 'estado'>
>;

/** Producto como lo ve la pantalla: estado del servidor + cambios locales aún sin enviar. */
export interface ProductoVista extends Producto {
  /** Tiene cambios guardados en el celular que aún no llegan al servidor. */
  pendiente: boolean;
  /** Foto tomada sin internet (data URL) mientras se sube. */
  foto_local: string | null;
}

export type EstadoStock = 'ok' | 'bajo' | 'agotado';

export const estadoStock = (p: Pick<Producto, 'cantidad' | 'stock_minimo'>): EstadoStock =>
  p.cantidad === 0 ? 'agotado' : p.cantidad <= p.stock_minimo ? 'bajo' : 'ok';

export const necesitaReabastecer = (p: Pick<Producto, 'cantidad' | 'stock_minimo'>) => estadoStock(p) !== 'ok';

export const esActivo = (p: Pick<Producto, 'estado'>) => p.estado === 'activo';

/** Margen del inventario de un producto activo (null si falta precio o costo). */
export const margenProducto = (p: Pick<Producto, 'precio_venta' | 'precio_costo' | 'cantidad'>) =>
  p.precio_venta == null || p.precio_costo == null ? null : (p.precio_venta - p.precio_costo) * p.cantidad;