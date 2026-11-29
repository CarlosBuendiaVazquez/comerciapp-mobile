import { describe, test, expect, vi, beforeEach } from 'vitest';

const plug = vi.hoisted(() => ({
  nativo: true,
  disponible: true,
  oyente: null as null | ((e: { state: number }) => void),
  instalar: vi.fn(),
  escanear: vi.fn()
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => plug.nativo } }));
vi.mock('@capacitor-mlkit/barcode-scanning', () => ({
  BarcodeFormat: { Ean13: 'EAN_13', Ean8: 'EAN_8', UpcA: 'UPC_A', UpcE: 'UPC_E', Code128: 'CODE_128', Code39: 'CODE_39', QrCode: 'QR_CODE' },
  GoogleBarcodeScannerModuleInstallState: { COMPLETED: 4, FAILED: 5, CANCELED: 3, DOWNLOADING: 2 },
  BarcodeScanner: {
    isSupported: async () => ({ supported: true }),
    requestPermissions: async () => ({ camera: 'granted' }),
    isGoogleBarcodeScannerModuleAvailable: async () => ({ available: plug.disponible }),
    addListener: async (_e: string, fn: (e: { state: number }) => void) => {
      plug.oyente = fn;
      return { remove: async () => void (plug.oyente = null) };
    },
    installGoogleBarcodeScannerModule: plug.instalar,
    scan: plug.escanear
  }
}));

import { escanearCodigo, asegurarModuloGoogle } from './escaner';

beforeEach(() => {
  plug.nativo = true;
  plug.disponible = true;
  plug.oyente = null;
  plug.instalar.mockReset().mockResolvedValue(undefined);
  plug.escanear.mockReset().mockResolvedValue({ barcodes: [{ rawValue: ' 7501055300075 ' }] });
});

describe('escáner nativo', () => {
  test('lee el código si el módulo ya está instalado', async () => {
    expect(await escanearCodigo()).toBe('7501055300075');
    expect(plug.instalar).not.toHaveBeenCalled();
  });

  test('primer uso: espera a que TERMINE la descarga del módulo antes de escanear', async () => {
    plug.disponible = false;
    const promesa = escanearCodigo();
    await vi.waitFor(() => expect(plug.instalar).toHaveBeenCalled());
    expect(plug.escanear).not.toHaveBeenCalled(); // aún descargando
    plug.oyente?.({ state: 2 });
    await Promise.resolve();
    expect(plug.escanear).not.toHaveBeenCalled();
    plug.oyente?.({ state: 4 }); // COMPLETED
    expect(await promesa).toBe('7501055300075');
    expect(plug.oyente).toBeNull(); // se quitó el listener
  });

  test('si la descarga falla, avisa con un mensaje claro', async () => {
    plug.disponible = false;
    const promesa = escanearCodigo();
    await vi.waitFor(() => expect(plug.instalar).toHaveBeenCalled());
    plug.oyente?.({ state: 5 });
    await expect(promesa).rejects.toThrow(/No se pudo descargar el escáner/);
    expect(plug.escanear).not.toHaveBeenCalled();
  });

  test('si tarda demasiado, no se queda esperando para siempre', async () => {
    plug.disponible = false;
    await expect(asegurarModuloGoogle(20)).rejects.toThrow(/descargando/);
  });

  test('cancelar el escaneo devuelve null', async () => {
    plug.escanear.mockResolvedValue({ barcodes: [] });
    expect(await escanearCodigo()).toBeNull();
  });

  test('en el navegador explica que se necesita la app', async () => {
    plug.nativo = false;
    await expect(escanearCodigo()).rejects.toThrow(/app móvil/);
  });
});
