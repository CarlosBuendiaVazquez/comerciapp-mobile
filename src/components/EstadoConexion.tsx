import React from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { cloudOfflineOutline, cloudDoneOutline, cloudUploadOutline } from 'ionicons/icons';
import { useInventario } from '../context/InventarioContext';
import { tiempoRelativo } from '../utils/formato';

/** Barra que dice si hay internet, si hay cambios pendientes y cuándo se sincronizó. */
const EstadoConexion: React.FC = () => {
  const { estado, servicio } = useInventario();
  const { conectado, sincronizando, pendientes, ultimaSincronizacion } = estado;
  const plural = (n: number) => `${n} ${n === 1 ? 'cambio guardado' : 'cambios guardados'} en el celular`;

  if (!conectado) {
    return (
      <div className="ca-conexion ca-conexion--offline" role="status" aria-live="polite" data-testid="estado-conexion" data-estado="offline">
        <IonIcon icon={cloudOfflineOutline} aria-hidden="true" />
        <span className="ca-conexion__texto">
          Sin internet
          <span className="ca-conexion__sub">
            {pendientes ? `${plural(pendientes)}. Se enviarán al volver la conexión.` : 'Puedes seguir trabajando; todo se guarda en el celular.'}
          </span>
        </span>
      </div>
    );
  }

  if (sincronizando) {
    return (
      <div className="ca-conexion ca-conexion--sync" role="status" aria-live="polite" data-testid="estado-conexion" data-estado="sincronizando">
        <IonSpinner name="crescent" aria-hidden="true" />
        <span className="ca-conexion__texto">Sincronizando…</span>
      </div>
    );
  }

  if (pendientes) {
    return (
      <div className="ca-conexion ca-conexion--pendiente" role="status" aria-live="polite" data-testid="estado-conexion" data-estado="pendiente">
        <IonIcon icon={cloudUploadOutline} aria-hidden="true" />
        <span className="ca-conexion__texto">
          {plural(pendientes)}
          <span className="ca-conexion__sub">El servidor no respondió. Se reintentará solo.</span>
        </span>
        <button onClick={() => void servicio.sincronizar('manual')}>Reintentar</button>
      </div>
    );
  }

  return (
    <div className="ca-conexion ca-conexion--ok" role="status" aria-live="polite" data-testid="estado-conexion" data-estado="ok">
      <IonIcon icon={cloudDoneOutline} aria-hidden="true" />
      <span className="ca-conexion__texto">
        Todo sincronizado
        {ultimaSincronizacion && <span className="ca-conexion__sub">Actualizado {tiempoRelativo(ultimaSincronizacion)}</span>}
      </span>
    </div>
  );
};

export default EstadoConexion;
