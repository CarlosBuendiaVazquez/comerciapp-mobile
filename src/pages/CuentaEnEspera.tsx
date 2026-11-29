import React, { useState } from 'react';
import { IonContent, IonIcon, IonPage, IonSpinner } from '@ionic/react';
import { hourglassOutline, logOutOutline, refreshOutline } from 'ionicons/icons';
import { useAuth } from '../context/AuthContext';
import { limpiarAlmacenamientoLocal } from '../utils/limpiarSesion';

/** Se registró pero el Administrador aún no le asigna rol y tienda. */
const CuentaEnEspera: React.FC = () => {
  const { session, errorPerfil, recargarPerfil, cerrarSesion } = useAuth();
  const [revisando, setRevisando] = useState(false);

  const revisar = async () => {
    setRevisando(true);
    await recargarPerfil().finally(() => setRevisando(false));
  };

  const salir = async () => {
    await cerrarSesion();
    await limpiarAlmacenamientoLocal();
  };

  return (
    <IonPage>
      <IonContent className="ca-content">
        <main className="ca-login">
          <div className="ca-login__caja">
            <div className="ca-login__marca">
              <div className="ca-header__logo" aria-hidden="true" style={{ background: '#d97706' }}>
                <IonIcon icon={hourglassOutline} />
              </div>
              <h1>Tu cuenta está en espera</h1>
              <p>{session?.user.email}</p>
            </div>
            <div className="ca-card ca-form" data-testid="cuenta-en-espera">
              <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5 }}>
                {errorPerfil ??
                  'El Administrador General debe asignarte un rol (y una tienda si eres Encargado de Inventario). En cuanto lo haga, esta pantalla cambiará sola.'}
              </p>
              <button className="ca-btn ca-btn--primario ca-btn--bloque" onClick={revisar} disabled={revisando}>
                {revisando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={refreshOutline} aria-hidden="true" />}
                {revisando ? 'Revisando…' : 'Volver a revisar'}
              </button>
              <button className="ca-btn ca-btn--secundario ca-btn--bloque" onClick={salir}>
                <IonIcon icon={logOutOutline} aria-hidden="true" /> Salir
              </button>
            </div>
          </div>
        </main>
      </IonContent>
    </IonPage>
  );
};

export default CuentaEnEspera;
