import React, { useMemo, useState } from 'react';
import { IonContent, IonIcon, IonLoading, IonPage, IonRefresher, IonRefresherContent, useIonAlert, useIonToast } from '@ionic/react';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { addOutline, barcodeOutline, cubeOutline, eyeOutline, hourglassOutline, searchOutline } from 'ionicons/icons';
import AppHeader from '../components/AppHeader';
import EscaneoRapidoModal from '../components/EscaneoRapidoModal';
import EstadoConexion from '../components/EstadoConexion';
import FiltroTiendas from '../components/FiltroTiendas';
import ListaProductos, { ListaSkeleton } from '../components/ListaProductos';
import { useInventario } from '../context/InventarioContext';
import { useEditorProducto } from '../hooks/useEditorProducto';
import { esActivo, estadoStock, necesitaReabastecer, type ProductoVista } from '../models/producto';
import { buscarProductoPorCodigo } from '../services/catalogoExterno';
import { escanearCodigo } from '../services/escaner';

type Filtro = 'todos' | 'bajo';

const Inventario: React.FC = () => {
  const { estado, servicio, puede, perfil, nombreTienda } = useInventario();
  const [tienda, setTienda] = useState('');
  const editor = useEditorProducto(tienda || perfil.tienda_id);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [buscandoCatalogo, setBuscandoCatalogo] = useState(false);
  const [productoEscaneado, setProductoEscaneado] = useState<ProductoVista | null>(null);
  const [toast] = useIonToast();
  const [alerta] = useIonAlert();

  /**
   * El mismo código de barras puede existir en varias tiendas (es único por tienda).
   * Si el admin o el supervisor escanean viendo "Todas las tiendas", se pregunta cuál.
   */
  const elegirEntre = (opciones: ProductoVista[]): Promise<ProductoVista | null> =>
    opciones.length === 1
      ? Promise.resolve(opciones[0])
      : new Promise(resolve =>
          alerta({
            header: '¿De qué tienda?',
            message: `«${opciones[0].nombre}» está en ${opciones.length} tiendas.`,
            inputs: opciones.map((p, i) => ({
              type: 'radio' as const,
              label: `${nombreTienda(p.tienda_id)} · ${p.cantidad} ${p.cantidad === 1 ? 'pieza' : 'piezas'}`,
              value: p.id,
              checked: i === 0
            })),
            buttons: [
              { text: 'Cancelar', role: 'cancel', handler: () => resolve(null) },
              { text: 'Continuar', handler: (id: string) => resolve(opciones.find(p => p.id === id) ?? null) }
            ],
            onDidDismiss: e => {
              if (e.detail.role === 'backdrop') resolve(null);
            }
          })
        );

  const multiTienda = puede.verTodasLasTiendas;
  const deLaTienda = useMemo(
    () => estado.productos.filter(p => !tienda || p.tienda_id === tienda),
    [estado.productos, tienda]
  );
  // Los borradores (sin precio) no se venden: no aparecen en el inventario ni en la búsqueda
  const activos = useMemo(() => deLaTienda.filter(esActivo), [deLaTienda]);
  const borradores = useMemo(() => deLaTienda.filter(p => !esActivo(p)), [deLaTienda]);
  const bajos = useMemo(() => activos.filter(necesitaReabastecer).length, [activos]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return activos.filter(p => {
      const coincide =
        !q || p.nombre.toLowerCase().includes(q) || (p.codigo_barras ?? '').includes(q) || (p.categoria ?? '').toLowerCase().includes(q);
      return coincide && (filtro === 'todos' || estadoStock(p) !== 'ok');
    });
  }, [activos, busqueda, filtro]);

  const handleEscanearInventario = async () => {
    try {
      const codigo = await escanearCodigo();
      if (!codigo) return;

      Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});

      const coincidencias = deLaTienda.filter(
        p => (p.codigo_barras ?? '').trim().toLowerCase() === codigo.toLowerCase()
      );

      if (coincidencias.length) {
        const encontrado = await elegirEntre(coincidencias);
        if (!encontrado) return;
        if (!puede.editarProductos) {
          setBusqueda(codigo);
          toast({
            message: `${encontrado.nombre}: ${encontrado.cantidad} en stock (solo consulta)`,
            color: 'primary',
            duration: 2800,
            position: 'top'
          });
          return;
        }
        setProductoEscaneado(encontrado);
        return;
      }

      if (!puede.editarProductos) {
        toast({
          message: `Código ${codigo} no registrado en ${tienda ? nombreTienda(tienda) : 'las tiendas'}.`,
          color: 'warning',
          duration: 2800,
          position: 'top'
        });
        return;
      }

      setBuscandoCatalogo(true);
      const info = await buscarProductoPorCodigo(codigo);
      setBuscandoCatalogo(false);

      if (info) {
        toast({
          message: `Encontrado: ${info.nombre} (${info.categoria}). Indica las piezas.`,
          color: 'success',
          duration: 2600,
          position: 'top'
        });
        editor.abrirNuevo({
          codigo,
          nombre: info.nombre,
          categoria: info.categoria,
          fotoDataUrl: info.fotoDataUrl
        });
      } else {
        toast({
          message: `Código ${codigo} nuevo. Completa los datos.`,
          color: 'primary',
          duration: 2800,
          position: 'top'
        });
        editor.abrirNuevo({ codigo });
      }
    } catch (err) {
      setBuscandoCatalogo(false);
      toast({
        message: err instanceof Error ? err.message : 'No se pudo escanear el código.',
        color: 'danger',
        duration: 3500,
        position: 'top'
      });
    }
  };

  const handleAjusteRapido = async (productoId: string, delta: number) => {
    const prod = estado.productos.find(p => p.id === productoId);
    const r = await servicio.ajustar(productoId, delta);
    toast({
      message: prod
        ? `${prod.nombre}: ${delta > 0 ? `+${delta}` : delta} ${r.enServidor ? '(guardado)' : '(guardado en celular)'}`
        : 'Stock actualizado',
      color: r.enServidor ? 'success' : 'warning',
      duration: 2200,
      position: 'top'
    });
  };

  const titulo = multiTienda ? 'Inventario' : nombreTienda(perfil.tienda_id);

  return (
    <IonPage>
      <AppHeader seccion={titulo} icono={cubeOutline} />
      <IonContent className="ca-content ion-padding">
        <IonRefresher slot="fixed" onIonRefresh={e => servicio.sincronizar('manual').finally(() => e.detail.complete())}>
          <IonRefresherContent pullingText="Desliza para actualizar" refreshingText="Sincronizando…" />
        </IonRefresher>

        <IonLoading isOpen={buscandoCatalogo} message="Buscando datos del producto…" />

        <div className="ca-contenedor">
          <EstadoConexion />

          {!puede.editarProductos && (
            <div className="ca-aviso ca-aviso--info">
              <IonIcon icon={eyeOutline} aria-hidden="true" />
              <span>Modo consulta: ves el inventario de todas las tiendas, pero no puedes modificarlo.</span>
            </div>
          )}

          <section className="ca-card ca-form" aria-label="Buscar y filtrar">
            {multiTienda && (
              <FiltroTiendas
                tiendas={estado.tiendas}
                valor={tienda}
                onCambiar={setTienda}
                conteo={id => estado.productos.filter(p => p.tienda_id === id && esActivo(p)).length}
              />
            )}

            <div className="ca-campo">
              <label htmlFor="buscar-producto">
                <IonIcon icon={searchOutline} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 6 }} />
                Buscar por nombre, código o categoría
              </label>
              <input id="buscar-producto" type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} autoComplete="off" />
            </div>

            <div className="ca-chips" role="group" aria-label="Filtrar por stock">
              <button className="ca-chip" aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>
                Todos ({activos.length})
              </button>
              <button className="ca-chip" aria-pressed={filtro === 'bajo'} onClick={() => setFiltro('bajo')}>
                Stock bajo ({bajos})
              </button>
            </div>

            {puede.editarProductos ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button type="button" className="ca-btn ca-btn--secundario ca-btn--bloque" onClick={handleEscanearInventario}>
                  <IonIcon icon={barcodeOutline} aria-hidden="true" />
                  Escanear
                </button>
                <button type="button" className="ca-btn ca-btn--primario ca-btn--bloque" onClick={() => editor.abrirNuevo()} data-testid="btn-nuevo-producto">
                  <IonIcon icon={addOutline} aria-hidden="true" />
                  Agregar
                </button>
              </div>
            ) : (
              <button type="button" className="ca-btn ca-btn--secundario ca-btn--bloque" onClick={handleEscanearInventario}>
                <IonIcon icon={barcodeOutline} aria-hidden="true" />
                Escanear para consultar
              </button>
            )}
          </section>

          <section className="ca-card" aria-labelledby="titulo-productos">
            <h2 id="titulo-productos" className="ca-card__titulo">
              <IonIcon icon={cubeOutline} aria-hidden="true" />
              Productos
              {!estado.cargaInicial && (
                <span className="ca-texto-2" style={{ fontWeight: 600, marginLeft: 'auto' }} aria-live="polite">
                  {visibles.length} {visibles.length === 1 ? 'resultado' : 'resultados'}
                </span>
              )}
            </h2>

            {estado.cargaInicial ? (
              <ListaSkeleton />
            ) : (
              <ListaProductos
                productos={visibles}
                onEditar={editor.abrirEditar}
                mostrarTienda={multiTienda && !tienda}
                vacio={
                  activos.length
                    ? 'Ningún producto coincide con la búsqueda.'
                    : puede.editarProductos
                      ? 'Aún no hay productos activos. Toca «Agregar» o escanea un código.'
                      : 'Aún no hay productos activos.'
                }
              />
            )}
          </section>

          {/* El gerente ve sus borradores aparte: no se venden hasta que el admin les ponga precio */}
          {perfil.rol === 'gerente' && borradores.length > 0 && (
            <section className="ca-card" aria-labelledby="titulo-borradores" data-testid="seccion-borradores">
              <h2 id="titulo-borradores" className="ca-card__titulo">
                <IonIcon icon={hourglassOutline} aria-hidden="true" />
                Esperando precio ({borradores.length})
              </h2>
              <p className="ca-texto-2" style={{ marginTop: -6 }}>
                El Administrador debe ponerles precio y activarlos. Mientras tanto no se venden.
              </p>
              <ListaProductos productos={borradores} onEditar={editor.abrirEditar} vacio={null} />
            </section>
          )}
        </div>

        <EscaneoRapidoModal
          producto={productoEscaneado}
          onCerrar={() => setProductoEscaneado(null)}
          onAjustar={handleAjusteRapido}
        />
        {editor.modal}
      </IonContent>
    </IonPage>
  );
};

export default Inventario;