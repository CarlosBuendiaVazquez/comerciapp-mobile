import React, { useMemo, useState } from 'react';
import { useIonToast } from '@ionic/react';
import ProductoFormModal from '../components/ProductoFormModal';
import { useInventario } from '../context/InventarioContext';
import type { DatosProducto, ProductoVista } from '../models/producto';

/** Abre el formulario para crear o editar y muestra el toast según dónde quedó guardado. */
export const useEditorProducto = (tiendaInicial?: string | null) => {
  const { servicio, estado, puede } = useInventario();
  const [abierto, setAbierto] = useState(false);
  const [producto, setProducto] = useState<ProductoVista | null>(null);
  const [toast] = useIonToast();

  const categorias = useMemo(
    () => [...new Set(estado.productos.map(p => p.categoria).filter((c): c is string => !!c))].sort(),
    [estado.productos]
  );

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
    abrirNuevo: () => {
      setProducto(null);
      setAbierto(true);
    },
    abrirEditar: (p: ProductoVista) => {
      setProducto(p);
      setAbierto(true);
    },
    modal: (
      <ProductoFormModal
        isOpen={abierto}
        producto={producto}
        esAdmin={puede.gestionarPrecios}
        tiendas={estado.tiendas}
        tiendaInicial={tiendaInicial}
        categorias={categorias}
        onCerrar={() => setAbierto(false)}
        onGuardar={guardar}
      />
    )
  };
};
