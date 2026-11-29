import React, { useState } from 'react';
import { IonContent, IonIcon, IonPage, IonSpinner } from '@ionic/react';
import { alertCircleOutline, checkmarkCircleOutline, logInOutline, personAddOutline, cubeOutline } from 'ionicons/icons';
import { useAuth } from '../context/AuthContext';

type Modo = 'entrar' | 'registro';

const Login: React.FC = () => {
  const { iniciarSesion, registrarse } = useAuth();
  const [modo, setModo] = useState<Modo>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const cambiarModo = (m: Modo) => {
    setModo(m);
    setError(null);
    setExito(null);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setExito(null);
    if (!email || !password) return setError('Escribe tu correo y tu contraseña.');
    if (modo === 'registro') {
      if (password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres.');
      if (password !== confirmar) return setError('Las contraseñas no coinciden.');
    }
    setEnviando(true);
    try {
      if (modo === 'entrar') {
        await iniciarSesion(email, password);
      } else {
        const { requiereConfirmacion } = await registrarse(email, password);
        if (requiereConfirmacion) {
          setExito('Cuenta creada. Revisa tu correo y abre el enlace para confirmarla; después inicia sesión.');
          cambiarModo('entrar');
          setExito('Cuenta creada. Revisa tu correo y abre el enlace para confirmarla; después inicia sesión.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    } finally {
      setEnviando(false);
    }
  };

  const esRegistro = modo === 'registro';

  return (
    <IonPage>
      <IonContent className="ca-content">
        <main className="ca-login">
          <div className="ca-login__caja">
            <div className="ca-login__marca">
              <div className="ca-header__logo" aria-hidden="true">
                <IonIcon icon={cubeOutline} />
              </div>
              <h1>ComerciApp</h1>
              <p>Control de stock para tu negocio, incluso sin internet</p>
            </div>

            <form className="ca-card ca-form" onSubmit={onSubmit} noValidate data-testid="form-login">
              <div className="ca-segmento" role="tablist" aria-label="Elige una opción">
                <button type="button" role="tab" aria-selected={!esRegistro} onClick={() => cambiarModo('entrar')}>
                  Iniciar sesión
                </button>
                <button type="button" role="tab" aria-selected={esRegistro} onClick={() => cambiarModo('registro')}>
                  Crear cuenta
                </button>
              </div>

              {error && (
                <div className="ca-aviso ca-aviso--error" role="alert">
                  <IonIcon icon={alertCircleOutline} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
              {exito && (
                <div className="ca-aviso ca-aviso--exito" role="status">
                  <IonIcon icon={checkmarkCircleOutline} aria-hidden="true" />
                  <span>{exito}</span>
                </div>
              )}

              <div className="ca-campo">
                <label htmlFor="login-email">Correo electrónico</label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  placeholder="ejemplo@correo.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                />
              </div>

              <div className="ca-campo">
                <label htmlFor="login-password">Contraseña</label>
                <div className="ca-pass">
                  <input
                    id="login-password"
                    type={verPassword ? 'text' : 'password'}
                    autoComplete={esRegistro ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    aria-describedby={esRegistro ? 'login-password-ayuda' : undefined}
                  />
                  <button type="button" onClick={() => setVerPassword(v => !v)} aria-pressed={verPassword}>
                    {verPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                {esRegistro && <span id="login-password-ayuda" className="ca-campo__ayuda">Mínimo 6 caracteres.</span>}
              </div>

              {esRegistro && (
                <div className="ca-campo">
                  <label htmlFor="login-confirmar">Confirma la contraseña</label>
                  <input
                    id="login-confirmar"
                    type={verPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmar}
                    onChange={e => setConfirmar(e.target.value)}
                  />
                </div>
              )}

              <button type="submit" className="ca-btn ca-btn--primario ca-btn--bloque" disabled={enviando}>
                {enviando ? (
                  <IonSpinner name="crescent" aria-hidden="true" />
                ) : (
                  <IonIcon icon={esRegistro ? personAddOutline : logInOutline} aria-hidden="true" />
                )}
                {enviando ? 'Un momento…' : esRegistro ? 'Crear cuenta' : 'Entrar'}
              </button>
            </form>
          </div>
        </main>
      </IonContent>
    </IonPage>
  );
};

export default Login;
