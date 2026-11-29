/**
 * Inventario offline-first.
 *
 * Cómo funciona
 *  1. Toda acción (crear, editar, ±stock, foto, eliminar) se guarda primero en el celular
 *     como una "operación" en una cola, y la pantalla se actualiza al instante.
 *  2. Si hay internet, la cola se envía en orden. Si no, espera.
 *  3. Al volver la conexión (@capacitor/network) se envía lo pendiente y se descarga
 *     la versión del servidor.
 *  4. Lo que ve la pantalla = último estado del servidor + operaciones pendientes.
 *
 * Esta clase no depende de React ni de Ionic: se puede probar con dependencias falsas.
 */
import type { CambiosProducto, DatosProducto, Producto, ProductoVista } from '../models/producto';
import { permisos, type Rol, type Tienda } from '../models/perfil';
import type { ProductosApi } from './productosApi';
import type { AlmacenLocal } from './almacenLocal';
import type { MonitorRed } from './red';
import { esErrorDeRed, ErrorApi } from './errores';
import { nuevoId } from '../utils/id';

/* ------------------------------------------------------------------ */
/* Operaciones de la cola                                              */
/* ------------------------------------------------------------------ */

export type Operacion =
  | { opId: string; tipo: 'crear'; producto: Producto }
  | { opId: string; tipo: 'editar'; productoId: string; cambios: CambiosProducto; updatedAt: string }
  | { opId: string; tipo: 'movimiento'; productoId: string; delta: number; realizadoEn: string }
  | { opId: string; tipo: 'foto'; productoId: string; dataUrl: string; updatedAt: string }
  | { opId: string; tipo: 'costo'; productoId: string; precioCosto: number; updatedAt: string }
  | { opId: string; tipo: 'eliminar'; productoId: string };

const idProducto = (op: Operacion) => (op.tipo === 'crear' ? op.producto.id : op.productoId);

/** Aplica las operaciones pendientes sobre el estado del servidor (función pura). */
export const aplicarCola = (servidor: Producto[], cola: Operacion[]): ProductoVista[] => {
  const mapa = new Map<string, ProductoVista>();
  for (const p of servidor) mapa.set(p.id, { ...p, pendiente: false, foto_local: null });

  for (const op of cola) {
    const id = idProducto(op);
    const p = mapa.get(id);
    switch (op.tipo) {
      case 'crear':
        if (!p) mapa.set(id, { ...op.producto, pendiente: true, foto_local: null });
        break;
      case 'editar':
        if (p) mapa.set(id, { ...p, ...op.cambios, updated_at: op.updatedAt, pendiente: true });
        break;
      case 'movimiento':
        if (p) mapa.set(id, { ...p, cantidad: Math.max(0, p.cantidad + op.delta), pendiente: true });
        break;
      case 'foto':
        if (p) mapa.set(id, { ...p, foto_local: op.dataUrl, pendiente: true });
        break;
      case 'costo':
        if (p) mapa.set(id, { ...p, precio_costo: op.precioCosto, pendiente: true });
        break;
      case 'eliminar':
        mapa.delete(id);
        break;
    }
  }
  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
};

/* ------------------------------------------------------------------ */
/* Estado que consume la pantalla                                      */
/* ------------------------------------------------------------------ */

export interface EstadoInventario {
  /** Todos los productos que el rol puede ver (activos y en borrador). */
  productos: ProductoVista[];
  /** Tiendas visibles para el rol (para nombres y filtros). */
  tiendas: Tienda[];
  /** Primera carga sin nada guardado en el celular → mostrar skeleton. */
  cargaInicial: boolean;
  sincronizando: boolean;
  conectado: boolean;
  /** Cambios guardados en el celular que aún no llegan al servidor. */
  pendientes: number;
  ultimaSincronizacion: string | null;
}

export interface Aviso {
  tipo: 'exito' | 'info' | 'error';
  mensaje: string;
}

export interface ResultadoGuardado {
  /** true = ya está en el servidor; false = quedó guardado en el celular. */
  enServidor: boolean;
}

