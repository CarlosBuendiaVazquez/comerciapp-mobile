import React, { useEffect, useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonSpinner, IonTitle, IonToolbar } from '@ionic/react';
import { barcodeOutline, cameraOutline, closeOutline, folderOpenOutline, imageOutline, informationCircleOutline, saveOutline, trashOutline } from 'ionicons/icons';
import { CATEGORIAS_PRODUCTO, type DatosProducto, type ProductoVista } from '../models/producto';
import type { Tienda } from '../models/perfil';
import { comprimirImagen } from '../utils/imagen';
import { leerPrecio } from '../utils/formato';
import { escanearCodigo } from '../services/escaner';

interface Props {
  isOpen: boolean;
  producto: ProductoVista | null;
  esAdmin: boolean;
  tiendas: Tienda[];
  tiendaInicial?: string | null;
  codigoInicial?: string;
  nombreInicial?: string;
  categoriaInicial?: string;
  fotoInicial?: string | null;
  onCerrar: () => void;
  onGuardar: (datos: DatosProducto, fotoDataUrl: string | null) => Promise<void>;
}

type Campos = {
  nombre: string;
  codigo_barras: string;
  categoria: string;
  cantidad: string;
  stock_minimo: string;
  tienda_id: string;
  precio_venta: string;
  precio_costo: string;
};
type Errores = Partial<Record<keyof Campos | 'foto', string>>;

const VACIO: Campos = { nombre: '', codigo_barras: '', categoria: 'General', cantidad: '0', stock_minimo: '5', tienda_id: '', precio_venta: '', precio_costo: '' };

// eslint-disable-next-line react-refresh/only-export-components
export const validarProducto = (c: Campos, opciones: { esAdmin?: boolean; nuevo?: boolean; activo?: boolean } = {}): Errores => {
  const e: Errores = {};
  const nombre = c.nombre.trim();
  if (!nombre) e.nombre = 'Escribe el nombre del producto.';
  else if (nombre.length > 80) e.nombre = 'Máximo 80 caracteres.';
  if (c.codigo_barras.trim() && !/^[0-9A-Za-z-]{4,32}$/.test(c.codigo_barras.trim()))
    e.codigo_barras = 'Usa solo números o letras (4 a 32).';
  if (!c.categoria.trim()) e.categoria = 'Elige una categoría.';
  const cantidad = Number(c.cantidad);
  if (c.cantidad.trim() === '' || !Number.isInteger(cantidad) || cantidad < 0) e.cantidad = 'Usa un número entero (0 o más).';
  const minimo = Number(c.stock_minimo);
  if (c.stock_minimo.trim() === '' || !Number.isInteger(minimo) || minimo < 0) e.stock_minimo = 'Usa un número entero (0 o más).';

  if (opciones.esAdmin) {
    if (opciones.nuevo && !c.tienda_id) e.tienda_id = 'Elige la tienda.';
    const venta = leerPrecio(c.precio_venta);
    if (Number.isNaN(venta) || (venta != null && venta < 0)) e.precio_venta = 'Escribe un precio válido.';
    else if (opciones.activo && (venta == null || venta <= 0)) e.precio_venta = 'Un producto activo necesita precio de venta.';
    const costo = leerPrecio(c.precio_costo);
    if (Number.isNaN(costo) || (costo != null && costo < 0)) e.precio_costo = 'Escribe un costo válido.';
  }
  return e;
};

