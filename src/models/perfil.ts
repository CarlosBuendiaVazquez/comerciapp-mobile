export type Rol = 'pendiente' | 'gerente' | 'supervisor' | 'admin';

export interface Perfil {
  id: string;
  email: string | null;
  nombre: string | null;
  rol: Rol;
  tienda_id: string | null;
  created_at?: string;
}

export interface Tienda {
  id: string;
  nombre: string;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  pendiente: 'En espera de rol',
  gerente: 'Encargado de Inventario',
  supervisor: 'Supervisor de Zona',
  admin: 'Administrador General'
};

/**
 * Qué puede hacer cada rol en la app.
 * La seguridad real está en la base de datos (RLS y triggers); esto solo decide qué se muestra.
 */
export const permisos = (rol: Rol | null | undefined) => ({
  /** Agregar y editar datos de productos (nombre, código, categoría, mínimo, foto). */
  editarProductos: rol === 'admin' || rol === 'gerente',
  /** Sumar o restar piezas. */
  ajustarStock: rol === 'admin' || rol === 'gerente',
  eliminarProductos: rol === 'admin',
  /** Poner precios, ver costos y activar productos. */
  gestionarPrecios: rol === 'admin',
  verGanancias: rol === 'admin',
  gestionarUsuarios: rol === 'admin',
  /** Ve el inventario de todas las tiendas. */
  verTodasLasTiendas: rol === 'admin' || rol === 'supervisor'
});