export interface Dependencias {
  api: ProductosApi;
  almacen: AlmacenLocal;
  red: MonitorRed;
  ahora?: () => string;
  /** Espera antes de reintentar cuando el servidor no responde (ms). */
  reintentoMs?: number;
}

type Motivo = 'local' | 'reconexion' | 'manual' | 'inicio';

/** Quién usa el inventario: define qué acciones se permiten y en qué tienda se crea. */
export interface ContextoUsuario {
  rol: Rol;
  tiendaId: string | null;
}

const sinPermiso = (accion: string) => new ErrorApi(`Tu rol no permite ${accion}.`, false, '42501');

export class InventarioService {
  private servidor: Producto[] = [];
  private tiendas: Tienda[] = [];
  private cola: Operacion[] = [];
  /** Pendientes de precio ya avisados al admin (null = aún no se carga la lista). */
  private pendientesAvisados: Set<string> | null = null;
  private conectado = true;
  private cargaInicial = true;
  private sincronizando = false;
  private ultimaSincronizacion: string | null = null;

  private enCurso: Promise<void> | null = null;
  /** Operación que se está enviando en este momento. */
  private enVuelo: Operacion | null = null;
  private repetir = false;
  private version = 0;
  private timerReintento: ReturnType<typeof setTimeout> | null = null;
  private timerRealtime: ReturnType<typeof setTimeout> | null = null;
  private limpiezas: Array<() => void> = [];
  private oyentes = new Set<(e: EstadoInventario) => void>();
  private oyentesAvisos = new Set<(a: Aviso) => void>();
  private readonly ahora: () => string;
  /** Evita que un iniciar() viejo siga corriendo tras detener() (React StrictMode monta dos veces). */
  private generacion = 0;

  constructor(
    private readonly usuarioId: string,
    private readonly deps: Dependencias,
    private readonly contexto: ContextoUsuario = { rol: 'admin', tiendaId: null }
  ) {
    this.ahora = deps.ahora ?? (() => new Date().toISOString());
  }

  private get puede() {
    return permisos(this.contexto.rol);
  }

  /* ---------------- Ciclo de vida ---------------- */

  private clave(nombre: string) {
    return `comerciapp:${this.usuarioId}:${nombre}`;
  }

  async iniciar(): Promise<void> {
    const { almacen, red, api } = this.deps;
    const gen = ++this.generacion;
    const servidor = await almacen.leer<Producto[]>(this.clave('productos'), []);
    const cola = await almacen.leer<Operacion[]>(this.clave('cola'), []);
    const ultima = await almacen.leer<string | null>(this.clave('ultimaSync'), null);
    const tiendas = await almacen.leer<Tienda[]>(this.clave('tiendas'), []);
    const conectado = await red.conectado();
    if (gen !== this.generacion) return;
    this.servidor = servidor;
    this.cola = cola;
    this.ultimaSincronizacion = ultima;
    this.tiendas = tiendas;
    // Si ya había datos guardados, se muestran de inmediato (sin skeleton)
    this.cargaInicial = this.servidor.length === 0 && this.ultimaSincronizacion === null;
    this.conectado = conectado;
    this.emitir();

    this.limpiezas.push(
      red.escuchar(conectado => {
        const antes = this.conectado;
        this.conectado = conectado;
        this.emitir();
        if (conectado && !antes) {
          this.aviso('info', this.cola.length ? 'Conexión recuperada. Sincronizando…' : 'Conexión recuperada.');
          void this.sincronizar('reconexion');
        } else if (!conectado && antes) {
          this.aviso('info', 'Sin internet. Los cambios se guardan en el celular.');
        }
      })
    );

    this.limpiezas.push(
      api.escucharCambios(() => {
        // Cambio hecho en otro dispositivo: se descarga (agrupando ráfagas)
        if (this.timerRealtime) clearTimeout(this.timerRealtime);
        this.timerRealtime = setTimeout(() => {
          if (!this.sincronizando) void this.refrescar();
        }, 400);
      })
    );

    if (this.conectado) await this.sincronizar('inicio');
    if (gen !== this.generacion) return;
    this.cargaInicial = false;
    this.emitir();
  }

