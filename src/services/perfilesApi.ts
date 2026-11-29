/**
 * Perfiles (rol y tienda de cada usuario) y administración de tiendas.
 *
 *   GET   /rest/v1/perfiles?id=eq.{uid}    → miPerfil()
 *   GET   /rest/v1/perfiles                → listarPerfiles()   (solo admin)
 *   PATCH /rest/v1/perfiles?id=eq.{id}     → asignar()          (solo admin)
 *   POST  /rest/v1/tiendas                 → crearTienda()      (solo admin)
 *   PATCH /rest/v1/tiendas?id=eq.{id}      → renombrarTienda()  (solo admin)
 */
import { supabase } from './supabase';
import { aErrorApi } from './errores';
import type { Perfil, Rol, Tienda } from '../models/perfil';

const COLUMNAS = 'id, email, nombre, rol, tienda_id, created_at';

const normalizar = (r: Record<string, unknown>): Perfil => ({
  id: String(r.id),
  email: (r.email as string | null) ?? null,
  nombre: (r.nombre as string | null) ?? null,
  rol: (['gerente', 'supervisor', 'admin'].includes(String(r.rol)) ? r.rol : 'pendiente') as Rol,
  tienda_id: (r.tienda_id as string | null) ?? null,
  created_at: r.created_at as string | undefined
});

export const perfilesApi = {
  async miPerfil(usuarioId: string): Promise<Perfil | null> {
    const { data, error } = await supabase.from('perfiles').select(COLUMNAS).eq('id', usuarioId).maybeSingle();
    if (error) throw aErrorApi(error);
    return data ? normalizar(data) : null;
  },

  async listarPerfiles(): Promise<Perfil[]> {
    const { data, error } = await supabase.from('perfiles').select(COLUMNAS).order('created_at', { ascending: false });
    if (error) throw aErrorApi(error);
    return (data ?? []).map(normalizar);
  },

  async asignar(id: string, cambios: { rol: Rol; tienda_id: string | null; nombre?: string | null }): Promise<Perfil> {
    const { data, error } = await supabase.from('perfiles').update(cambios).eq('id', id).select(COLUMNAS);
    if (error) {
      if (error.code === '23514' && /Administrador/.test(error.message)) throw new Error('Debe quedar al menos un Administrador General.');
      if (error.code === '23514') throw new Error('El Encargado de Inventario necesita una tienda asignada.');
      throw aErrorApi(error);
    }
    if (!data?.length) throw aErrorApi({ code: '42501' });
    return normalizar(data[0]);
  },

  async crearTienda(nombre: string): Promise<Tienda> {
    const { data, error } = await supabase.from('tiendas').insert([{ nombre: nombre.trim() }]).select('id, nombre');
    if (error) {
      if (error.code === '23505') throw new Error('Ya existe una tienda con ese nombre.');
      throw aErrorApi(error);
    }
    return { id: String(data![0].id), nombre: String(data![0].nombre) };
  },

  async renombrarTienda(id: string, nombre: string): Promise<void> {
    const { error } = await supabase.from('tiendas').update({ nombre: nombre.trim() }).eq('id', id);
    if (error) {
      if (error.code === '23505') throw new Error('Ya existe una tienda con ese nombre.');
      throw aErrorApi(error);
    }
  },

  /** Avisa cuando cambia algún perfil (registro nuevo, rol asignado…). */
  escuchar(alCambiar: () => void): () => void {
    const canal = supabase
      .channel(`perfiles-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'perfiles' }, () => alCambiar())
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }
};
