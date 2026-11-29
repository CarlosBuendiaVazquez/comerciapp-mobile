import { Capacitor } from '@capacitor/core';
import { BarcodeFormat, BarcodeScanner, GoogleBarcodeScannerModuleInstallState } from '@capacitor-mlkit/barcode-scanning';

const FORMATOS_SOPORTADOS = [
  BarcodeFormat.Ean13,
  BarcodeFormat.Ean8,
  BarcodeFormat.UpcA,
  BarcodeFormat.UpcE,
  BarcodeFormat.Code128,
  BarcodeFormat.Code39,
  BarcodeFormat.QrCode
];

/** Tiempo máximo para descargar el módulo de Google la primera vez. */
const ESPERA_INSTALACION_MS = 60_000;

/**
 * En algunos Android el módulo de Google Barcode Scanner se descarga al primer uso.
 * `installGoogleBarcodeScannerModule()` solo INICIA la descarga; hay que esperar el
 * evento `googleBarcodeScannerModuleInstallProgress` con estado COMPLETED antes de escanear.
 */
export async function asegurarModuloGoogle(espera = ESPERA_INSTALACION_MS): Promise<void> {
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (available) return;

  await new Promise<void>((resolve, reject) => {
    let terminado = false;
    let quitar: (() => void) | null = null;
    const terminar = (error?: Error) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      quitar?.();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(
      () => terminar(new Error('El escáner se está descargando. Espera un momento con internet y vuelve a intentarlo.')),
      espera
    );

    BarcodeScanner.addListener('googleBarcodeScannerModuleInstallProgress', ({ state }) => {
      if (state === GoogleBarcodeScannerModuleInstallState.COMPLETED) terminar();
      else if (state === GoogleBarcodeScannerModuleInstallState.FAILED || state === GoogleBarcodeScannerModuleInstallState.CANCELED)
        terminar(new Error('No se pudo descargar el escáner. Revisa tu conexión e intenta de nuevo.'));
    })
      .then(h => {
        quitar = () => void h.remove();
        if (terminado) quitar();
        return BarcodeScanner.installGoogleBarcodeScannerModule();
      })
      .catch(e => terminar(e instanceof Error ? e : new Error('No se pudo preparar el escáner.')));
  });
}

/**
 * Abre la cámara nativa para leer un código de barras.
 * Devuelve el texto del código leído o `null` si el usuario canceló.
 */
export async function escanearCodigo(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('El escáner de cámara requiere ejecutarse en la app móvil Android.');
  }

  const { supported } = await BarcodeScanner.isSupported();
  if (!supported) {
    throw new Error('Este dispositivo no soporta el escáner de códigos.');
  }

  const permiso = await BarcodeScanner.requestPermissions();
  if (permiso.camera !== 'granted' && permiso.camera !== 'limited') {
    throw new Error('Activa el permiso de cámara para escanear productos.');
  }

  await asegurarModuloGoogle();

  const { barcodes } = await BarcodeScanner.scan({ formats: FORMATOS_SOPORTADOS });
  const valor = barcodes[0]?.rawValue?.trim();
  return valor || null;
}