  detener() {
    this.generacion++;
    this.limpiezas.forEach(f => f());
    this.limpiezas = [];
    if (this.timerReintento) clearTimeout(this.timerReintento);
    if (this.timerRealtime) clearTimeout(this.timerRealtime);
    this.oyentes.clear();
    this.oyentesAvisos.clear();
  }

  /** Borra los datos locales de este usuario (al cerrar sesión). */
  async borrarDatosLocales() {
    await Promise.all(['productos', 'cola', 'ultimaSync', 'tiendas'].map(n => this.deps.almacen.borrar(this.clave(n))));
  }

  /* ---------------- Suscripciones ---------------- */

  suscribir(fn: (e: EstadoInventario) => void): () => void {
    this.oyentes.add(fn);
    fn(this.estado());
    return () => this.oyentes.delete(fn);
  }

  alAvisar(fn: (a: Aviso) => void): () => void {
    this.oyentesAvisos.add(fn);
    return () => this.oyentesAvisos.delete(fn);
  }

  estado(): EstadoInventario {
    return {
      productos: aplicarCola(this.servidor, this.cola),
      tiendas: this.tiendas,
      cargaInicial: this.cargaInicial,
      sincronizando: this.sincronizando,
      conectado: this.conectado,
      pendientes: this.cola.length,
      ultimaSincronizacion: this.ultimaSincronizacion
    };
  }

  private emitir() {
    const e = this.estado();
    this.oyentes.forEach(fn => fn(e));
  }

  private aviso(tipo: Aviso['tipo'], mensaje: string) {
    this.oyentesAvisos.forEach(fn => fn({ tipo, mensaje }));
  }

  /* ---------------- Acciones (las usa la pantalla) ---------------- */

  private buscar(id: string) {
    return this.estado().productos.find(p => p.id === id);
  }

  private async encolar(...ops: Operacion[]): Promise<ResultadoGuardado> {
    this.cola.push(...ops);
    await this.persistirCola();
    this.emitir();
    if (!this.conectado) return { enServidor: false };
    await this.sincronizar('local');
    const ids = new Set(ops.map(o => o.opId));
    return { enServidor: !this.cola.some(o => ids.has(o.opId)) };
  }

  async crear(datos: DatosProducto, fotoDataUrl?: string | null): Promise<ResultadoGuardado> {
    if (!this.puede.editarProductos) throw sinPermiso('agregar productos');
    const tiendaId = this.contexto.rol === 'admin' ? datos.tienda_id ?? this.contexto.tiendaId : this.contexto.tiendaId;
    if (!tiendaId) throw new ErrorApi('Elige la tienda del producto.', false, '23514');

    const ahora = this.ahora();
    // Solo el admin pone precio. Lo que crea el gerente queda en borrador (pendiente_precio):
    // no se vende ni aparece en el inventario hasta que el admin lo active.
    const precio = this.puede.gestionarPrecios && datos.precio_venta != null && datos.precio_venta > 0 ? datos.precio_venta : null;
    const producto: Producto = {
      id: nuevoId(),
      tienda_id: tiendaId,
      nombre: datos.nombre.trim(),
      codigo_barras: datos.codigo_barras?.trim() || null,
      categoria: datos.categoria?.trim() || null,
      cantidad: Math.max(0, Math.trunc(datos.cantidad)),
      stock_minimo: Math.max(0, Math.trunc(datos.stock_minimo)),
      foto_url: null,
      precio_venta: precio,
      estado: precio != null ? 'activo' : 'pendiente_precio',
      updated_at: ahora,
      created_at: ahora,
      usuario_id: this.usuarioId
    };
    const ops: Operacion[] = [{ opId: nuevoId(), tipo: 'crear', producto }];
    if (this.puede.gestionarPrecios && datos.precio_costo != null)
      ops.push({ opId: nuevoId(), tipo: 'costo', productoId: producto.id, precioCosto: datos.precio_costo, updatedAt: ahora });
    if (fotoDataUrl) ops.push({ opId: nuevoId(), tipo: 'foto', productoId: producto.id, dataUrl: fotoDataUrl, updatedAt: ahora });
    return this.encolar(...ops);
  }

