import { Preferences } from '@capacitor/preferences';

/**
 * Almacenamiento local con @capacitor/preferences.
 * En Android/iOS usa el almacenamiento nativo; en el navegador, localStorage.
 */
export interface AlmacenLocal {
  leer<T>(clave: string, porDefecto: T): Promise<T>;
  guardar<T>(clave: string, valor: T): Promise<void>;
  borrar(clave: string): Promise<void>;
}

export const almacenLocal: AlmacenLocal = {
  async leer<T>(clave: string, porDefecto: T): Promise<T> {
    try {
      const { value } = await Preferences.get({ key: clave });
      return value == null ? porDefecto : (JSON.parse(value) as T);
    } catch {
      return porDefecto;
    }
  },
  async guardar<T>(clave: string, valor: T) {
    await Preferences.set({ key: clave, value: JSON.stringify(valor) });
  },
  async borrar(clave: string) {
    await Preferences.remove({ key: clave });
  }
};

/** Almacén en memoria (para pruebas). */
export const crearAlmacenMemoria = (): AlmacenLocal & { datos: Map<string, string> } => {
  const datos = new Map<string, string>();
  return {
    datos,
    async leer<T>(clave: string, porDefecto: T) {
      const v = datos.get(clave);
      return v == null ? porDefecto : (JSON.parse(v) as T);
    },
    async guardar<T>(clave: string, valor: T) {
      datos.set(clave, JSON.stringify(valor));
    },
    async borrar(clave: string) {
      datos.delete(clave);
    }
  };
};
