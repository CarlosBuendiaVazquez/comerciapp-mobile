import { Network } from '@capacitor/network';

/** Estado de la conexión con @capacitor/network (nativo en celular, navigator.onLine en web). */
export interface MonitorRed {
  conectado(): Promise<boolean>;
  escuchar(alCambiar: (conectado: boolean) => void): () => void;
}

export const monitorRed: MonitorRed = {
  async conectado() {
    try {
      return (await Network.getStatus()).connected;
    } catch {
      return typeof navigator === 'undefined' ? true : navigator.onLine;
    }
  },
  escuchar(alCambiar) {
    const handle = Network.addListener('networkStatusChange', s => alCambiar(s.connected));
    return () => {
      handle.then(h => h.remove()).catch(() => undefined);
    };
  }
};
