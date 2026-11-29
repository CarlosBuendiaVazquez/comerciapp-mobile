import { createClient } from '@supabase/supabase-js';

/**
 * Cliente único de Supabase. Las claves vienen de variables de entorno (.env),
 * nunca escritas en el código. Ver `.env.example`.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigurado = Boolean(url && anonKey);

if (!supabaseConfigurado) {
  console.error(
    '[ComerciApp] Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Copia .env.example como .env y llénalo.'
  );
}

export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'falta-configurar', {
  auth: {
    persistSession: true, // la sesión queda guardada: la app abre aunque no haya internet
    autoRefreshToken: true
  }
});

export const BUCKET_FOTOS = 'fotos-productos';
