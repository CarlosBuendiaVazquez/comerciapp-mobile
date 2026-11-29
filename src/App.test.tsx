import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { vi, beforeEach, describe, test, expect } from 'vitest';

/* Supabase simulado: sesión y una tabla productos en memoria */
const bd = vi.hoisted(() => ({
  session: null as unknown,
  authCb: null as null | ((e: string, s: unknown) => void),
  productos: [] as Record<string, unknown>[],
  confirmarCorreo: false
}));

vi.mock('./services/supabase', () => {
  const sesion = (email: string) => ({ user: { id: 'u1', email }, access_token: 't' });
  const consulta = () => {
    const b: Record<string, unknown> = {};
    ['select', 'order', 'eq', 'lte', 'maybeSingle', 'upsert', 'update', 'delete'].forEach(m => (b[m] = () => b));
    b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: bd.productos, error: null }).then(res);
    return b;
  };
  const canal = { on: () => canal, subscribe: () => canal };
  return {
    supabaseConfigurado: true,
    BUCKET_FOTOS: 'fotos-productos',
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: bd.session } }),
        onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
          bd.authCb = cb;
          return { data: { subscription: { unsubscribe: () => undefined } } };
        },
        signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
          if (password !== 'secreto123') return { error: { message: 'Invalid login credentials' } };
          bd.session = sesion(email);
          setTimeout(() => bd.authCb?.('SIGNED_IN', bd.session));
          return { data: { session: bd.session }, error: null };
        },
        signUp: async ({ email }: { email: string }) => {
          if (bd.confirmarCorreo) return { data: { session: null }, error: null };
          bd.session = sesion(email);
          setTimeout(() => bd.authCb?.('SIGNED_IN', bd.session));
          return { data: { session: bd.session }, error: null };
        },
        signOut: async () => ({ error: null })
      },
      from: () => consulta(),
      rpc: async () => ({ data: 0, error: null }),
      channel: () => canal,
      removeChannel: () => undefined
    }
  };
});

import App from './App';

beforeEach(() => {
  bd.session = null;
  bd.confirmarCorreo = false;
  bd.productos = [
    { id: 'p1', nombre: 'Coca-Cola 600ml', codigo_barras: '7501055300075', cantidad: 2, stock_minimo: 5, foto_url: null, updated_at: '2026-11-28T00:00:00Z' },
    { id: 'p2', nombre: 'Arroz 1kg', codigo_barras: null, cantidad: 30, stock_minimo: 5, foto_url: null, updated_at: '2026-11-28T00:00:00Z' }
  ];
  localStorage.clear();
});

const llenar = (etiqueta: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });

describe('Autenticación', () => {
  test('sin sesión se muestra el Login', async () => {
    render(<App />);
    expect(await screen.findByTestId('form-login')).toBeTruthy();
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });

  test('credenciales incorrectas muestran mensaje en español', async () => {
    render(<App />);
    await screen.findByTestId('form-login');
    llenar('Correo electrónico', 'a@tienda.mx');
    llenar('Contraseña', 'mala');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Entrar' })));
    expect(await screen.findByText('Correo o contraseña incorrectos.')).toBeTruthy();
  });

  test('iniciar sesión carga el inventario del servidor y la pestaña Alertas cuenta los de stock bajo', async () => {
    render(<App />);
    await screen.findByTestId('form-login');
    llenar('Correo electrónico', 'a@tienda.mx');
    llenar('Contraseña', 'secreto123');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Entrar' })));

    await waitFor(() => expect(screen.getByTestId('tab-bar')).toBeTruthy());
    expect(screen.getByTestId('tab-inventario')).toBeTruthy();
    expect(screen.getByTestId('tab-alertas')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('producto')).toHaveLength(2));
    expect(screen.getByTestId('badge-alertas').textContent).toBe('1');
    // Ya no existen los módulos fuera de enfoque
    expect(screen.queryByText(/Asistencia|Dashboard|Proveedores/)).toBeNull();
  });

  test('registro: valida que las contraseñas coincidan', async () => {
    render(<App />);
    await screen.findByTestId('form-login');
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' }));
    llenar('Correo electrónico', 'nuevo@tienda.mx');
    llenar('Contraseña', 'secreto123');
    llenar('Confirma la contraseña', 'otra');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })));
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeTruthy();
  });

  test('registro con confirmación de correo avisa qué hacer', async () => {
    bd.confirmarCorreo = true;
    render(<App />);
    await screen.findByTestId('form-login');
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' }));
    llenar('Correo electrónico', 'nuevo@tienda.mx');
    llenar('Contraseña', 'secreto123');
    llenar('Confirma la contraseña', 'secreto123');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })));
    expect(await screen.findByText(/Revisa tu correo/)).toBeTruthy();
  });
});