  async editar(id: string, datos: DatosProducto, fotoDataUrl?: string | null): Promise<ResultadoGuardado> {
    if (!this.puede.editarProductos) throw sinPermiso('editar productos');
    const actual = this.buscar(id);
    if (!actual) throw new ErrorApi('El producto ya no existe.', false, 'P0002');
    const ahora = this.ahora();
    const ops: Operacion[] = [];

    const cambios: CambiosProducto = {};
    const nombre = datos.nombre.trim();
    const codigo = datos.codigo_barras?.trim() || null;
    const categoria = datos.categoria?.trim() || null;
    if (nombre !== actual.nombre) cambios.nombre = nombre;
    if (codigo !== actual.codigo_barras) cambios.codigo_barras = codigo;
    if (categoria !== actual.categoria) cambios.categoria = categoria;
    if (datos.stock_minimo !== actual.stock_minimo) cambios.stock_minimo = Math.max(0, Math.trunc(datos.stock_minimo));

    if (this.puede.gestionarPrecios && datos.precio_venta !== undefined) {
      const precio = datos.precio_venta != null && datos.precio_venta > 0 ? datos.precio_venta : null;
      if (precio == null && actual.estado === 'activo')
        throw new ErrorApi('Un producto activo necesita precio de venta.', false, '23514');
      if (precio !== actual.precio_venta) cambios.precio_venta = precio;
    }
    if (Object.keys(cambios).length) ops.push({ opId: nuevoId(), tipo: 'editar', productoId: id, cambios, updatedAt: ahora });

    if (this.puede.gestionarPrecios && datos.precio_costo != null && datos.precio_costo !== actual.precio_costo)
      ops.push({ opId: nuevoId(), tipo: 'costo', productoId: id, precioCosto: datos.precio_costo, updatedAt: ahora });

    // La cantidad se manda como movimiento para que se sume con otros dispositivos
    const delta = Math.trunc(datos.cantidad) - actual.cantidad;
    if (delta !== 0) ops.push({ opId: nuevoId(), tipo: 'movimiento', productoId: id, delta, realizadoEn: ahora });

    if (fotoDataUrl) ops.push({ opId: nuevoId(), tipo: 'foto', productoId: id, dataUrl: fotoDataUrl, updatedAt: ahora });

    if (!ops.length) return { enServidor: !actual.pendiente };
    return this.encolar(...ops);
  }

  /** El admin pone precio (y costo) a un borrador y lo deja listo para vender. */
  async activar(id: string, precioVenta: number, precioCosto?: number | null): Promise<ResultadoGuardado> {
    if (!this.puede.gestionarPrecios) throw sinPermiso('poner precios ni activar productos');
    const actual = this.buscar(id);
    if (!actual) throw new ErrorApi('El producto ya no existe.', false, 'P0002');
    if (!(precioVenta > 0)) throw new ErrorApi('Escribe un precio de venta mayor a 0.', false, '23514');
    const ahora = this.ahora();
    const ops: Operacion[] = [
      { opId: nuevoId(), tipo: 'editar', productoId: id, cambios: { precio_venta: precioVenta, estado: 'activo' }, updatedAt: ahora }
    ];
    if (precioCosto != null) ops.push({ opId: nuevoId(), tipo: 'costo', productoId: id, precioCosto, updatedAt: ahora });
    return this.encolar(...ops);
  }

  async ajustar(id: string, delta: number): Promise<ResultadoGuardado> {
    if (!this.puede.ajustarStock) throw sinPermiso('actualizar el stock');
    const actual = this.buscar(id);
    if (!actual || delta === 0) return { enServidor: true };
    if (actual.cantidad + delta < 0) return { enServidor: true };
    return this.encolar({ opId: nuevoId(), tipo: 'movimiento', productoId: id, delta, realizadoEn: this.ahora() });
  }

