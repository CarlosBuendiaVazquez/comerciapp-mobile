import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { esErrorDeRed } from './errores';

/** Servicio de autenticación (Supabase Auth). */

const traducir = (mensaje: string): string => {
  const m = mensaje.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('email not confirmed')) return 'Confirma tu correo: te enviamos un enlace al registrarte.';
  if (m.includes('user already registered')) return 'Ese correo ya tiene una cuenta. Inicia sesión.';
  if (m.includes('password should be at least')) return 'La contraseña debe tener al menos 6 caracteres.';
  if (m.includes('unable to validate email') || m.includes('invalid email')) return 'Escribe un correo válido.';
  if (m.includes('rate limit')) return 'Demasiados intentos. Espera un momento e intenta de nuevo.';
  return mensaje;
};

const lanzar = (error: unknown): never => {
  if (esErrorDeRed(error)) throw new Error('Necesitas internet para iniciar sesión la primera vez.');
  throw new Error(traducir((error as Error).message ?? 'No se pudo completar la acción.'));
};

export const authService = {
  async sesionActual(): Promise<Session | null> {
    const { data } = await supabase.auth.getSession();
    return data.session;
  },

  escuchar(fn: (s: Session | null) => void): () => void {
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => fn(s));
    return () => data.subscription.unsubscribe();
  },

  async iniciarSesion(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) lanzar(error);
  },

  /** Devuelve `requiereConfirmacion` si Supabase pide confirmar el correo antes de entrar. */
  async registrarse(email: string, password: string): Promise<{ requiereConfirmacion: boolean }> {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) lanzar(error);
    return { requiereConfirmacion: !data.session };
  },

  async cerrarSesion() {
    // scope 'local': cierra en este dispositivo aunque no haya internet
    await supabase.auth.signOut({ scope: 'local' });
  }
};
