import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { authService } from '../services/authService';

interface AuthContextType {
  session: Session | null;
  cargando: boolean;
  iniciarSesion: (email: string, password: string) => Promise<void>;
  registrarse: (email: string, password: string) => Promise<{ requiereConfirmacion: boolean }>;
  cerrarSesion: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    authService.sesionActual().then(s => {
      setSession(s);
      setCargando(false);
    });
    return authService.escuchar(s => setSession(s));
  }, []);

  const cerrarSesion = async () => {
    await authService.cerrarSesion().catch(() => undefined);
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        cargando,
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
