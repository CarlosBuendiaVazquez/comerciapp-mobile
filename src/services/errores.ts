/** Error de la API con la información que necesita la cola de sincronización. */
export class ErrorApi extends Error {
  constructor(
    message: string,
    /** true = no hubo conexión: el cambio se reintenta después. */
    public readonly esDeRed: boolean,
    public readonly codigo?: string
  ) {
    super(message);
    this.name = 'ErrorApi';
  }
}

const PATRONES_RED = ['failed to fetch', 'networkerror', 'network request failed', 'load failed', 'fetch failed', 'timeout'];

/** ¿El error fue por falta de conexión (y no por datos inválidos o permisos)? */
export const esErrorDeRed = (e: unknown): boolean => {
  if (e instanceof ErrorApi) return e.esDeRed;
  const err = e as { message?: string; name?: string; status?: number; code?: string } | null;
  if (!err) return false;
  if (err.name === 'AuthRetryableFetchError' || err.status === 0) return true;
  const msg = String(err.message ?? '').toLowerCase();
  if (PATRONES_RED.some(p => msg.includes(p))) return true;
  return typeof navigator !== 'undefined' && navigator.onLine === false;
};

/** Convierte cualquier error de Supabase en un ErrorApi con mensaje en español. */
export const aErrorApi = (e: unknown): ErrorApi => {
  if (e instanceof ErrorApi) return e;
  const err = (e ?? {}) as { message?: string; code?: string };
  if (esErrorDeRed(e)) return new ErrorApi('Sin conexión con el servidor.', true, err.code);

  switch (err.code) {
    case '23505':
      return new ErrorApi('Ya tienes otro producto con ese código de barras.', false, err.code);
    case '23514':
      // Los mensajes de nuestras reglas (categoría, precio…) ya vienen en español
      if (/^(Categoría|Un producto|Debe quedar)/.test(err.message ?? '')) return new ErrorApi(err.message!, false, err.code);
      return new ErrorApi('Revisa los datos: hay un valor no permitido.', false, err.code);
    case '42501':
      return new ErrorApi('No tienes permiso para hacer esto.', false, err.code);
    case 'P0002':
      return new ErrorApi('El producto ya no existe.', false, err.code);
    case 'PGRST301':
    case 'PGRST303':
      return new ErrorApi('Tu sesión expiró. Vuelve a iniciar sesión.', false, err.code);
  }
  return new ErrorApi(err.message || 'Ocurrió un error inesperado.', false, err.code);
};