  async eliminar(id: string): Promise<ResultadoGuardado> {
    if (!this.puede.eliminarProductos) throw sinPermiso('eliminar productos');
    // Si el alta nunca salió del celular, basta con olvidarla (salvo que se esté enviando justo ahora)
    const altaEnVuelo = this.enVuelo?.tipo === 'crear' && this.enVuelo.producto.id === id;
    const nuncaSubido = !altaEnVuelo && this.cola.some(o => o.tipo === 'crear' && o.producto.id === id);
    // Lo pendiente de ese producto ya no sirve
    this.cola = this.cola.filter(o => idProducto(o) !== id);
    if (nuncaSubido) {
      await this.persistirCola();
      this.emitir();
      return { enServidor: true };
    }
    return this.encolar({ opId: nuevoId(), tipo: 'eliminar', productoId: id });
  }

  /* ---------------- Sincronización ---------------- */

  /** Envía la cola en orden y luego descarga la versión del servidor. */
  sincronizar(motivo: Motivo = 'manual'): Promise<void> {
    if (this.enCurso) {
      this.repetir = true;
      return this.enCurso;
    }
    this.enCurso = this.procesarCola(motivo).finally(() => {
      this.enCurso = null;
    });
    return this.enCurso;
  }

  private async procesarCola(motivo: Motivo) {
    if (this.timerReintento) {
      clearTimeout(this.timerReintento);
      this.timerReintento = null;
    }
    this.sincronizando = true;
    this.emitir();

    const habiaPendientes = this.cola.length;
    let enviados = 0;
    let sinRed = false;

    do {
      this.repetir = false;
      while (this.cola.length && !sinRed) {
        const op = this.cola[0];
        this.enVuelo = op;
        try {
          await this.ejecutar(op);
          enviados++;
        } catch (e) {
          if (esErrorDeRed(e)) {
            sinRed = true;
            this.enVuelo = null;
            break;
          }
          // Error definitivo (datos inválidos, permisos…): se descarta para no bloquear la cola
          const nombre = this.buscar(idProducto(op))?.nombre;
          this.aviso('error', `${nombre ? `«${nombre}»: ` : ''}${(e as Error).message}`);
        }
        // Se quita por id (no con shift): mientras se enviaba, la cola pudo cambiar
        this.cola = this.cola.filter(o => o.opId !== op.opId);
        this.enVuelo = null;
        this.version++;
        await this.persistirCola();
        this.emitir();
      }
    } while (this.repetir && !sinRed);

    if (!sinRed) await this.refrescar();

    this.sincronizando = false;
    this.emitir();

    if (sinRed) {
      // El celular dice que hay red pero el servidor no responde: se reintenta solo
      this.timerReintento = setTimeout(() => void this.sincronizar('manual'), this.deps.reintentoMs ?? 15000);
      if (motivo === 'manual') this.aviso('error', 'No se pudo conectar con el servidor. Se reintentará automáticamente.');
    } else if (enviados > 0 && (motivo === 'reconexion' || motivo === 'manual' || (motivo === 'inicio' && habiaPendientes))) {
      this.aviso('exito', `${enviados} ${enviados === 1 ? 'cambio sincronizado' : 'cambios sincronizados'} con el servidor.`);
    }
  }