const ProductoFormModal: React.FC<Props> = ({
  isOpen,
  producto,
  esAdmin,
  tiendas,
  tiendaInicial,
  codigoInicial = '',
  nombreInicial = '',
  categoriaInicial = 'General',
  fotoInicial = null,
  onCerrar,
  onGuardar
}) => {
  const [campos, setCampos] = useState<Campos>(VACIO);
  const [foto, setFoto] = useState<string | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const nombreRef = useRef<HTMLInputElement>(null);
  const camaraRef = useRef<HTMLInputElement>(null);
  const galeriaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrores({});
    setErrorGeneral(null);
    setFoto(producto ? null : fotoInicial);
    setCampos(
      producto
        ? {
            nombre: producto.nombre,
            codigo_barras: producto.codigo_barras ?? '',
            categoria: producto.categoria?.trim() || 'General',
            cantidad: String(producto.cantidad),
            stock_minimo: String(producto.stock_minimo),
            tienda_id: producto.tienda_id,
            precio_venta: producto.precio_venta != null ? String(producto.precio_venta) : '',
            precio_costo: producto.precio_costo != null ? String(producto.precio_costo) : ''
          }
        : {
            ...VACIO,
            nombre: nombreInicial,
            codigo_barras: codigoInicial,
            categoria: categoriaInicial || 'General',
            cantidad: nombreInicial ? '1' : '0',
            tienda_id: tiendaInicial ?? (tiendas.length === 1 ? tiendas[0].id : '')
          }
    );
  }, [isOpen, producto, tiendaInicial, tiendas, codigoInicial, nombreInicial, categoriaInicial, fotoInicial]);

  const set = (k: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setCampos(c => ({ ...c, [k]: e.target.value }));
    if (errores[k]) setErrores(er => ({ ...er, [k]: undefined }));
  };

  const handleEscanearCodigo = async () => {
    setErrorGeneral(null);
    try {
      const codigo = await escanearCodigo();
      if (codigo) {
        setCampos(c => ({ ...c, codigo_barras: codigo }));
        setErrores(er => ({ ...er, codigo_barras: undefined }));
      }
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo escanear el código.');
    }
  };

  const elegirFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    try {
      setFoto(await comprimirImagen(archivo));
      setErrores(er => ({ ...er, foto: undefined }));
    } catch (err) {
      setErrores(er => ({ ...er, foto: (err as Error).message }));
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validarProducto(campos, { esAdmin, nuevo: !producto, activo: producto?.estado === 'activo' });
    setErrores(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`prod-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setGuardando(true);
    setErrorGeneral(null);
    try {
      const datos: DatosProducto = {
        nombre: campos.nombre.trim(),
        codigo_barras: campos.codigo_barras.trim() || null,
        categoria: campos.categoria || 'General',
        cantidad: Number(campos.cantidad),
        stock_minimo: Number(campos.stock_minimo)
      };
      if (esAdmin) {
        datos.tienda_id = campos.tienda_id || undefined;
        datos.precio_venta = leerPrecio(campos.precio_venta);
        datos.precio_costo = leerPrecio(campos.precio_costo);
      }
      await onGuardar(datos, foto);
      onCerrar();
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const vistaFoto = foto ?? producto?.foto_local ?? producto?.foto_url ?? null;

  // Si un producto existente tiene una categoría heredada fuera de la lista fija, la mostramos para no perderla
  const opcionesCategoria = (CATEGORIAS_PRODUCTO as readonly string[]).includes(campos.categoria)
    ? CATEGORIAS_PRODUCTO
    : ([campos.categoria, ...CATEGORIAS_PRODUCTO] as const);

  const campo = (k: keyof Campos, etiqueta: string, props: React.InputHTMLAttributes<HTMLInputElement>, ayuda?: string, requerido = false) => (
    <div className="ca-campo">
      <label htmlFor={`prod-${k}`}>
        {etiqueta} {requerido && <span className="ca-req" aria-hidden="true">*</span>}
      </label>
      <input
        id={`prod-${k}`}
        value={campos[k]}
        onChange={set(k)}
        aria-invalid={!!errores[k]}
        aria-required={requerido}
        aria-describedby={errores[k] ? `prod-${k}-error` : ayuda ? `prod-${k}-ayuda` : undefined}
        {...props}
      />
      {errores[k] ? (
        <span id={`prod-${k}-error`} className="ca-campo__error">{errores[k]}</span>
      ) : (
        ayuda && <span id={`prod-${k}-ayuda`} className="ca-campo__ayuda">{ayuda}</span>
      )}
    </div>
  );

  const enfocarAlAbrir = () => {
    if (!producto && nombreInicial) {
      const el = document.getElementById('prod-cantidad') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    } else {
      nombreRef.current?.focus();
    }
  };

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onCerrar} onDidPresent={enfocarAlAbrir}>
      <IonHeader>
        <IonToolbar className="ca-header-toolbar">
          <IonTitle style={{ fontSize: 20, fontWeight: 800 }}>{producto ? 'Editar producto' : 'Nuevo producto'}</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onCerrar} aria-label="Cerrar formulario">
              <IonIcon icon={closeOutline} style={{ fontSize: 28 }} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ca-content">
        <form className="ca-modal-cuerpo ca-form" onSubmit={onSubmit} noValidate data-testid="form-producto">
          {errorGeneral && <div className="ca-aviso ca-aviso--error" role="alert">{errorGeneral}</div>}

          {!esAdmin && !producto && (
            <div className="ca-aviso ca-aviso--info">
              <IonIcon icon={informationCircleOutline} aria-hidden="true" />
              <span>Se guardará en borrador en tu tienda asignada. El Administrador le pondrá precio; hasta entonces no aparece en el inventario ni se vende.</span>
            </div>
          )}

          {/* Foto */}
          <div className="ca-campo">
            <span style={{ fontSize: 16, fontWeight: 700 }}>Foto (opcional)</span>
            <div className="ca-foto-campo">
              <div className="ca-foto">
                {vistaFoto ? <img src={vistaFoto} alt="Foto del producto" /> : <IonIcon icon={imageOutline} aria-hidden="true" />}
              </div>
              <div className="ca-foto-campo__botones">
                <input ref={camaraRef} id="prod-foto-camara" type="file" accept="image/*" capture="environment" onChange={elegirFoto} />
                <input ref={galeriaRef} id="prod-foto-galeria" type="file" accept="image/*" onChange={elegirFoto} />
                <button type="button" className="ca-btn ca-btn--secundario ca-btn--chico" onClick={() => camaraRef.current?.click()}>
                  <IonIcon icon={cameraOutline} aria-hidden="true" />
                  Tomar foto
                </button>
                <button type="button" className="ca-btn ca-btn--secundario ca-btn--chico" onClick={() => galeriaRef.current?.click()}>
                  <IonIcon icon={folderOpenOutline} aria-hidden="true" />
                  Elegir de galería
                </button>
                {foto && (
                  <button type="button" className="ca-btn ca-btn--peligro ca-btn--chico" onClick={() => setFoto(null)}>
                    <IonIcon icon={trashOutline} aria-hidden="true" /> Quitar
                  </button>
                )}
              </div>
            </div>
            {errores.foto && <span className="ca-campo__error">{errores.foto}</span>}
          </div>

          <div className="ca-campo">
            <label htmlFor="prod-nombre">
              Nombre del producto <span className="ca-req" aria-hidden="true">*</span>
            </label>
            <input
              ref={nombreRef}
              id="prod-nombre"
              value={campos.nombre}
              onChange={set('nombre')}
              maxLength={80}
              autoComplete="off"
              aria-required
              aria-invalid={!!errores.nombre}
              aria-describedby={errores.nombre ? 'prod-nombre-error' : undefined}
            />
            {errores.nombre && <span id="prod-nombre-error" className="ca-campo__error">{errores.nombre}</span>}
          </div>

          {esAdmin && !producto && (
            <div className="ca-campo">
              <label htmlFor="prod-tienda_id">
                Tienda <span className="ca-req" aria-hidden="true">*</span>
              </label>
              <select id="prod-tienda_id" value={campos.tienda_id} onChange={set('tienda_id')} aria-invalid={!!errores.tienda_id}>
                <option value="">Elige una tienda…</option>
                {tiendas.map(t => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
              {errores.tienda_id && <span className="ca-campo__error">{errores.tienda_id}</span>}
            </div>
          )}

          <div className="ca-campo">
            <label htmlFor="prod-codigo_barras">Código de barras</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="prod-codigo_barras"
                value={campos.codigo_barras}
                onChange={set('codigo_barras')}
                inputMode="numeric"
                autoComplete="off"
                maxLength={32}
                style={{ flex: 1 }}
                aria-invalid={!!errores.codigo_barras}
                aria-describedby={errores.codigo_barras ? 'prod-codigo_barras-error' : 'prod-codigo_barras-ayuda'}
              />
              <button
                type="button"
                className="ca-btn ca-btn--secundario"
                onClick={handleEscanearCodigo}
                aria-label="Escanear código de barras"
                style={{ paddingInline: 14, flexShrink: 0 }}
              >
                <IonIcon icon={barcodeOutline} aria-hidden="true" />
                Escanear
              </button>
            </div>
            {errores.codigo_barras ? (
              <span id="prod-codigo_barras-error" className="ca-campo__error">{errores.codigo_barras}</span>
            ) : (
              <span id="prod-codigo_barras-ayuda" className="ca-campo__ayuda">Opcional. Ej. 7501055300075</span>
            )}
          </div>

          <div className="ca-campo">
            <label htmlFor="prod-categoria">
              Categoría <span className="ca-req" aria-hidden="true">*</span>
            </label>
            <select
              id="prod-categoria"
              value={campos.categoria}
              onChange={set('categoria')}
              aria-invalid={!!errores.categoria}
            >
              {opcionesCategoria.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            {errores.categoria && <span className="ca-campo__error">{errores.categoria}</span>}
          </div>

          <div className="ca-fila-2">
            {campo('cantidad', 'Piezas', { type: 'number', inputMode: 'numeric', min: 0, step: 1 }, undefined, true)}
            {campo('stock_minimo', 'Stock mínimo', { type: 'number', inputMode: 'numeric', min: 0, step: 1 }, 'Avisa al llegar aquí', true)}
          </div>

          {esAdmin && (
            <div className="ca-fila-2">
              {campo('precio_venta', 'Precio de venta', { inputMode: 'decimal', placeholder: '0.00' },
                producto ? undefined : 'Con precio queda activo; sin precio, en borrador')}
              {campo('precio_costo', 'Costo', { inputMode: 'decimal', placeholder: '0.00' }, 'Solo lo ve el Administrador')}
            </div>
          )}

          <div className="ca-modal-pie">
            <button type="button" className="ca-btn ca-btn--secundario" onClick={onCerrar} disabled={guardando}>
              Cancelar
            </button>
            <button type="submit" className="ca-btn ca-btn--primario" disabled={guardando}>
              {guardando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={saveOutline} aria-hidden="true" />}
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </IonContent>
    </IonModal>
  );
};

export default ProductoFormModal;