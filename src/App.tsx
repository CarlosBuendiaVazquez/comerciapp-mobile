import React from 'react';
import { Route, Navigate } from 'react-router-dom';
import {
  IonApp,
  IonBadge,
  IonContent,
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonSpinner,
  IonTabBar,
  IonTabButton,
  IonTabs,
  setupIonicReact
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { cubeOutline, alertCircleOutline } from 'ionicons/icons';

import { AuthProvider, useAuth } from './context/AuthContext';
import { InventarioProvider, useInventario } from './context/InventarioContext';
import { necesitaReabastecer } from './models/producto';
import Login from './pages/Login';
import Inventario from './pages/Inventario';
import Alertas from './pages/Alertas';

/* CSS obligatorio de Ionic */
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import './theme/variables.css';
import './theme/comerciapp.css';

setupIonicReact();

const PantallaCarga: React.FC = () => (
  <IonPage>
    <IonContent className="ca-content">
      <div className="ca-login" role="status" aria-live="polite">
        <div style={{ textAlign: 'center' }}>
          <IonSpinner name="crescent" style={{ width: 48, height: 48 }} />
          <p className="ca-texto-2">Cargando…</p>
        </div>
      </div>
    </IonContent>
  </IonPage>
);

const Pestanas: React.FC = () => {
  const { estado } = useInventario();
  const alertas = estado.productos.filter(necesitaReabastecer).length;

  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route path="/inventario" element={<Inventario />} />
        <Route path="/alertas" element={<Alertas />} />
        <Route path="*" element={<Navigate to="/inventario" replace />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" data-testid="tab-bar">
        <IonTabButton tab="inventario" href="/inventario" data-testid="tab-inventario">
          <IonIcon icon={cubeOutline} aria-hidden="true" />
          <IonLabel>Inventario</IonLabel>
        </IonTabButton>
        <IonTabButton tab="alertas" href="/alertas" data-testid="tab-alertas">
          <IonIcon icon={alertCircleOutline} aria-hidden="true" />
          <IonLabel>Alertas</IonLabel>
          {alertas > 0 && (
            <IonBadge aria-label={`${alertas} productos por reabastecer`} data-testid="badge-alertas">
              {alertas}
            </IonBadge>
          )}
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
};

const AppShell: React.FC = () => {
  const { session, cargando } = useAuth();
  if (cargando) return <PantallaCarga />;
  if (!session) return <Login />;

  const usuarioId = session.user.id;
  return (
    // key: al cambiar de usuario se reinicia todo (no quedan datos del anterior)
    <InventarioProvider key={usuarioId} usuarioId={usuarioId}>
      <IonReactRouter>
        <Pestanas />
      </IonReactRouter>
    </InventarioProvider>
  );
};

const App: React.FC = () => (
  <IonApp>
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  </IonApp>
);

export default App;