  private async ejecutar(op: Operacion) {
    const { api } = this.deps;
    switch (op.tipo) {
      case 'crear': {
        await api.crear(op.producto);
        this.actualizarServidor(op.producto.id, () => ({ ...op.producto }));
        return;
      }
      case 'editar': {
        const r = await api.actualizar(op.productoId, op.cambios, op.updatedAt);
        if (r) {
          this.actualizarServidor(op.productoId, p => ({ ...r, precio_costo: p?.precio_costo ?? null }));
        } else if (await api.obtener(op.productoId)) {
          const nombre = this.buscar(op.productoId)?.nombre ?? 'Un producto';
          this.aviso('info', `«${nombre}» tenía un cambio más reciente en otro dispositivo; se conservó ese.`);
        }
        return;
      }
      case 'movimiento': {
        try {
          const cantidad = await api.registrarMovimiento(op.opId, op.productoId, op.delta, op.realizadoEn);
          this.actualizarServidor(op.productoId, p => (p ? { ...p, cantidad } : null));
        } catch (e) {
          // Si otro dispositivo lo eliminó, el movimiento ya no aplica
          if (!(e instanceof ErrorApi && e.codigo === 'P0002')) throw e;
        }
        return;
      }
      case 'foto': {
        const tienda = this.buscar(op.productoId)?.tienda_id ?? this.contexto.tiendaId ?? 'sin-tienda';
        const url = await api.subirFoto(tienda, op.productoId, op.dataUrl);
        const r = await api.actualizar(op.productoId, { foto_url: url }, op.updatedAt);
        if (r) this.actualizarServidor(op.productoId, p => ({ ...r, precio_costo: p?.precio_costo ?? null }));
        return;
      }
      case 'costo': {
        await api.guardarCosto(op.productoId, op.precioCosto, op.updatedAt);
        this.actualizarServidor(op.productoId, p => (p ? { ...p, precio_costo: op.precioCosto } : null));
        return;
      }
      case 'eliminar': {
        await api.eliminar(op.productoId);
        this.servidor = this.servidor.filter(p => p.id !== op.productoId);
        await this.persistirServidor();
        return;
      }
    }
  }

  /** Refleja en la copia local del servidor lo que el servidor ya confirmó. */
  private actualizarServidor(id: string, fn: (p: Producto | undefined) => Producto | null) {
    const i = this.servidor.findIndex(p => p.id === id);
    const nuevo = fn(i >= 0 ? this.servidor[i] : undefined);
    if (nuevo == null) return;
    if (i >= 0) this.servidor[i] = nuevo;
    else this.servidor.push(nuevo);
    void this.persistirServidor();
  }

  /** Descarga la lista del servidor. */
  async refrescar(): Promise<void> {
    if (!this.conectado) return;
    const versionInicial = this.version;
    try {
      const { api } = this.deps;
      const [lista, tiendas, costos] = await Promise.all([
        api.listar(),
        api.listarTiendas(),
        this.puede.gestionarPrecios ? api.listarCostos() : Promise.resolve({} as Record<string, number>)
      ]);
      // Si mientras tanto se envió otro cambio, esta lista ya está vieja: se descarta
      if (this.version !== versionInicial) return void (await this.refrescar());
      this.servidor = lista.map(p => ({ ...p, precio_costo: costos[p.id] ?? null }));
      this.tiendas = tiendas;
      await this.deps.almacen.guardar(this.clave('tiendas'), tiendas);
      this.avisarPendientes();
      this.ultimaSincronizacion = this.ahora();
      await this.persistirServidor();
      await this.deps.almacen.guardar(this.clave('ultimaSync'), this.ultimaSincronizacion);
    } catch (e) {
      if (!esErrorDeRed(e)) this.aviso('error', (e as Error).message);
    } finally {
      this.emitir();
    }
  }

  /** Al Administrador le avisa de los productos nuevos que esperan precio. */
  private avisarPendientes() {
    if (!this.puede.gestionarPrecios) return;
    const pendientes = this.servidor.filter(p => p.estado === 'pendiente_precio');
    if (this.pendientesAvisados === null) {
      if (pendientes.length)
        this.aviso('info', `Hay ${pendientes.length} ${pendientes.length === 1 ? 'producto pendiente' : 'productos pendientes'} de precio.`);
    } else {
      // Los que creó el propio admin en este dispositivo no se avisan
      const nuevos = pendientes.filter(p => !this.pendientesAvisados!.has(p.id) && p.usuario_id !== this.usuarioId);
      if (nuevos.length === 1) this.aviso('info', `Nuevo producto pendiente de precio: ${nuevos[0].nombre}`);
      else if (nuevos.length > 1) this.aviso('info', `${nuevos.length} productos nuevos pendientes de precio.`);
    }
    this.pendientesAvisados = new Set(pendientes.map(p => p.id));
  }

  private persistirCola() {
    return this.deps.almacen.guardar(this.clave('cola'), this.cola);
  }

  private persistirServidor() {
    return this.deps.almacen.guardar(this.clave('productos'), this.servidor);
  }
}
