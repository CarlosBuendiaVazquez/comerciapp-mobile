/**
 * Acceso remoto a Supabase: es la capa que habla con los "endpoints".
 * No sabe nada de la pantalla ni del modo offline.
 *
 *   GET    /rest/v1/productos                     → listar()
 *   POST   /rest/v1/productos                     → crear()
 *   PATCH  /rest/v1/productos?id=eq.{id}          → actualizar()
 *   DELETE /rest/v1/productos?id=eq.{id}          → eliminar()
 *   GET    /rest/v1/producto_costos               → listarCostos()      (solo admin)
 *   POST   /rest/v1/producto_costos (upsert)      → guardarCosto()      (solo admin)
 *   GET    /rest/v1/tiendas                       → listarTiendas()
 *   POST   /rest/v1/rpc/registrar_movimiento      → registrarMovimiento()
 *   POST   /storage/v1/object/fotos-productos/... → subirFoto()
 */
import { supabase, BUCKET_FOTOS } from './supabase';
import { aErrorApi } from './errores';
import type { CambiosProducto, Producto } from '../models/producto';
import type { Tienda } from '../models/perfil';

const COLUMNAS =
  'id, tienda_id, codigo_barras, nombre, categoria, cantidad, stock_minimo, foto_url, precio_venta, estado, updated_at, created_at, usuario_id';

const numOrNull = (v: unknown) => (v == null ? null : Number(v));

const normalizar = (r: Record<string, unknown>): Producto => ({
  id: String(r.id),
  tienda_id: String(r.tienda_id ?? ''),
  codigo_barras: (r.codigo_barras as string | null) ?? null,
  nombre: String(r.nombre ?? ''),
  categoria: (r.categoria as string | null) ?? null,
  cantidad: Number(r.cantidad ?? 0),
  stock_minimo: Number(r.stock_minimo ?? 0),
  foto_url: (r.foto_url as string | null) ?? null,
  precio_venta: numOrNull(r.precio_venta),
  estado: r.estado === 'activo' ? 'activo' : 'pendiente_precio',
  updated_at: String(r.updated_at ?? new Date(0).toISOString()),
  created_at: r.created_at as string | undefined,
  usuario_id: (r.usuario_id as string | null) ?? null
});

export interface ProductosApi {
  listar(): Promise<Producto[]>;
  obtener(id: string): Promise<Producto | null>;
  crear(p: Producto): Promise<void>;
  /** Devuelve el producto actualizado, o null si el servidor tenía un cambio más reciente (o ya no existe). */
  actualizar(id: string, cambios: CambiosProducto, updatedAt: string): Promise<Producto | null>;
  eliminar(id: string): Promise<void>;
  registrarMovimiento(movId: string, productoId: string, delta: number, realizadoEn: string): Promise<number>;
  subirFoto(tiendaId: string, productoId: string, dataUrl: string): Promise<string>;
  listarCostos(): Promise<Record<string, number>>;
  guardarCosto(productoId: string, precioCosto: number, updatedAt: string): Promise<void>;
  listarTiendas(): Promise<Tienda[]>;
  escucharCambios(alCambiar: () => void): () => void;
}

const dataUrlABlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob();

export const productosApi: ProductosApi = {
  async listar() {
    const { data, error } = await supabase.from('productos').select(COLUMNAS).order('nombre', { ascending: true });
    if (error) throw aErrorApi(error);
    return (data ?? []).map(normalizar);
  },

  async obtener(id) {
    const { data, error } = await supabase.from('productos').select(COLUMNAS).eq('id', id).maybeSingle();
    if (error) throw aErrorApi(error);
    return data ? normalizar(data) : null;
  },

  async crear(p) {
    // upsert + ignoreDuplicates: si la app reintenta el envío, no se crea dos veces.
    // Si quien crea no es admin, la base de datos lo deja en borrador sin precio.
    const { error } = await supabase.from('productos').upsert(
      [{
        id: p.id,
        tienda_id: p.tienda_id,
        codigo_barras: p.codigo_barras,
        nombre: p.nombre,
        categoria: p.categoria,
        cantidad: p.cantidad,
        stock_minimo: p.stock_minimo,
        foto_url: p.foto_url,
        precio_venta: p.precio_venta,
        estado: p.estado,
        updated_at: p.updated_at
      }],
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw aErrorApi(error);
  },

  async actualizar(id, cambios, updatedAt) {
    // "Gana el más reciente": solo se aplica si el servidor no tiene un cambio posterior
    const { data, error } = await supabase
      .from('productos')
      .update({ ...cambios, updated_at: updatedAt })
      .eq('id', id)
      .lte('updated_at', updatedAt)
      .select(COLUMNAS);
    if (error) throw aErrorApi(error);
    return data && data.length ? normalizar(data[0]) : null;
  },

  async eliminar(id) {
    const { data, error } = await supabase.from('productos').delete().eq('id', id).select('id');
    if (error) throw aErrorApi(error);
    // Con RLS, un DELETE sin permiso no da error: simplemente borra 0 filas
    if (!data?.length && (await this.obtener(id))) throw aErrorApi({ code: '42501' });
  },

  async registrarMovimiento(movId, productoId, delta, realizadoEn) {
    const { data, error } = await supabase.rpc('registrar_movimiento', {
      p_id: movId,
      p_producto_id: productoId,
      p_delta: delta,
      p_realizado_en: realizadoEn
    });
    if (error) throw aErrorApi(error);
    return Number(data);
  },

  async subirFoto(tiendaId, productoId, dataUrl) {
    const ruta = `${tiendaId}/${productoId}-${Date.now()}.jpg`;
    const blob = await dataUrlABlob(dataUrl);
    const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(ruta, blob, { contentType: 'image/jpeg', upsert: true });
    if (error) throw aErrorApi(error);
    return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(ruta).data.publicUrl;
  },

  async listarCostos() {
    const { data, error } = await supabase.from('producto_costos').select('producto_id, precio_costo');
    if (error) throw aErrorApi(error);
    return Object.fromEntries((data ?? []).map(r => [String(r.producto_id), Number(r.precio_costo)]));
  },

  async guardarCosto(productoId, precioCosto, updatedAt) {
    const { error } = await supabase
      .from('producto_costos')
      .upsert([{ producto_id: productoId, precio_costo: precioCosto, updated_at: updatedAt }], { onConflict: 'producto_id' });
    if (error) throw aErrorApi(error);
  },

  async listarTiendas() {
    const { data, error } = await supabase.from('tiendas').select('id, nombre').order('nombre', { ascending: true });
    if (error) throw aErrorApi(error);
    return (data ?? []).map(t => ({ id: String(t.id), nombre: String(t.nombre) }));
  },

  escucharCambios(alCambiar) {
    const canal = supabase
      .channel('productos-cambios')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => alCambiar())
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }
};
