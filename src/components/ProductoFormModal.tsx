import React, { useEffect, useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonSpinner, IonTitle, IonToolbar } from '@ionic/react';
import { cameraOutline, closeOutline, imageOutline, saveOutline, trashOutline } from 'ionicons/icons';
import type { DatosProducto, ProductoVista } from '../models/producto';
import { comprimirImagen } from '../utils/imagen';

interface Props {
  isOpen: boolean;
  producto: ProductoVista | null; // null = nuevo
  onCerrar: () => void;
  /** Debe lanzar error si no se pudo guardar (se muestra en el formulario). */
  onGuardar: (datos: DatosProducto, fotoDataUrl: string | null) => Promise<void>;
}

type Campos = { nombre: string; codigo_barras: string; cantidad: string; stock_minimo: string };
type Errores = Partial<Record<keyof Campos | 'foto', string>>;

const VACIO: Campos = { nombre: '', codigo_barras: '', cantidad: '0', stock_minimo: '5' };

// eslint-disable-next-line react-refresh/only-export-components
export const validarProducto = (c: Campos): Errores => {
  const e: Errores = {};
  const nombre = c.nombre.trim();
  if (!nombre) e.nombre = 'Escribe el nombre del producto.';
  else if (nombre.length > 80) e.nombre = 'Máximo 80 caracteres.';
  if (c.codigo_barras.trim() && !/^[0-9A-Za-z-]{4,32}$/.test(c.codigo_barras.trim()))
    e.codigo_barras = 'Usa solo números o letras (4 a 32).';
  const cantidad = Number(c.cantidad);
  if (c.cantidad.trim() === '' || !Number.isInteger(cantidad) || cantidad < 0) e.cantidad = 'Usa un número entero (0 o más).';
  const minimo = Number(c.stock_minimo);
  if (c.stock_minimo.trim() === '' || !Number.isInteger(minimo) || minimo < 0) e.stock_minimo = 'Usa un número entero (0 o más).';
  return e;
};

const ProductoFormModal: React.FC<Props> = ({ isOpen, producto, onCerrar, onGuardar }) => {
  const [campos, setCampos] = useState<Campos>(VACIO);
  const [foto, setFoto] = useState<string | null>(null); // nueva foto elegida (data URL)
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const nombreRef = useRef<HTMLInputElement>(null);
  const archivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrores({});
    setErrorGeneral(null);
    setFoto(null);
    setCampos(
      producto
        ? {
            nombre: producto.nombre,
            codigo_barras: producto.codigo_barras ?? '',
            cantidad: String(producto.cantidad),
            stock_minimo: String(producto.stock_minimo)
          }
        : VACIO
    );
  }, [isOpen, producto]);

  const set = (k: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setCampos(c => ({ ...c, [k]: e.target.value }));
    if (errores[k]) setErrores(er => ({ ...er, [k]: undefined }));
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
    const errs = validarProducto(campos);
    setErrores(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`prod-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setGuardando(true);
    setErrorGeneral(null);
    try {
      await onGuardar(
        {
          nombre: campos.nombre.trim(),
          codigo_barras: campos.codigo_barras.trim() || null,
          cantidad: Number(campos.cantidad),
          stock_minimo: Number(campos.stock_minimo)
        },
        foto
      );
      onCerrar();
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const vistaFoto = foto ?? producto?.foto_local ?? producto?.foto_url ?? null;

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

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onCerrar} onDidPresent={() => nombreRef.current?.focus()}>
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

          {/* Foto */}
          <div className="ca-campo">
            <span style={{ fontSize: 16, fontWeight: 700 }}>Foto (opcional)</span>
            <div className="ca-foto-campo">
              <div className="ca-foto" aria-hidden={!vistaFoto}>
                {vistaFoto ? <img src={vistaFoto} alt="Foto del producto" /> : <IonIcon icon={imageOutline} aria-hidden="true" />}
              </div>
              <div className="ca-foto-campo__botones">
                <input ref={archivoRef} id="prod-foto" type="file" accept="image/*" capture="environment" onChange={elegirFoto} />
                <button type="button" className="ca-btn ca-btn--secundario ca-btn--chico" onClick={() => archivoRef.current?.click()}>
                  <IonIcon icon={cameraOutline} aria-hidden="true" />
                  {vistaFoto ? 'Cambiar foto' : 'Tomar o elegir foto'}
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

          {campo('codigo_barras', 'Código de barras', { inputMode: 'numeric', autoComplete: 'off', maxLength: 32 }, 'Opcional. Ej. 7501055300075')}

          <div className="ca-fila-2">
            {campo('cantidad', 'Piezas', { type: 'number', inputMode: 'numeric', min: 0, step: 1 }, undefined, true)}
            {campo('stock_minimo', 'Stock mínimo', { type: 'number', inputMode: 'numeric', min: 0, step: 1 }, 'Avisa al llegar aquí', true)}
          </div>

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
