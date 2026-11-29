import React, { useMemo, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonToast } from '@ionic/react';
import { checkmarkCircleOutline, hourglassOutline, rocketOutline } from 'ionicons/icons';
import AppHeader from '../components/AppHeader';
import EstadoConexion from '../components/EstadoConexion';
import ListaProductos, { ListaSkeleton } from '../components/ListaProductos';
import { useInventario } from '../context/InventarioContext';
import { useEditorProducto } from '../hooks/useEditorProducto';
import type { ProductoVista } from '../models/producto';
import { leerPrecio, tiempoRelativo } from '../utils/formato';

/** Formulario corto para que el admin ponga precio y active un borrador. */
const ActivarProducto: React.FC<{ producto: ProductoVista }> = ({ producto }) => {
  const { servicio } = useInventario();
  const [toast] = useIonToast();
  const [venta, setVenta] = useState('');
  const [costo, setCosto] = useState(producto.precio_costo != null ? String(producto.precio_costo) : '');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const id = producto.id;

  const activar = async (e: React.FormEvent) => {
    e.preventDefault();
    const pv = leerPrecio(venta);
    const pc = leerPrecio(costo);
    if (pv == null || Number.isNaN(pv) || pv <= 0) return setError('Escribe un precio de venta mayor a 0.');
    if (Number.isNaN(pc) || (pc != null && pc < 0)) return setError('Escribe un costo válido o déjalo vacío.');
    setError(null);
    setGuardando(true);
    try {
      const r = await servicio.activar(id, pv, pc);
      toast({
        message: r.enServidor ? `«${producto.nombre}» activado: ya se puede vender` : `«${producto.nombre}» activado en el celular; se enviará al volver internet`,
        color: r.enServidor ? 'success' : 'warning',
        duration: 3000,
        position: 'top'
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="ca-activar" onSubmit={activar} noValidate aria-label={`Activar ${producto.nombre}`}>
      <div className="ca-fila-2">
        <div className="ca-campo">
          <label htmlFor={`venta-${id}`}>
            Precio de venta <span className="ca-req" aria-hidden="true">*</span>
          </label>
          <input id={`venta-${id}`} inputMode="decimal" placeholder="0.00" value={venta} onChange={e => setVenta(e.target.value)} aria-invalid={!!error} />
        </div>
        <div className="ca-campo">
          <label htmlFor={`costo-${id}`}>Costo</label>
          <input id={`costo-${id}`} inputMode="decimal" placeholder="0.00" value={costo} onChange={e => setCosto(e.target.value)} />
        </div>
      </div>
      {error && <span className="ca-campo__error" role="alert">{error}</span>}
      <button type="submit" className="ca-btn ca-btn--exito ca-btn--bloque" disabled={guardando}>
        {guardando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={rocketOutline} aria-hidden="true" />}
        {guardando ? 'Activando…' : 'Poner precio y activar'}
      </button>
    </form>
  );
};

/** Solo Administrador: productos creados por gerentes que esperan precio. */
const Pendientes: React.FC = () => {
  const { estado, servicio } = useInventario();
  const editor = useEditorProducto();
  const pendientes = useMemo(
    () => estado.productos.filter(p => p.estado === 'pendiente_precio').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
    [estado.productos]
  );

  return (
    <IonPage>
      <AppHeader seccion="Pendientes de precio" icono={hourglassOutline} />
      <IonContent className="ca-content ion-padding">
        <IonRefresher slot="fixed" onIonRefresh={e => servicio.sincronizar('manual').finally(() => e.detail.complete())}>
          <IonRefresherContent pullingText="Desliza para actualizar" refreshingText="Sincronizando…" />
        </IonRefresher>
        <div className="ca-contenedor">
          <EstadoConexion />
          <section className="ca-card" aria-labelledby="titulo-pendientes">
            <h2 id="titulo-pendientes" className="ca-card__titulo">
              <IonIcon icon={hourglassOutline} aria-hidden="true" />
              Esperando precio ({pendientes.length})
            </h2>
            <p className="ca-texto-2" style={{ marginTop: -6 }}>
              Estos productos no se venden ni aparecen en el inventario hasta que les pongas precio y los actives.
            </p>
            {estado.cargaInicial ? (
              <ListaSkeleton />
            ) : pendientes.length === 0 ? (
              <div className="ca-aviso ca-aviso--exito">
                <IonIcon icon={checkmarkCircleOutline} aria-hidden="true" />
                <span>No hay productos pendientes de precio.</span>
              </div>
            ) : (
              <ListaProductos
                productos={pendientes}
                onEditar={editor.abrirEditar}
                mostrarTienda
                vacio={null}
                extra={p => (
                  <>
                    {p.created_at && <p className="ca-texto-2" style={{ margin: 0, fontSize: 14 }}>Creado {tiempoRelativo(p.created_at)}</p>}
                    <ActivarProducto producto={p} />
                  </>
                )}
              />
            )}
          </section>
        </div>
        {editor.modal}
      </IonContent>
    </IonPage>
  );
};

export default Pendientes;
