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
import { cubeOutline, alertCircleOutline, hourglassOutline, trendingUpOutline, peopleOutline } from 'ionicons/icons';

import { AuthProvider, useAuth } from './context/AuthContext';
import { InventarioProvider, useInventario } from './context/InventarioContext';
import { UsuariosProvider, useUsuariosOpcional } from './context/UsuariosContext';
import { esActivo, necesitaReabastecer } from './models/producto';
import Login from './pages/Login';
import Inventario from './pages/Inventario';
import Alertas from './pages/Alertas';
import Pendientes from './pages/Pendientes';
import Ganancias from './pages/Ganancias';
import Usuarios from './pages/Usuarios';
import CuentaEnEspera from './pages/CuentaEnEspera';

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

interface DefPestana {
  tab: string;
  ruta: string;
  etiqueta: string;
  icono: string;
  pagina: React.ReactElement;
  contador?: number;
}

/** Pestañas según el rol: el gerente y el supervisor ven 2; el admin, 5. */
const Pestanas: React.FC = () => {
  const { estado, puede } = useInventario();
  const usuarios = useUsuariosOpcional();
  const alertas = estado.productos.filter(p => esActivo(p) && necesitaReabastecer(p)).length;
  const pendientes = estado.productos.filter(p => !esActivo(p)).length;

  const pestanas: DefPestana[] = [
    { tab: 'inventario', ruta: '/inventario', etiqueta: 'Inventario', icono: cubeOutline, pagina: <Inventario /> },
    ...(puede.gestionarPrecios
      ? [{ tab: 'pendientes', ruta: '/pendientes', etiqueta: 'Pendientes', icono: hourglassOutline, pagina: <Pendientes />, contador: pendientes }]
      : []),
    { tab: 'alertas', ruta: '/alertas', etiqueta: 'Alertas', icono: alertCircleOutline, pagina: <Alertas />, contador: alertas },
    ...(puede.verGanancias ? [{ tab: 'ganancias', ruta: '/ganancias', etiqueta: 'Ganancias', icono: trendingUpOutline, pagina: <Ganancias /> }] : []),
    ...(puede.gestionarUsuarios
      ? [{ tab: 'usuarios', ruta: '/usuarios', etiqueta: 'Usuarios', icono: peopleOutline, pagina: <Usuarios />, contador: usuarios?.enEspera ?? 0 }]
      : [])
  ];

  return (
    <IonTabs>
      <IonRouterOutlet>
        {pestanas.map(t => (
          <Route key={t.tab} path={t.ruta} element={t.pagina} />
        ))}
        {/* Cualquier ruta que el rol no tenga (p. ej. /ganancias para un gerente) regresa al inventario */}
        <Route path="*" element={<Navigate to="/inventario" replace />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" data-testid="tab-bar" className={pestanas.length > 4 ? 'ca-tabs-compactas' : undefined}>
        {pestanas.map(t => (
          <IonTabButton key={t.tab} tab={t.tab} href={t.ruta} data-testid={`tab-${t.tab}`}>
            <IonIcon icon={t.icono} aria-hidden="true" />
            <IonLabel>{t.etiqueta}</IonLabel>
            {!!t.contador && (
              <IonBadge aria-label={`${t.contador} en ${t.etiqueta}`} data-testid={`badge-${t.tab}`}>
                {t.contador}
              </IonBadge>
            )}
          </IonTabButton>
        ))}
      </IonTabBar>
    </IonTabs>
  );
};

const AppShell: React.FC = () => {
  const { session, perfil, cargando } = useAuth();
  if (cargando) return <PantallaCarga />;
  if (!session) return <Login />;
  if (!perfil || perfil.rol === 'pendiente') return <CuentaEnEspera />;

  const contenido = (
    <IonReactRouter>
      <Pestanas />
    </IonReactRouter>
  );
  return (
    // key: al cambiar de usuario o de rol se reinicia todo (no quedan datos del anterior)
    <InventarioProvider key={`${perfil.id}:${perfil.rol}:${perfil.tienda_id}`} perfil={perfil}>
      {perfil.rol === 'admin' ? <UsuariosProvider>{contenido}</UsuariosProvider> : contenido}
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
