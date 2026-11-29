import React, { useMemo, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent } from '@ionic/react';
import { cashOutline, trendingUpOutline, walletOutline, pricetagsOutline, alertCircleOutline, storefrontOutline } from 'ionicons/icons';
import AppHeader from '../components/AppHeader';
import EstadoConexion from '../components/EstadoConexion';
import { useInventario } from '../context/InventarioContext';
import { useEditorProducto } from '../hooks/useEditorProducto';
import { esActivo, type ProductoVista } from '../models/producto';
import { moneda } from '../utils/formato';

interface Resumen {
  valorCosto: number;
  valorVenta: number;
  margen: number;
  piezas: number;
  productos: number;
  sinCosto: ProductoVista[];
}

/** Margen del inventario: solo productos activos con precio y costo. */
// eslint-disable-next-line react-refresh/only-export-components
export const resumir = (productos: ProductoVista[]): Resumen => {
  const r: Resumen = { valorCosto: 0, valorVenta: 0, margen: 0, piezas: 0, productos: 0, sinCosto: [] };
  for (const p of productos) {
    if (!esActivo(p) || p.precio_venta == null) continue;
    if (p.precio_costo == null) {
      r.sinCosto.push(p);
      continue;
    }
    r.productos++;
    r.piezas += p.cantidad;
    r.valorCosto += p.precio_costo * p.cantidad;
    r.valorVenta += p.precio_venta * p.cantidad;
  }
  r.margen = r.valorVenta - r.valorCosto;
  return r;
};

const porcentaje = (r: Resumen) => (r.valorVenta > 0 ? `${((r.margen / r.valorVenta) * 100).toFixed(1)} %` : '—');

/** Solo Administrador. */
const Ganancias: React.FC = () => {
  const { estado, servicio } = useInventario();
  const editor = useEditorProducto();
  const [verSinCosto, setVerSinCosto] = useState(false);

  const total = useMemo(() => resumir(estado.productos), [estado.productos]);
  const porTienda = useMemo(
    () =>
      estado.tiendas
        .map(t => ({ tienda: t, r: resumir(estado.productos.filter(p => p.tienda_id === t.id)) }))
        .sort((a, b) => b.r.margen - a.r.margen),
    [estado.productos, estado.tiendas]
  );
  const maxMargen = Math.max(1, ...porTienda.map(x => x.r.margen));

  return (
    <IonPage>
      <AppHeader seccion="Ganancias" icono={trendingUpOutline} />
      <IonContent className="ca-content ion-padding">
        <IonRefresher slot="fixed" onIonRefresh={e => servicio.sincronizar('manual').finally(() => e.detail.complete())}>
          <IonRefresherContent pullingText="Desliza para actualizar" refreshingText="Sincronizando…" />
        </IonRefresher>
        <div className="ca-contenedor">
          <EstadoConexion />

          <p className="ca-texto-2" style={{ margin: 0 }}>
            Margen del inventario actual: lo que ganarías si vendieras todo lo que hay en stock, a precio de venta, menos lo que costó.
          </p>

          <section className="ca-kpis" aria-label="Resumen de todas las tiendas" data-testid="kpis-ganancias">
            <div className="ca-kpi ca-kpi--verde">
              <span className="ca-kpi__etiqueta"><IonIcon icon={trendingUpOutline} aria-hidden="true" /> Margen</span>
              <p className="ca-kpi__valor" style={{ fontSize: 24 }} data-testid="margen-total">{moneda.format(total.margen)}</p>
              <span className="ca-kpi__nota">{porcentaje(total)} sobre la venta</span>
            </div>
            <div className="ca-kpi">
              <span className="ca-kpi__etiqueta"><IonIcon icon={cashOutline} aria-hidden="true" /> A precio de venta</span>
              <p className="ca-kpi__valor" style={{ fontSize: 24 }}>{moneda.format(total.valorVenta)}</p>
              <span className="ca-kpi__nota">{total.piezas} piezas</span>
            </div>
            <div className="ca-kpi ca-kpi--ambar">
              <span className="ca-kpi__etiqueta"><IonIcon icon={walletOutline} aria-hidden="true" /> A costo</span>
              <p className="ca-kpi__valor" style={{ fontSize: 24 }}>{moneda.format(total.valorCosto)}</p>
              <span className="ca-kpi__nota">lo invertido</span>
            </div>
            <div className="ca-kpi">
              <span className="ca-kpi__etiqueta"><IonIcon icon={pricetagsOutline} aria-hidden="true" /> Productos</span>
              <p className="ca-kpi__valor">{total.productos}</p>
              <span className="ca-kpi__nota">con precio y costo</span>
            </div>
          </section>

          {total.sinCosto.length > 0 && (
            <div className="ca-aviso ca-aviso--error">
              <IonIcon icon={alertCircleOutline} aria-hidden="true" />
              <span style={{ flex: 1 }}>
                {total.sinCosto.length} {total.sinCosto.length === 1 ? 'producto activo no tiene' : 'productos activos no tienen'} costo y no se
                cuentan en el margen.
                <button className="ca-enlace" onClick={() => setVerSinCosto(v => !v)} aria-expanded={verSinCosto}>
                  {verSinCosto ? 'Ocultar' : 'Ver cuáles'}
                </button>
              </span>
            </div>
          )}
          {verSinCosto && (
            <section className="ca-card" aria-label="Productos sin costo">
              <ul className="ca-lista">
                {total.sinCosto.map(p => (
                  <li key={p.id}>
                    <span className="ca-lista__titulo">{p.nombre}</span>
                    <button className="ca-btn ca-btn--secundario ca-btn--chico" onClick={() => editor.abrirEditar(p)}>
                      Poner costo
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="ca-card" aria-labelledby="titulo-por-tienda">
            <h2 id="titulo-por-tienda" className="ca-card__titulo">
              <IonIcon icon={storefrontOutline} aria-hidden="true" />
              Por tienda
            </h2>
            {porTienda.length === 0 ? (
              <p className="ca-texto-2">Aún no hay tiendas.</p>
            ) : (
              porTienda.map(({ tienda, r }) => (
                <div key={tienda.id} className="ca-barra" data-testid="ganancia-tienda">
                  <div className="ca-barra__fila">
                    <span>{tienda.nombre}</span>
                    <span>{moneda.format(r.margen)} · {porcentaje(r)}</span>
                  </div>
                  <div
                    className="ca-barra__pista"
                    role="meter"
                    aria-label={`Margen de ${tienda.nombre}`}
                    aria-valuemin={0}
                    aria-valuemax={maxMargen}
                    aria-valuenow={Math.max(0, r.margen)}
                    aria-valuetext={moneda.format(r.margen)}
                  >
                    <div className="ca-barra__relleno" style={{ width: `${Math.max(0, (r.margen / maxMargen) * 100)}%`, background: 'var(--ca-verde)' }} />
                  </div>
                  <span className="ca-texto-2" style={{ fontSize: 14 }}>
                    Venta {moneda.format(r.valorVenta)} · Costo {moneda.format(r.valorCosto)} · {r.piezas} piezas
                  </span>
                </div>
              ))
            )}
          </section>
        </div>
        {editor.modal}
      </IonContent>
    </IonPage>
  );
};

export default Ganancias;
