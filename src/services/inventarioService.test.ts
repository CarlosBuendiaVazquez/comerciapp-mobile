import { describe, test, expect, beforeEach, vi } from 'vitest';
import { InventarioService, aplicarCola, type Operacion } from './inventarioService';
import { crearAlmacenMemoria } from './almacenLocal';
import { ErrorApi } from './errores';
import type { ProductosApi } from './productosApi';
import type { MonitorRed } from './red';
import type { Producto } from '../models/producto';

/* ------------------------------------------------------------------ */
/* Servidor falso: se comporta como Supabase (incluida la idempotencia) */
/* ------------------------------------------------------------------ */
const crearServidor = () => {
  const filas = new Map<string, Producto>();
  const movimientos = new Set<string>();
  let online = true;
  const llamadas: string[] = [];
  const sinRed = () => {
    if (!online) throw new ErrorApi('Sin conexión con el servidor.', true);
  };
  const avisarCambio: Array<() => void> = [];

  const api: ProductosApi = {
    async listar() {
      sinRed();
      llamadas.push('GET');
      return [...filas.values()].map(p => ({ ...p }));
    },
    async obtener(id) {
      sinRed();
      return filas.has(id) ? { ...filas.get(id)! } : null;
    },
    async crear(p) {
      sinRed();
      llamadas.push('POST');
      if (!filas.has(p.id)) filas.set(p.id, { ...p });
    },
    async actualizar(id, cambios, updatedAt) {
      sinRed();
      llamadas.push('PATCH');
      const f = filas.get(id);
      if (!f || f.updated_at > updatedAt) return null;
      const n = { ...f, ...cambios, updated_at: updatedAt };
      filas.set(id, n);
      return { ...n };
    },
    async eliminar(id) {
      sinRed();
      llamadas.push('DELETE');
      filas.delete(id);
    },
    async registrarMovimiento(movId, productoId, delta) {
      sinRed();
      llamadas.push('RPC');
      const f = filas.get(productoId);
      if (!f) throw new ErrorApi('El producto ya no existe.', false, 'P0002');
      if (!movimientos.has(movId)) {
        movimientos.add(movId);
        f.cantidad = Math.max(0, f.cantidad + delta);
      }
      return f.cantidad;
    },
    async subirFoto(productoId) {
      sinRed();
      llamadas.push('UPLOAD');
      return `https://storage/fotos/${productoId}.jpg`;
    },
    escucharCambios(fn) {
      avisarCambio.push(fn);
      return () => undefined;
    }
  };
  return {
    api,
    filas,
    llamadas,
    setOnline: (v: boolean) => (online = v),
    cambioExterno: () => avisarCambio.forEach(f => f())
  };
};

const crearRed = (inicial = true) => {
  let conectado = inicial;
  const oyentes: Array<(c: boolean) => void> = [];
  const red: MonitorRed = {
    async conectado() {
      return conectado;
    },
    escuchar(fn) {
      oyentes.push(fn);
      return () => undefined;
    }
  };
  return {
    red,
    cambiar: (c: boolean) => {
      conectado = c;
      oyentes.forEach(f => f(c));
    }
  };
};

let reloj = 0;
const ahora = () => new Date(Date.UTC(2026, 10, 28, 12, 0, reloj++)).toISOString();
const esperar = () => new Promise(r => setTimeout(r, 0));

const montar = async (opciones: { online?: boolean } = {}) => {
  const servidor = crearServidor();
  const red = crearRed(opciones.online ?? true);
  servidor.setOnline(opciones.online ?? true);
  const almacen = crearAlmacenMemoria();
  const avisos: string[] = [];
  const svc = new InventarioService('u1', { api: servidor.api, almacen, red: red.red, ahora, reintentoMs: 60_000 });
  svc.alAvisar(a => avisos.push(`${a.tipo}: ${a.mensaje}`));
  await svc.iniciar();
  const productos = () => svc.estado().productos;
  const conectar = async (v: boolean) => {
    servidor.setOnline(v);
    red.cambiar(v);
    await svc.sincronizar('manual').catch(() => undefined);
    await esperar();
  };
  return { svc, servidor, red, almacen, avisos, productos, conectar };
};

