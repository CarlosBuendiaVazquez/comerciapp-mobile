import React from 'react';
import type { Tienda } from '../models/perfil';

interface Props {
  tiendas: Tienda[];
  valor: string; // '' = todas
  onCambiar: (id: string) => void;
  conteo?: (id: string) => number;
}

/** Chips para elegir tienda (Supervisor y Administrador ven todas). */
const FiltroTiendas: React.FC<Props> = ({ tiendas, valor, onCambiar, conteo }) => (
  <div className="ca-chips" role="group" aria-label="Filtrar por tienda" data-testid="filtro-tiendas">
    <button className="ca-chip" aria-pressed={valor === ''} onClick={() => onCambiar('')}>
      Todas las tiendas
    </button>
    {tiendas.map(t => (
      <button key={t.id} className="ca-chip" aria-pressed={valor === t.id} onClick={() => onCambiar(t.id)}>
        {t.nombre}
        {conteo ? ` (${conteo(t.id)})` : ''}
      </button>
    ))}
  </div>
);

export default FiltroTiendas;
