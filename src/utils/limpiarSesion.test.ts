import { test, expect } from 'vitest';
import { limpiarAlmacenamientoLocal } from './limpiarSesion';
import { validarProducto } from '../components/ProductoFormModal';
import { estadoStock } from '../models/producto';
import { nuevoId } from './id';

test('cerrar sesión borra localStorage y sessionStorage', async () => {
  localStorage.setItem('sb-proyecto-auth-token', '{"access_token":"x"}');
  sessionStorage.setItem('temporal', '1');
  await limpiarAlmacenamientoLocal();
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

test('validación del formulario de producto', () => {
  const base = { nombre: 'Pan', codigo_barras: '', cantidad: '3', stock_minimo: '5' };
  expect(validarProducto(base)).toEqual({});
  expect(validarProducto({ ...base, nombre: '  ' }).nombre).toBeTruthy();
  expect(validarProducto({ ...base, cantidad: '-1' }).cantidad).toBeTruthy();
  expect(validarProducto({ ...base, cantidad: '2.5' }).cantidad).toBeTruthy();
  expect(validarProducto({ ...base, stock_minimo: '' }).stock_minimo).toBeTruthy();
  expect(validarProducto({ ...base, codigo_barras: '7501055300075' }).codigo_barras).toBeUndefined();
  expect(validarProducto({ ...base, codigo_barras: 'ab' }).codigo_barras).toBeTruthy();
});

test('estado de stock', () => {
  expect(estadoStock({ cantidad: 0, stock_minimo: 5 })).toBe('agotado');
  expect(estadoStock({ cantidad: 5, stock_minimo: 5 })).toBe('bajo');
  expect(estadoStock({ cantidad: 6, stock_minimo: 5 })).toBe('ok');
});

test('ids únicos con formato UUID v4 (también sin crypto.randomUUID)', () => {
  const original = globalThis.crypto.randomUUID;
  // Simula una página http (no segura) donde randomUUID no existe
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const ids = new Set(Array.from({ length: 200 }, nuevoId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
  }
});
