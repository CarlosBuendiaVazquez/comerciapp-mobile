/** Producto tal como vive en Supabase (tabla `productos`). */
export interface Producto {
  id: string;
  codigo_barras: string | null;
  nombre: string;
  cantidad: number;
  stock_minimo: number;
  foto_url: string | null;
  updated_at: string;
  created_at?: string;
  usuario_id?: string;
}

/** Datos que captura el formulario. */
export interface DatosProducto {
  nombre: string;
  codigo_barras: string | null;
  cantidad: number;
  stock_minimo: number;
}

/** Campos que se editan con "gana el cambio más reciente" (la cantidad va por movimientos). */
export type CambiosProducto = Partial<Pick<Producto, 'nombre' | 'codigo_barras' | 'stock_minimo' | 'foto_url'>>;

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
