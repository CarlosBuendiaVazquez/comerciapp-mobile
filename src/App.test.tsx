import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { vi, beforeEach, describe, test, expect } from 'vitest';

/* Supabase simulado: sesión, perfil con rol, tiendas y productos en memoria */
const bd = vi.hoisted(() => ({
  session: null as unknown,
  authCb: null as null | ((e: string, s: unknown) => void),
  rol: 'admin' as string,
  tiendaId: null as string | null,
  confirmarCorreo: false,
  productos: [] as Record<string, unknown>[]
}));

vi.mock('./services/supabase', () => {
  const sesion = (email: string) => ({ user: { id: 'u1', email }, access_token: 't' });
  const datos = (tabla: string): unknown => {
    switch (tabla) {
      case 'perfiles':
        return { id: 'u1', email: 'yo@x.mx', nombre: null, rol: bd.rol, tienda_id: bd.tiendaId };
      case 'tiendas':
        return [{ id: 't1', nombre: 'Centro' }, { id: 't2', nombre: 'Playa' }];
      case 'producto_costos':
        return bd.rol === 'admin' ? [{ producto_id: 'p1', precio_costo: 12 }] : [];
      default: {
        const visibles = bd.rol === 'gerente' ? bd.productos.filter(p => p.tienda_id === bd.tiendaId) : bd.productos;
        return visibles;
      }
    }
  };
  const consulta = (tabla: string) => {
    const b: Record<string, unknown> = {};
    ['select', 'order', 'eq', 'lte', 'upsert', 'update', 'delete', 'insert'].forEach(m => (b[m] = () => b));
    let una = false;
    b.maybeSingle = () => ((una = true), b);
    b.then = (res: (v: unknown) => unknown) => {
      const d = datos(tabla);
      return Promise.resolve({ data: una && Array.isArray(d) ? d[0] ?? null : d, error: null }).then(res);
    };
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
      from: (tabla: string) => consulta(tabla),
      rpc: async () => ({ data: 0, error: null }),
      channel: () => canal,
      removeChannel: () => undefined
    }
  };
});

import App from './App';

const producto = (id: string, nombre: string, extra: Record<string, unknown>) => ({
  id, nombre, tienda_id: 't1', codigo_barras: null, categoria: null, cantidad: 10, stock_minimo: 5,
  foto_url: null, precio_venta: 18.5, estado: 'activo', updated_at: '2026-11-28T00:00:00Z', ...extra
});

beforeEach(() => {
  bd.session = null;
  bd.rol = 'admin';
  bd.tiendaId = null;
  bd.confirmarCorreo = false;
  bd.productos = [
    producto('p1', 'Coca-Cola 600ml', { cantidad: 2 }), // activo, stock bajo
    producto('p2', 'Arroz 1kg', { tienda_id: 't2', cantidad: 30 }), // activo, otra tienda
    producto('p3', 'Galletas nuevas', { estado: 'pendiente_precio', precio_venta: null }) // borrador
  ];
  localStorage.clear();
});

const llenar = (etiqueta: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const conSesion = (rol: string, tiendaId: string | null = null) => {
  bd.rol = rol;
  bd.tiendaId = tiendaId;
  bd.session = { user: { id: 'u1', email: 'yo@x.mx' }, access_token: 't' };
};
const pestanas = () => Array.from(screen.getByTestId('tab-bar').querySelectorAll('[data-testid^="tab-"]')).map(t => t.getAttribute('data-testid'));
const nombresVisibles = () =>
  screen.queryAllByTestId('lista-productos')[0]
    ? Array.from(screen.getAllByTestId('lista-productos')[0].querySelectorAll('h3')).map(h => h.textContent)
    : [];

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

  test('quien se registra queda en espera hasta que el admin le dé rol', async () => {
    bd.rol = 'pendiente';
    render(<App />);
    await screen.findByTestId('form-login');
    fireEvent.click(screen.getByRole('tab', { name: 'Crear cuenta' }));
    llenar('Correo electrónico', 'nuevo@tienda.mx');
    llenar('Contraseña', 'secreto123');
    llenar('Confirma la contraseña', 'secreto123');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })));
    expect(await screen.findByTestId('cuenta-en-espera')).toBeTruthy();
    expect(screen.queryByTestId('tab-bar')).toBeNull();
  });
});

describe('Pestañas y vistas por rol', () => {
  test('Administrador General: 5 pestañas, ve pendientes y todas las tiendas', async () => {
    conSesion('admin');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('tab-bar')).toBeTruthy());
    expect(pestanas()).toEqual(['tab-inventario', 'tab-pendientes', 'tab-alertas', 'tab-ganancias', 'tab-usuarios']);
    await waitFor(() => expect(nombresVisibles()).toEqual(['Arroz 1kg', 'Coca-Cola 600ml']));
    // El borrador no aparece en el inventario: va en la pestaña Pendientes
    expect(screen.getByTestId('badge-pendientes').textContent).toBe('1');
    expect(screen.getByTestId('filtro-tiendas')).toBeTruthy();
    expect(screen.getByTestId('rol-usuario').textContent).toBe('Administrador General');
    expect(screen.getAllByLabelText(/^Eliminar /).length).toBe(2);
  });

  test('Encargado de Inventario: su tienda, sin precios ni eliminar; borradores aparte', async () => {
    conSesion('gerente', 't1');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('tab-bar')).toBeTruthy());
    expect(pestanas()).toEqual(['tab-inventario', 'tab-alertas']);
    await waitFor(() => expect(nombresVisibles()).toEqual(['Coca-Cola 600ml']));
    expect(screen.getByTestId('seccion-borradores').textContent).toContain('Galletas nuevas');
    expect(screen.getByTestId('btn-nuevo-producto')).toBeTruthy();
    expect(screen.queryAllByLabelText(/^Eliminar /)).toHaveLength(0);
    expect(screen.getAllByLabelText(/^Agregar una pieza/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('filtro-tiendas')).toBeNull();
    expect(screen.getByTestId('rol-usuario').textContent).toBe('Encargado de Inventario · Centro');
  });

  test('Supervisor de Zona: todas las tiendas en modo consulta', async () => {
    conSesion('supervisor');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('tab-bar')).toBeTruthy());
    expect(pestanas()).toEqual(['tab-inventario', 'tab-alertas']);
    await waitFor(() => expect(nombresVisibles()).toEqual(['Arroz 1kg', 'Coca-Cola 600ml']));
    expect(screen.getByText(/Modo consulta/)).toBeTruthy();
    expect(screen.queryByTestId('btn-nuevo-producto')).toBeNull();
    expect(screen.queryAllByLabelText(/^Agregar una pieza/)).toHaveLength(0);
    expect(screen.queryAllByLabelText(/^Editar /)).toHaveLength(0);
    expect(screen.getByTestId('filtro-tiendas')).toBeTruthy();
  });
});
