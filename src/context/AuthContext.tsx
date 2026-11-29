import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { authService } from '../services/authService';
import { perfilesApi } from '../services/perfilesApi';
import { almacenLocal } from '../services/almacenLocal';
import { esErrorDeRed } from '../services/errores';
import type { Perfil } from '../models/perfil';

interface AuthContextType {
  session: Session | null;
  /** Rol y tienda del usuario. Se guarda en el celular para abrir sin internet. */
  perfil: Perfil | null;
  cargando: boolean;
  errorPerfil: string | null;
  recargarPerfil: () => Promise<void>;
  iniciarSesion: (email: string, password: string) => Promise<void>;
  registrarse: (email: string, password: string) => Promise<{ requiereConfirmacion: boolean }>;
  cerrarSesion: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const clavePerfil = (uid: string) => `comerciapp:${uid}:perfil`;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [cargandoPerfil, setCargandoPerfil] = useState(false);
  const [errorPerfil, setErrorPerfil] = useState<string | null>(null);
  const uid = session?.user.id ?? null;

  useEffect(() => {
    authService.sesionActual().then(s => {
      setSession(s);
      setCargandoSesion(false);
    });
    return authService.escuchar(s => setSession(s));
  }, []);

  const descargarPerfil = useCallback(async (id: string) => {
    try {
      const p = await perfilesApi.miPerfil(id);
      setPerfil(p);
      setErrorPerfil(p ? null : 'Tu cuenta no tiene perfil. Pide al Administrador que te dé de alta.');
      if (p) await almacenLocal.guardar(clavePerfil(id), p);
    } catch (e) {
      // Sin internet se usa el perfil guardado
      if (!esErrorDeRed(e)) setErrorPerfil((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!uid) {
      setPerfil(null);
      setErrorPerfil(null);
      return;
    }
    let vigente = true;
    setCargandoPerfil(true);
    almacenLocal
      .leer<Perfil | null>(clavePerfil(uid), null)
      .then(guardado => {
        if (vigente && guardado) {
          setPerfil(guardado);
          setCargandoPerfil(false); // abre de inmediato con el rol guardado
        }
        return descargarPerfil(uid);
      })
      .finally(() => vigente && setCargandoPerfil(false));
    // Si el admin cambia el rol (o asigna uno a quien estaba en espera), se refleja al instante
    const dejar = perfilesApi.escuchar(() => void descargarPerfil(uid));
    return () => {
      vigente = false;
      dejar();
    };
  }, [uid, descargarPerfil]);

  const cerrarSesion = async () => {
    if (uid) await almacenLocal.borrar(clavePerfil(uid)).catch(() => undefined);
    await authService.cerrarSesion().catch(() => undefined);
    setSession(null);
    setPerfil(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        perfil,
        cargando: cargandoSesion || (!!uid && cargandoPerfil && !perfil),
        errorPerfil,
        recargarPerfil: () => (uid ? descargarPerfil(uid) : Promise.resolve()),
        iniciarSesion: authService.iniciarSesion,
        registrarse: authService.registrarse,
        cerrarSesion
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
};
