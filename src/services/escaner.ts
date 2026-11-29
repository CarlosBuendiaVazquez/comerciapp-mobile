import { Capacitor } from '@capacitor/core';
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

const FORMATOS_SOPORTADOS = [
  BarcodeFormat.Ean13,
  BarcodeFormat.Ean8,
  BarcodeFormat.UpcA,
  BarcodeFormat.UpcE,
  BarcodeFormat.Code128,
  BarcodeFormat.Code39,
  BarcodeFormat.QrCode
];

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

  // En algunos Android nuevos el módulo de Google Barcode Scanner se descarga al primer uso
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (!available) {
    await BarcodeScanner.installGoogleBarcodeScannerModule();
  }

  const { barcodes } = await BarcodeScanner.scan({ formats: FORMATOS_SOPORTADOS });
  const valor = barcodes[0]?.rawValue?.trim();
  return valor || null;
}