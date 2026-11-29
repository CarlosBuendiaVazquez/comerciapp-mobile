import React, { useState } from 'react';
import { useIonToast } from '@ionic/react';
import ProductoFormModal from '../components/ProductoFormModal';
import { useInventario } from '../context/InventarioContext';
import type { DatosProducto, ProductoVista } from '../models/producto';

export interface PrefillProducto {
  codigo?: string;
  nombre?: string;
  categoria?: string;
  fotoDataUrl?: string | null;
}

/** Abre el formulario para crear o editar y muestra el toast según dónde quedó guardado. */
export const useEditorProducto = (tiendaInicial?: string | null) => {
  const { servicio, estado, puede } = useInventario();
  const [abierto, setAbierto] = useState(false);
  const [producto, setProducto] = useState<ProductoVista | null>(null);
  const [prefill, setPrefill] = useState<PrefillProducto>({});
  const [toast] = useIonToast();

  const guardar = async (datos: DatosProducto, foto: string | null) => {
    const r = producto ? await servicio.editar(producto.id, datos, foto) : await servicio.crear(datos, foto);
    const borrador = !producto && !(puede.gestionarPrecios && datos.precio_venta);
    const accion = producto ? 'actualizado' : borrador ? 'enviado a revisión de precio' : 'agregado';
    toast({
      message: r.enServidor
        ? `«${datos.nombre}» ${accion}`
        : `«${datos.nombre}» guardado en el celular. Se enviará al volver internet.`,
      color: r.enServidor ? 'success' : 'warning',
      duration: r.enServidor ? 2500 : 3500,
      position: 'top'
    });
  };

  return {
    abrirNuevo: (inicial?: PrefillProducto) => {
      setProducto(null);
      setPrefill(
        inicial && typeof inicial === 'object' && ('codigo' in inicial || 'nombre' in inicial || 'categoria' in inicial || 'fotoDataUrl' in inicial)
          ? inicial
          : {}
      );
      setAbierto(true);
    },
    abrirEditar: (p: ProductoVista) => {
      setProducto(p);
      setPrefill({});
      setAbierto(true);
    },
    modal: (
      <ProductoFormModal
        isOpen={abierto}
        producto={producto}
        esAdmin={puede.gestionarPrecios}
        tiendas={estado.tiendas}
        tiendaInicial={tiendaInicial}
        codigoInicial={prefill.codigo ?? ''}
        nombreInicial={prefill.nombre ?? ''}
        categoriaInicial={prefill.categoria ?? 'General'}
        fotoInicial={prefill.fotoDataUrl ?? null}
        onCerrar={() => setAbierto(false)}
        onGuardar={guardar}
      />
    )
  };
};