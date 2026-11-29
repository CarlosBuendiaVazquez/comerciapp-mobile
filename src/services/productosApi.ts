/**
 * Acceso remoto a Supabase: es la capa que habla con los "endpoints".
 * No sabe nada de la pantalla ni del modo offline.
 *
 *   GET    /rest/v1/productos                     → listar()
 *   POST   /rest/v1/productos                     → crear()
 *   PATCH  /rest/v1/productos?id=eq.{id}          → actualizar()
 *   DELETE /rest/v1/productos?id=eq.{id}          → eliminar()
 *   POST   /rest/v1/rpc/registrar_movimiento      → registrarMovimiento()
 *   POST   /storage/v1/object/fotos-productos/... → subirFoto()
 */
import { supabase, BUCKET_FOTOS } from './supabase';
import { aErrorApi } from './errores';
import type { CambiosProducto, Producto } from '../models/producto';

const COLUMNAS = 'id, codigo_barras, nombre, cantidad, stock_minimo, foto_url, updated_at, created_at';

const normalizar = (r: Record<string, unknown>): Producto => ({
  id: String(r.id),
  codigo_barras: (r.codigo_barras as string | null) ?? null,
  nombre: String(r.nombre ?? ''),
  cantidad: Number(r.cantidad ?? 0),
  stock_minimo: Number(r.stock_minimo ?? 0),
  foto_url: (r.foto_url as string | null) ?? null,
  updated_at: String(r.updated_at ?? new Date(0).toISOString()),
  created_at: r.created_at as string | undefined
});

export interface ProductosApi {
  listar(): Promise<Producto[]>;
  obtener(id: string): Promise<Producto | null>;
  crear(p: Producto): Promise<void>;
  /** Devuelve el producto actualizado, o null si el servidor tenía un cambio más reciente (o ya no existe). */
  actualizar(id: string, cambios: CambiosProducto, updatedAt: string): Promise<Producto | null>;
  eliminar(id: string): Promise<void>;
  registrarMovimiento(movId: string, productoId: string, delta: number, realizadoEn: string): Promise<number>;
  subirFoto(productoId: string, dataUrl: string): Promise<string>;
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
    // upsert + ignoreDuplicates: si la app reintenta el envío, no se crea dos veces
    const { error } = await supabase.from('productos').upsert(
      [{
        id: p.id,
        codigo_barras: p.codigo_barras,
        nombre: p.nombre,
        cantidad: p.cantidad,
        stock_minimo: p.stock_minimo,
        foto_url: p.foto_url,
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
    const { error } = await supabase.from('productos').delete().eq('id', id);
    if (error) throw aErrorApi(error);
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

  async subirFoto(productoId, dataUrl) {
    const { data: sesion } = await supabase.auth.getSession();
    const uid = sesion.session?.user.id;
    if (!uid) throw aErrorApi({ code: 'PGRST301' });
    const ruta = `${uid}/${productoId}-${Date.now()}.jpg`;
    const blob = await dataUrlABlob(dataUrl);
    const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(ruta, blob, {
      contentType: 'image/jpeg',
      upsert: true
    });
    if (error) throw aErrorApi(error);
    return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(ruta).data.publicUrl;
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
