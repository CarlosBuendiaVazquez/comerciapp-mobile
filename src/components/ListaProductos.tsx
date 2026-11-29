import React from 'react';
import { IonIcon, IonSkeletonText, useIonAlert, useIonToast } from '@ionic/react';
import {
  addOutline,
  removeOutline,
  createOutline,
  trashOutline,
  cubeOutline,
  imageOutline,
  cloudUploadOutline,
  storefrontOutline,
  pricetagOutline,
  hourglassOutline
} from 'ionicons/icons';
import { estadoStock, type ProductoVista } from '../models/producto';
import { useInventario } from '../context/InventarioContext';
import { moneda } from '../utils/formato';

interface Props {
  productos: ProductoVista[];
  vacio: React.ReactNode;
  onEditar?: (p: ProductoVista) => void;
  /** Muestra a qué tienda pertenece cada producto (vista de varias tiendas). */
  mostrarTienda?: boolean;
  /** Contenido extra al final de cada tarjeta (p. ej. el formulario de precio del admin). */
  extra?: (p: ProductoVista) => React.ReactNode;
}

const ETIQUETA = { ok: 'Suficiente', bajo: 'Stock bajo', agotado: 'Agotado' } as const;

/** Skeleton mientras llega la primera carga. */
export const ListaSkeleton: React.FC = () => (
  <ul className="ca-productos" aria-busy="true" aria-label="Cargando productos" data-testid="skeleton">
    {[0, 1, 2, 3].map(i => (
      <li key={i} className="ca-skeleton">
        <IonSkeletonText animated style={{ width: 64, height: 64 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <IonSkeletonText animated style={{ width: '70%', height: 18 }} />
          <IonSkeletonText animated style={{ width: '40%', height: 14 }} />
          <IonSkeletonText animated style={{ width: '55%', height: 40 }} />
        </div>
      </li>
    ))}
  </ul>
);

const ListaProductos: React.FC<Props> = ({ productos, vacio, onEditar, mostrarTienda, extra }) => {
  const { servicio, puede, nombreTienda } = useInventario();
  const [alerta] = useIonAlert();
  const [toast] = useIonToast();

  const error = (e: unknown) =>
    toast({ message: (e as Error).message || 'No se pudo guardar.', color: 'danger', duration: 4000, position: 'top' });

  const confirmarEliminar = (p: ProductoVista) =>
    alerta({
      header: '¿Eliminar producto?',
      message: `Se borrará «${p.nombre}» del inventario de ${nombreTienda(p.tienda_id)}. Esta acción no se puede deshacer.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Sí, eliminar',
          role: 'destructive',
          handler: () => {
            servicio
              .eliminar(p.id)
              .then(r =>
                toast({
                  message: r.enServidor ? `«${p.nombre}» eliminado` : `«${p.nombre}» eliminado en el celular; se aplicará al volver internet`,
                  color: r.enServidor ? 'success' : 'warning',
                  duration: 2500,
                  position: 'top'
                })
              )
              .catch(error);
          }
        }
      ]
    });

  if (!productos.length) {
    return (
      <div className="ca-vacio">
        <IonIcon icon={cubeOutline} aria-hidden="true" />
        {vacio}
      </div>
    );
  }

  return (
    <ul className="ca-productos" data-testid="lista-productos">
      {productos.map(p => {
        const est = estadoStock(p);
        const foto = p.foto_local ?? p.foto_url;
        const borrador = p.estado === 'pendiente_precio';
        return (
          <li key={p.id} className={`ca-producto ${est !== 'ok' && !borrador ? 'ca-producto--bajo' : ''}`} data-testid="producto">
            <div className="ca-producto__fila">
              <div className="ca-foto">
                {foto ? <img src={foto} alt="" loading="lazy" /> : <IonIcon icon={imageOutline} aria-hidden="true" />}
              </div>
              <div className="ca-producto__info">
                <div className="ca-producto__cab">
                  <h3 className="ca-producto__nombre">{p.nombre}</h3>
                  {borrador ? (
                    <span className="ca-badge ca-badge--borrador">
                      <IonIcon icon={hourglassOutline} aria-hidden="true" /> Sin precio
                    </span>
                  ) : (
                    <span className={`ca-badge ca-badge--${est}`}>{ETIQUETA[est]}</span>
                  )}
                </div>
                <p className="ca-producto__meta">
                  {p.precio_venta != null && (
                    <span className="ca-producto__precio">
                      <IonIcon icon={pricetagOutline} aria-hidden="true" /> {moneda.format(p.precio_venta)}
                    </span>
                  )}
                  {p.categoria && <span>{p.categoria}</span>}
                  {mostrarTienda && (
                    <span>
                      <IonIcon icon={storefrontOutline} aria-hidden="true" /> {nombreTienda(p.tienda_id)}
                    </span>
                  )}
                </p>
                {p.codigo_barras && <p className="ca-producto__codigo">Código {p.codigo_barras}</p>}
                {p.pendiente && (
                  <span className="ca-pendiente">
                    <IonIcon icon={cloudUploadOutline} aria-hidden="true" /> Pendiente de sincronizar
                  </span>
                )}
              </div>
            </div>

            <div className="ca-producto__acciones">
              {puede.ajustarStock ? (
                <div className="ca-stepper">
                  <button
                    className="menos"
                    onClick={() => servicio.ajustar(p.id, -1).catch(error)}
                    disabled={p.cantidad === 0}
                    aria-label={`Quitar una pieza de ${p.nombre}`}
                  >
                    <IonIcon icon={removeOutline} aria-hidden="true" />
                  </button>
                  <div className="ca-stepper__valor" aria-live="polite">
                    <span className="ca-stepper__num" data-testid="cantidad">{p.cantidad}</span>
                    <span className="ca-stepper__unidad">mín. {p.stock_minimo}</span>
                  </div>
                  <button className="mas" onClick={() => servicio.ajustar(p.id, 1).catch(error)} aria-label={`Agregar una pieza de ${p.nombre}`}>
                    <IonIcon icon={addOutline} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="ca-stepper__valor" style={{ textAlign: 'left' }}>
                  <span className="ca-stepper__num" data-testid="cantidad">{p.cantidad}</span>
                  <span className="ca-stepper__unidad">piezas · mín. {p.stock_minimo}</span>
                </div>
              )}

              {(puede.editarProductos || puede.eliminarProductos) && (
                <div className="ca-producto__botones">
                  {puede.editarProductos && onEditar && (
                    <button className="ca-btn ca-btn--secundario ca-btn--chico" onClick={() => onEditar(p)} aria-label={`Editar ${p.nombre}`}>
                      <IonIcon icon={createOutline} aria-hidden="true" /> Editar
                    </button>
                  )}
                  {puede.eliminarProductos && (
                    <button className="ca-btn ca-btn--peligro ca-btn--chico" onClick={() => confirmarEliminar(p)} aria-label={`Eliminar ${p.nombre}`}>
                      <IonIcon icon={trashOutline} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
            {extra?.(p)}
          </li>
        );
      })}
    </ul>
  );
};

export default ListaProductos;
