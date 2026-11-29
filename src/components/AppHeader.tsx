import React from 'react';
import { IonHeader, IonIcon, IonToolbar, useIonAlert } from '@ionic/react';
import { logOutOutline, cubeOutline } from 'ionicons/icons';
import { useAuth } from '../context/AuthContext';
import { useInventario } from '../context/InventarioContext';
import { NOMBRE_ROL } from '../models/perfil';
import { limpiarAlmacenamientoLocal } from '../utils/limpiarSesion';

interface Props {
  seccion: string;
  icono?: string;
}

/** Encabezado con el correo del usuario y botón "Salir" (con texto, no solo ícono). */
const AppHeader: React.FC<Props> = ({ seccion, icono = cubeOutline }) => {
  const { session, cerrarSesion } = useAuth();
  const { estado, servicio, perfil, nombreTienda } = useInventario();
  const subtitulo = perfil.rol === 'gerente' ? `${NOMBRE_ROL.gerente} · ${nombreTienda(perfil.tienda_id)}` : NOMBRE_ROL[perfil.rol];
  const [alerta] = useIonAlert();

  const salir = async () => {
    await servicio.borrarDatosLocales();
    await cerrarSesion();
    await limpiarAlmacenamientoLocal();
  };

  const confirmarSalida = () =>
    alerta({
      header: '¿Cerrar sesión?',
      message: estado.pendientes
        ? `Tienes ${estado.pendientes} ${estado.pendientes === 1 ? 'cambio' : 'cambios'} sin sincronizar. Si sales ahora se perderán. Conéctate a internet antes de salir.`
        : 'Tendrás que escribir tu correo y contraseña de nuevo.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: estado.pendientes ? 'Salir y perder cambios' : 'Sí, salir', role: 'destructive', handler: () => void salir() }
      ]
    });

  return (
    <IonHeader className="ion-no-border">
      <IonToolbar className="ca-header-toolbar">
        <div className="ca-header">
          <div className="ca-header__marca">
            <div className="ca-header__logo" aria-hidden="true">
              <IonIcon icon={icono} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1 className="ca-header__titulo">{seccion}</h1>
              <span
                className="ca-header__sub"
                style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                title={session?.user.email}
                data-testid="rol-usuario"
              >
                {subtitulo}
              </span>
            </div>
          </div>
          <button className="ca-btn ca-btn--secundario ca-btn--chico" onClick={confirmarSalida}>
            <IonIcon icon={logOutOutline} aria-hidden="true" />
            Salir
          </button>
        </div>
      </IonToolbar>
    </IonHeader>
  );
};

export default AppHeader;