const coca = { nombre: 'Coca-Cola 600ml', codigo_barras: '7501055300075', cantidad: 10, stock_minimo: 5 };

beforeEach(() => {
  reloj = 0;
});

/* ------------------------------------------------------------------ */

describe('con internet', () => {
  test('crear guarda en el servidor y en el celular', async () => {
    const { svc, servidor, productos, almacen } = await montar();
    const r = await svc.crear(coca);
    expect(r.enServidor).toBe(true);
    expect(servidor.filas.size).toBe(1);
    expect(productos()[0]).toMatchObject({ nombre: 'Coca-Cola 600ml', cantidad: 10, pendiente: false });
    expect(svc.estado().pendientes).toBe(0);
    expect(JSON.parse(almacen.datos.get('comerciapp:u1:productos')!)).toHaveLength(1);
  });

  test('editar cambia los datos y la cantidad va como movimiento', async () => {
    const { svc, servidor, productos } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    servidor.llamadas.length = 0;
    await svc.editar(id, { ...coca, nombre: 'Coca 600', cantidad: 7 });
    expect(servidor.llamadas).toEqual(expect.arrayContaining(['PATCH', 'RPC']));
    expect([...servidor.filas.values()][0]).toMatchObject({ nombre: 'Coca 600', cantidad: 7 });
  });

  test('±stock y eliminar', async () => {
    const { svc, servidor, productos } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await svc.ajustar(id, -1);
    await svc.ajustar(id, -1);
    expect(servidor.filas.get(id)!.cantidad).toBe(8);
    await svc.eliminar(id);
    expect(servidor.filas.size).toBe(0);
    expect(productos()).toHaveLength(0);
  });

  test('nunca baja de 0', async () => {
    const { svc, productos } = await montar();
    await svc.crear({ ...coca, cantidad: 0 });
    await svc.ajustar(productos()[0].id, -1);
    expect(productos()[0].cantidad).toBe(0);
    expect(svc.estado().pendientes).toBe(0);
  });

  test('foto: se sube a Storage y se guarda la URL', async () => {
    const { svc, servidor, productos } = await montar();
    await svc.crear(coca, 'data:image/jpeg;base64,AAAA');
    expect(servidor.llamadas).toContain('UPLOAD');
    expect(productos()[0].foto_url).toMatch(/^https:\/\/storage/);
    expect(productos()[0].foto_local).toBeNull();
  });

  test('cambio en otro dispositivo llega por tiempo real', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { servidor, productos } = await montar();
      servidor.filas.set('x', { id: 'x', nombre: 'Pan', codigo_barras: null, cantidad: 3, stock_minimo: 5, foto_url: null, updated_at: '2026-01-01T00:00:00Z' });
      servidor.cambioExterno();
      await vi.advanceTimersByTimeAsync(500);
      expect(productos().map(p => p.nombre)).toContain('Pan');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('sin internet (offline-first)', () => {
  test('todo se guarda en el celular y se ve al instante', async () => {
    const { svc, servidor, productos, conectar } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await conectar(false);

    const r = await svc.crear({ nombre: 'Leche 1L', codigo_barras: null, cantidad: 2, stock_minimo: 4 });
    expect(r.enServidor).toBe(false);
    await svc.ajustar(id, -3);
    await svc.editar(id, { ...coca, nombre: 'Coca-Cola', cantidad: 7 });

    expect(productos().map(p => [p.nombre, p.cantidad, p.pendiente])).toEqual([
      ['Coca-Cola', 7, true],
      ['Leche 1L', 2, true]
    ]);
    expect(svc.estado().pendientes).toBe(3);
    expect(servidor.filas.size).toBe(1); // el servidor aún no sabe nada
    expect(servidor.filas.get(id)!.cantidad).toBe(10);
  });

  test('al volver la conexión se sincroniza todo en orden', async () => {
    const { svc, servidor, productos, conectar, avisos } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await conectar(false);
    await svc.crear({ nombre: 'Leche 1L', codigo_barras: null, cantidad: 2, stock_minimo: 4 });
    await svc.ajustar(id, -3);
    await svc.editar(id, { ...coca, nombre: 'Coca-Cola', cantidad: 7 });

    await conectar(true);

    expect(svc.estado().pendientes).toBe(0);
    expect(servidor.filas.size).toBe(2);
    expect(servidor.filas.get(id)).toMatchObject({ nombre: 'Coca-Cola', cantidad: 7 });
    expect(productos().every(p => !p.pendiente)).toBe(true);
    expect(avisos.some(a => a.startsWith('exito') && a.includes('sincronizado'))).toBe(true);
  });

  test('la cola sobrevive a cerrar la app', async () => {
    const servidor = crearServidor();
    const red = crearRed(false);
    servidor.setOnline(false);
    const almacen = crearAlmacenMemoria();
    const a = new InventarioService('u1', { api: servidor.api, almacen, red: red.red, ahora });
    await a.iniciar();
    await a.crear(coca);
    a.detener();

    // "Se reabre la app" con el mismo almacenamiento
    const b = new InventarioService('u1', { api: servidor.api, almacen, red: red.red, ahora });
    await b.iniciar();
    expect(b.estado().productos[0]).toMatchObject({ nombre: 'Coca-Cola 600ml', pendiente: true });
    expect(b.estado().cargaInicial).toBe(false);

    servidor.setOnline(true);
    red.cambiar(true);
    await b.sincronizar();
    expect(servidor.filas.size).toBe(1);
  });

  test('ventas sin internet en dos celulares se suman (no se pisan)', async () => {
    const servidor = crearServidor();
    const id = 'p1';
    servidor.filas.set(id, { id, nombre: 'Coca', codigo_barras: null, cantidad: 10, stock_minimo: 5, foto_url: null, updated_at: '2026-11-28T00:00:00Z' });
    const celular = async () => {
      const red = crearRed(true);
      const s = new InventarioService('u1', { api: servidor.api, almacen: crearAlmacenMemoria(), red: red.red, ahora });
      await s.iniciar();
      return { s, red };
    };
    const c1 = await celular();
    const c2 = await celular();
    servidor.setOnline(false);
    c1.red.cambiar(false);
    c2.red.cambiar(false);
    await c1.s.ajustar(id, -1);
    await c2.s.ajustar(id, -1);
    servidor.setOnline(true);
    c1.red.cambiar(true);
    c2.red.cambiar(true);
    await c1.s.sincronizar();
    await c2.s.sincronizar();
    expect(servidor.filas.get(id)!.cantidad).toBe(8);
  });

  test('reintentar un envío que sí llegó no lo duplica', async () => {
    const { svc, servidor, productos } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    // El servidor aplica el movimiento pero la respuesta se pierde
    const original = servidor.api.registrarMovimiento;
    let primera = true;
    servidor.api.registrarMovimiento = async (...args) => {
      const r = await original(...args);
      if (primera) {
        primera = false;
        throw new ErrorApi('Sin conexión con el servidor.', true);
      }
      return r;
    };
    await svc.ajustar(id, -1);
    expect(svc.estado().pendientes).toBe(1);
    await svc.sincronizar();
    expect(servidor.filas.get(id)!.cantidad).toBe(9);
    expect(svc.estado().pendientes).toBe(0);
  });

  test('crear y borrar sin internet: el servidor nunca se entera', async () => {
    const { svc, servidor, productos, conectar } = await montar({ online: false });
    await svc.crear(coca);
    await svc.eliminar(productos()[0].id);
    expect(svc.estado().pendientes).toBe(0);
    servidor.llamadas.length = 0;
    await conectar(true);
    expect(servidor.llamadas.filter(l => l !== 'GET')).toEqual([]);
  });

  test('borrar sin internet un producto que ya existía no "revive" al sincronizar', async () => {
    const { svc, servidor, productos, conectar } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await conectar(false);
    await svc.ajustar(id, -1);
    await svc.eliminar(id);
    expect(svc.estado().pendientes).toBe(1); // solo el borrado
    await conectar(true);
    expect(servidor.filas.size).toBe(0);
    expect(productos()).toHaveLength(0);
  });

  test('foto tomada sin internet se ve de inmediato y se sube después', async () => {
    const { svc, servidor, productos, conectar } = await montar({ online: false });
    await svc.crear(coca, 'data:image/jpeg;base64,BBBB');
    expect(productos()[0].foto_local).toBe('data:image/jpeg;base64,BBBB');
    await conectar(true);
    expect(servidor.llamadas).toContain('UPLOAD');
    expect(productos()[0]).toMatchObject({ foto_local: null, pendiente: false });
    expect(productos()[0].foto_url).toMatch(/storage/);
  });
});

describe('conflictos', () => {
  test('gana el cambio más reciente', async () => {
    const { svc, servidor, productos, conectar, avisos } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await conectar(false);
    await svc.editar(id, { ...coca, nombre: 'Edición vieja (offline)' }); // hecha a las 12:00:0x
    // Otro dispositivo editó después
    servidor.filas.set(id, { ...servidor.filas.get(id)!, nombre: 'Edición nueva', updated_at: '2026-11-28T13:00:00.000Z' });
    await conectar(true);
    expect(productos()[0].nombre).toBe('Edición nueva');
    expect(avisos.some(a => a.includes('cambio más reciente'))).toBe(true);
  });

  test('editar sin internet un producto que otro dispositivo borró no lo recrea', async () => {
    const { svc, servidor, productos, conectar } = await montar();
    await svc.crear(coca);
    const id = productos()[0].id;
    await conectar(false);
    await svc.editar(id, { ...coca, nombre: 'X', cantidad: 3 });
    servidor.filas.delete(id);
    await conectar(true);
    expect(svc.estado().pendientes).toBe(0);
    expect(productos()).toHaveLength(0);
  });

  test('un error de datos no bloquea la cola: se avisa y se sigue', async () => {
    const { svc, servidor, conectar, avisos } = await montar({ online: false });
    await svc.crear({ ...coca, nombre: 'Malo' });
    await svc.crear({ ...coca, nombre: 'Bueno', codigo_barras: null });
    const original = servidor.api.crear;
    servidor.api.crear = async p => {
      if (p.nombre === 'Malo') throw new ErrorApi('Ya tienes otro producto con ese código de barras.', false, '23505');
      return original(p);
    };
    await conectar(true);
    expect([...servidor.filas.values()].map(p => p.nombre)).toEqual(['Bueno']);
    expect(avisos.some(a => a.startsWith('error') && a.includes('código de barras'))).toBe(true);
    expect(svc.estado().pendientes).toBe(0);
  });
});

describe('aplicarCola', () => {
  test('combina servidor + cambios pendientes', () => {
    const base: Producto[] = [{ id: 'a', nombre: 'Arroz', codigo_barras: null, cantidad: 5, stock_minimo: 2, foto_url: null, updated_at: 't' }];
    const cola: Operacion[] = [
      { opId: '1', tipo: 'movimiento', productoId: 'a', delta: -2, realizadoEn: 't' },
      { opId: '2', tipo: 'crear', producto: { ...base[0], id: 'b', nombre: 'Azúcar' } }
    ];
    const v = aplicarCola(base, cola);
    expect(v.map(p => [p.nombre, p.cantidad, p.pendiente])).toEqual([
      ['Arroz', 3, true],
      ['Azúcar', 5, true]
    ]);
  });
});
