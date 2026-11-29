import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useIonToast } from '@ionic/react';
import { InventarioService, type EstadoInventario } from '../services/inventarioService';
import { productosApi } from '../services/productosApi';
import { almacenLocal } from '../services/almacenLocal';
import { monitorRed } from '../services/red';

/**
 * Conecta el servicio de inventario (TypeScript puro) con React.
 * Las pantallas solo leen `estado` y llaman acciones; no hablan con Supabase.
 */
interface InventarioContextType {
  estado: EstadoInventario;
  servicio: InventarioService;
}

const InventarioContext = createContext<InventarioContextType | undefined>(undefined);

const ESTADO_INICIAL: EstadoInventario = {
  productos: [],
  cargaInicial: true,
  sincronizando: false,
  conectado: true,
  pendientes: 0,
  ultimaSincronizacion: null
};

const COLOR_AVISO = { exito: 'success', info: 'medium', error: 'danger' } as const;

export const InventarioProvider: React.FC<{ usuarioId: string; children: React.ReactNode }> = ({ usuarioId, children }) => {
  const servicio = useMemo(
    () => new InventarioService(usuarioId, { api: productosApi, almacen: almacenLocal, red: monitorRed }),
    [usuarioId]
  );
  const [estado, setEstado] = useState<EstadoInventario>(ESTADO_INICIAL);
  const [toast] = useIonToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    const quitarEstado = servicio.suscribir(setEstado);
    const quitarAvisos = servicio.alAvisar(a =>
      toastRef.current({ message: a.mensaje, color: COLOR_AVISO[a.tipo], duration: a.tipo === 'error' ? 4500 : 2500, position: 'top' })
    );
    servicio.iniciar().catch(e => console.error('[Inventario] No se pudo iniciar', e));
    return () => {
      quitarEstado();
      quitarAvisos();
      servicio.detener();
    };
  }, [servicio]);

  return <InventarioContext.Provider value={{ estado, servicio }}>{children}</InventarioContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useInventario = () => {
  const ctx = useContext(InventarioContext);
  if (!ctx) throw new Error('useInventario debe usarse dentro de InventarioProvider');
  return ctx;
};
