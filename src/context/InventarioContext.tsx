import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useIonToast } from '@ionic/react';
import { InventarioService, type ContextoUsuario, type EstadoInventario } from '../services/inventarioService';
import { productosApi } from '../services/productosApi';
import { almacenLocal } from '../services/almacenLocal';
import { monitorRed } from '../services/red';
import { permisos, type Perfil } from '../models/perfil';

/**
 * Conecta el servicio de inventario (TypeScript puro) con React.
 * Las pantallas solo leen `estado` y llaman acciones; no hablan con Supabase.
 */
interface InventarioContextType {
  estado: EstadoInventario;
  servicio: InventarioService;
  perfil: Perfil;
  puede: ReturnType<typeof permisos>;
  /** Nombre de una tienda por id (para mostrar en tarjetas). */
  nombreTienda: (id: string | null | undefined) => string;
}

const InventarioContext = createContext<InventarioContextType | undefined>(undefined);

const ESTADO_INICIAL: EstadoInventario = {
  productos: [],
  tiendas: [],
  cargaInicial: true,
  sincronizando: false,
  conectado: true,
  pendientes: 0,
  ultimaSincronizacion: null
};

const COLOR_AVISO = { exito: 'success', info: 'medium', error: 'danger' } as const;

export const InventarioProvider: React.FC<{ perfil: Perfil; children: React.ReactNode }> = ({ perfil, children }) => {
  const contexto: ContextoUsuario = { rol: perfil.rol, tiendaId: perfil.tienda_id };
  const servicio = useMemo(
    () => new InventarioService(perfil.id, { api: productosApi, almacen: almacenLocal, red: monitorRed }, contexto),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [perfil.id, perfil.rol, perfil.tienda_id]
  );
  const [estado, setEstado] = useState<EstadoInventario>(ESTADO_INICIAL);
  const [toast] = useIonToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    const quitarEstado = servicio.suscribir(setEstado);
    const quitarAvisos = servicio.alAvisar(a =>
      toastRef.current({ message: a.mensaje, color: COLOR_AVISO[a.tipo], duration: a.tipo === 'error' ? 4500 : 3000, position: 'top' })
    );
    servicio.iniciar().catch(e => console.error('[Inventario] No se pudo iniciar', e));
    return () => {
      quitarEstado();
      quitarAvisos();
      servicio.detener();
    };
  }, [servicio]);

  const valor = useMemo(() => {
    const mapa = new Map(estado.tiendas.map(t => [t.id, t.nombre]));
    return {
      estado,
      servicio,
      perfil,
      puede: permisos(perfil.rol),
      nombreTienda: (id: string | null | undefined) => (id ? mapa.get(id) ?? 'Tienda' : 'Sin tienda')
    };
  }, [estado, servicio, perfil]);

  return <InventarioContext.Provider value={valor}>{children}</InventarioContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useInventario = () => {
  const ctx = useContext(InventarioContext);
  if (!ctx) throw new Error('useInventario debe usarse dentro de InventarioProvider');
  return ctx;
};
