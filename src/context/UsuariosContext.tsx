import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { perfilesApi } from '../services/perfilesApi';
import { esErrorDeRed } from '../services/errores';
import { useInventario } from './InventarioContext';
import type { Perfil, Rol } from '../models/perfil';

/** Solo para el Administrador: usuarios registrados y asignación de rol/tienda (requiere internet). */
interface UsuariosContextType {
  perfiles: Perfil[];
  cargando: boolean;
  error: string | null;
  enEspera: number;
  recargar: () => Promise<void>;
  asignar: (id: string, rol: Rol, tiendaId: string | null) => Promise<void>;
  crearTienda: (nombre: string) => Promise<void>;
}

const UsuariosContext = createContext<UsuariosContextType | undefined>(undefined);

export const UsuariosProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { servicio } = useInventario();
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    try {
      setPerfiles(await perfilesApi.listarPerfiles());
      setError(null);
    } catch (e) {
      setError(esErrorDeRed(e) ? 'Necesitas internet para administrar usuarios.' : (e as Error).message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void recargar();
    return perfilesApi.escuchar(() => void recargar()); // registros nuevos llegan al instante
  }, [recargar]);

  const asignar = async (id: string, rol: Rol, tiendaId: string | null) => {
    const actualizado = await perfilesApi.asignar(id, { rol, tienda_id: rol === 'gerente' ? tiendaId : null });
    setPerfiles(ps => ps.map(p => (p.id === id ? actualizado : p)));
  };

  const crearTienda = async (nombre: string) => {
    await perfilesApi.crearTienda(nombre);
    await servicio.refrescar(); // actualiza la lista de tiendas en toda la app
  };

  return (
    <UsuariosContext.Provider
      value={{ perfiles, cargando, error, enEspera: perfiles.filter(p => p.rol === 'pendiente').length, recargar, asignar, crearTienda }}
    >
      {children}
    </UsuariosContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useUsuarios = () => {
  const ctx = useContext(UsuariosContext);
  if (!ctx) throw new Error('useUsuarios debe usarse dentro de UsuariosProvider');
  return ctx;
};

/** Igual que useUsuarios, pero devuelve null fuera del panel de admin. */
// eslint-disable-next-line react-refresh/only-export-components
export const useUsuariosOpcional = () => useContext(UsuariosContext) ?? null;
