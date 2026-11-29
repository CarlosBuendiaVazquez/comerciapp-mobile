import React, { useState } from 'react';
import { useIonToast } from '@ionic/react';
import ProductoFormModal from '../components/ProductoFormModal';
import { useInventario } from '../context/InventarioContext';
import type { DatosProducto, ProductoVista } from '../models/producto';

/** Abre el formulario para crear o editar y muestra el toast según dónde quedó guardado. */
export const useEditorProducto = () => {
  const { servicio } = useInventario();
  const [abierto, setAbierto] = useState(false);
  const [producto, setProducto] = useState<ProductoVista | null>(null);
  const [toast] = useIonToast();

  const guardar = async (datos: DatosProducto, foto: string | null) => {
    const r = producto ? await servicio.editar(producto.id, datos, foto) : await servicio.crear(datos, foto);
    toast({
      message: r.enServidor
        ? `«${datos.nombre}» ${producto ? 'actualizado' : 'agregado'}`
        : `«${datos.nombre}» guardado en el celular. Se enviará al volver internet.`,
      color: r.enServidor ? 'success' : 'warning',
      duration: r.enServidor ? 2200 : 3500,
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
    modal: <ProductoFormModal isOpen={abierto} producto={producto} onCerrar={() => setAbierto(false)} onGuardar={guardar} />
  };
};
