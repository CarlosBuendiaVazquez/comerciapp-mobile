import React, { useMemo, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent } from '@ionic/react';
import { alertCircleOutline, checkmarkCircleOutline } from 'ionicons/icons';
import AppHeader from '../components/AppHeader';
import EstadoConexion from '../components/EstadoConexion';
import FiltroTiendas from '../components/FiltroTiendas';
import ListaProductos, { ListaSkeleton } from '../components/ListaProductos';
import { useInventario } from '../context/InventarioContext';
import { useEditorProducto } from '../hooks/useEditorProducto';
import { esActivo, necesitaReabastecer } from '../models/producto';

/** Productos activos en o por debajo de su stock mínimo, primero los más urgentes. */
const Alertas: React.FC = () => {
  const { estado, servicio, puede } = useInventario();
  const editor = useEditorProducto();
  const [tienda, setTienda] = useState('');

  const todas = useMemo(
    () =>
      estado.productos
        .filter(p => esActivo(p) && necesitaReabastecer(p))
        .sort((a, b) => a.cantidad / Math.max(1, a.stock_minimo) - b.cantidad / Math.max(1, b.stock_minimo)),
    [estado.productos]
  );
  const alertas = todas.filter(p => !tienda || p.tienda_id === tienda);
  const agotados = alertas.filter(p => p.cantidad === 0).length;

  return (
    <IonPage>
      <AppHeader seccion="Alertas" icono={alertCircleOutline} />
      <IonContent className="ca-content ion-padding">
        <IonRefresher slot="fixed" onIonRefresh={e => servicio.sincronizar('manual').finally(() => e.detail.complete())}>
          <IonRefresherContent pullingText="Desliza para actualizar" refreshingText="Sincronizando…" />
        </IonRefresher>

        <div className="ca-contenedor">
          <EstadoConexion />
          <section className="ca-card" aria-labelledby="titulo-alertas">
            <h2 id="titulo-alertas" className="ca-card__titulo">
              <IonIcon icon={alertCircleOutline} aria-hidden="true" style={{ color: 'var(--ca-rojo)' }} />
              Por reabastecer
            </h2>
            {puede.verTodasLasTiendas && (
              <div style={{ marginBottom: 14 }}>
                <FiltroTiendas tiendas={estado.tiendas} valor={tienda} onCambiar={setTienda} conteo={id => todas.filter(p => p.tienda_id === id).length} />
              </div>
            )}
            {!estado.cargaInicial && alertas.length > 0 && (
              <p className="ca-texto-2" style={{ marginTop: -6 }}>
                {alertas.length} {alertas.length === 1 ? 'producto' : 'productos'} en su mínimo o por debajo
                {agotados ? ` · ${agotados} ${agotados === 1 ? 'agotado' : 'agotados'}` : ''}.
              </p>
            )}
            {estado.cargaInicial ? (
              <ListaSkeleton />
            ) : alertas.length === 0 ? (
              <div className="ca-aviso ca-aviso--exito">
                <IonIcon icon={checkmarkCircleOutline} aria-hidden="true" />
                <span>Todo en orden: ningún producto está por debajo de su mínimo.</span>
              </div>
            ) : (
              <ListaProductos productos={alertas} onEditar={editor.abrirEditar} mostrarTienda={puede.verTodasLasTiendas && !tienda} vacio={null} />
            )}
          </section>
        </div>
        {editor.modal}
      </IonContent>
    </IonPage>
  );
};

export default Alertas;
