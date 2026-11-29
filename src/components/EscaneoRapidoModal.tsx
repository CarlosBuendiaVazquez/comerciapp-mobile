import React, { useEffect, useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonSpinner, IonTitle, IonToolbar } from '@ionic/react';
import { addOutline, closeOutline, imageOutline, removeOutline, saveOutline } from 'ionicons/icons';
import type { ProductoVista } from '../models/producto';

interface Props {
  producto: ProductoVista | null;
  onCerrar: () => void;
  onAjustar: (productoId: string, delta: number) => Promise<void>;
}

const formatoPrecio = (n: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(n) || 0);

const EscaneoRapidoModal: React.FC<Props> = ({ producto, onCerrar, onAjustar }) => {
  const [modo, setModo] = useState<'entrada' | 'salida'>('entrada');
  const [cantidad, setCantidad] = useState('1');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (producto) {
      setModo('entrada');
      setCantidad('1');
      setError(null);
    }
  }, [producto]);

  if (!producto) return null;

  const vistaFoto = producto.foto_local ?? producto.foto_url ?? null;
  const num = Math.max(0, Math.trunc(Number(cantidad) || 0));
  const delta = modo === 'entrada' ? num : -num;
  const nuevoTotal = Math.max(0, producto.cantidad + delta);
  const valido = num > 0 && (modo === 'entrada' || num <= producto.cantidad);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valido || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await onAjustar(producto.id, delta);
      onCerrar();
    } catch (err) {
      // Antes el error se perdía y la ventana se quedaba abierta sin explicación
      setError(err instanceof Error ? err.message : 'No se pudo guardar el ajuste.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <IonModal isOpen={!!producto} onDidDismiss={onCerrar} onDidPresent={() => inputRef.current?.select()}>
      <IonHeader>
        <IonToolbar className="ca-header-toolbar">
          <IonTitle style={{ fontSize: 20, fontWeight: 800 }}>Producto detectado</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onCerrar} aria-label="Cerrar">
              <IonIcon icon={closeOutline} style={{ fontSize: 28 }} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ca-content">
        <form className="ca-modal-cuerpo ca-form" onSubmit={guardar}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div className="ca-foto" style={{ width: 76, height: 76, flexShrink: 0 }}>
              {vistaFoto ? <img src={vistaFoto} alt={producto.nombre} /> : <IonIcon icon={imageOutline} aria-hidden="true" />}
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{producto.nombre}</h2>
              <p style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800 }}>
                {producto.precio_venta != null ? formatoPrecio(producto.precio_venta) : 'Sin precio (en revisión)'}
              </p>
              {producto.codigo_barras && (
                <p className="ca-texto-2" style={{ margin: '2px 0 0', fontSize: 14 }}>
                  Código: {producto.codigo_barras}
                </p>
              )}
              <p style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 700 }}>
                Stock actual: {producto.cantidad} {producto.cantidad === 1 ? 'pieza' : 'piezas'}
              </p>
            </div>
          </div>

          <div className="ca-chips" role="group" aria-label="Tipo de movimiento">
            <button type="button" className="ca-chip" aria-pressed={modo === 'entrada'} onClick={() => setModo('entrada')}>
              <IonIcon icon={addOutline} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              Agregar stock
            </button>
            <button type="button" className="ca-chip" aria-pressed={modo === 'salida'} onClick={() => setModo('salida')}>
              <IonIcon icon={removeOutline} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              Descontar stock
            </button>
          </div>

          <div className="ca-campo">
            <label htmlFor="ajuste-rapido-cantidad">
              {modo === 'entrada' ? '¿Cuántas piezas llegaron?' : '¿Cuántas piezas salen?'}
            </label>
            <input
              ref={inputRef}
              id="ajuste-rapido-cantidad"
              type="number"
              inputMode="numeric"
              min={1}
              max={modo === 'salida' ? producto.cantidad : undefined}
              step={1}
              value={cantidad}
              onChange={e => setCantidad(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              {[1, 5, 10, 20].map(n => (
                <button
                  key={n}
                  type="button"
                  className="ca-btn ca-btn--secundario ca-btn--chico"
                  onClick={() => setCantidad(String(n))}
                >
                  {modo === 'entrada' ? `+${n}` : `-${n}`}
                </button>
              ))}
            </div>
          </div>

          <div className="ca-aviso" style={{ fontWeight: 700 }}>
            Stock final quedará en: {nuevoTotal} {nuevoTotal === 1 ? 'pieza' : 'piezas'}
          </div>

          {error && (
            <div className="ca-aviso ca-aviso--error" role="alert">
              {error}
            </div>
          )}

          <div className="ca-modal-pie">
            <button type="button" className="ca-btn ca-btn--secundario" onClick={onCerrar} disabled={guardando}>
              Cancelar
            </button>
            <button type="submit" className="ca-btn ca-btn--primario" disabled={!valido || guardando}>
              {guardando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={saveOutline} aria-hidden="true" />}
              {guardando ? 'Guardando…' : 'Confirmar'}
            </button>
          </div>
        </form>
      </IonContent>
    </IonModal>
  );
};

export default EscaneoRapidoModal;