import React, { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSkeletonText, IonSpinner, useIonToast } from '@ionic/react';
import { addOutline, alertCircleOutline, peopleOutline, saveOutline, storefrontOutline, timeOutline } from 'ionicons/icons';
import AppHeader from '../components/AppHeader';
import { useInventario } from '../context/InventarioContext';
import { useUsuarios } from '../context/UsuariosContext';
import { NOMBRE_ROL, type Perfil, type Rol } from '../models/perfil';
import { tiempoRelativo } from '../utils/formato';

const ROLES: Rol[] = ['pendiente', 'gerente', 'supervisor', 'admin'];

const FilaUsuario: React.FC<{ perfil: Perfil; esYo: boolean }> = ({ perfil, esYo }) => {
  const { estado } = useInventario();
  const { asignar } = useUsuarios();
  const [toast] = useIonToast();
  const [rol, setRol] = useState<Rol>(perfil.rol);
  const [tienda, setTienda] = useState(perfil.tienda_id ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRol(perfil.rol);
    setTienda(perfil.tienda_id ?? '');
  }, [perfil.rol, perfil.tienda_id]);

  const cambio = rol !== perfil.rol || (rol === 'gerente' && tienda !== (perfil.tienda_id ?? ''));

  const guardar = async () => {
    if (rol === 'gerente' && !tienda) return setError('Elige la tienda que va a manejar.');
    setError(null);
    setGuardando(true);
    try {
      await asignar(perfil.id, rol, rol === 'gerente' ? tienda : null);
      toast({ message: `${perfil.email}: ahora es ${NOMBRE_ROL[rol]}`, color: 'success', duration: 2500, position: 'top' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const idRol = `rol-${perfil.id}`;
  const idTienda = `tienda-${perfil.id}`;
  return (
    <li className={`ca-usuario ${perfil.rol === 'pendiente' ? 'ca-usuario--espera' : ''}`} data-testid="usuario">
      <div>
        <p className="ca-lista__titulo">
          {perfil.nombre || perfil.email}
          {esYo && <span className="ca-texto-2" style={{ fontWeight: 600 }}> (tú)</span>}
        </p>
        <p className="ca-lista__sub">
          {perfil.nombre ? `${perfil.email} · ` : ''}
          {perfil.rol === 'pendiente' ? (
            <strong style={{ color: '#92400e' }}>En espera de rol</strong>
          ) : (
            NOMBRE_ROL[perfil.rol]
          )}
          {perfil.created_at && ` · se registró ${tiempoRelativo(perfil.created_at)}`}
        </p>
      </div>
      <div className="ca-fila-2">
        <div className="ca-campo">
          <label htmlFor={idRol}>Rol</label>
          <select id={idRol} value={rol} onChange={e => setRol(e.target.value as Rol)} disabled={esYo}>
            {ROLES.map(r => (
              <option key={r} value={r}>{NOMBRE_ROL[r]}</option>
            ))}
          </select>
        </div>
        {rol === 'gerente' && (
          <div className="ca-campo">
            <label htmlFor={idTienda}>Tienda</label>
            <select id={idTienda} value={tienda} onChange={e => setTienda(e.target.value)} aria-invalid={!!error && !tienda}>
              <option value="">Elige…</option>
              {estado.tiendas.map(t => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {esYo && <span className="ca-campo__ayuda">No puedes cambiar tu propio rol.</span>}
      {error && <span className="ca-campo__error" role="alert">{error}</span>}
      {cambio && (
        <button className="ca-btn ca-btn--primario ca-btn--chico" onClick={guardar} disabled={guardando}>
          {guardando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={saveOutline} aria-hidden="true" />}
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
      )}
    </li>
  );
};

/** Solo Administrador: asigna rol y tienda a quienes se registran, y crea tiendas. */
const Usuarios: React.FC = () => {
  const { estado, perfil: yo } = useInventario();
  const { perfiles, cargando, error, recargar, crearTienda } = useUsuarios();
  const [toast] = useIonToast();
  const [nuevaTienda, setNuevaTienda] = useState('');
  const [creando, setCreando] = useState(false);
  const [errorTienda, setErrorTienda] = useState<string | null>(null);

  const enEspera = perfiles.filter(p => p.rol === 'pendiente');
  const resto = perfiles.filter(p => p.rol !== 'pendiente');

  const agregarTienda = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = nuevaTienda.trim();
    if (!nombre) return setErrorTienda('Escribe el nombre de la tienda.');
    setErrorTienda(null);
    setCreando(true);
    try {
      await crearTienda(nombre);
      setNuevaTienda('');
      toast({ message: `Tienda «${nombre}» creada`, color: 'success', duration: 2500, position: 'top' });
    } catch (err) {
      setErrorTienda((err as Error).message);
    } finally {
      setCreando(false);
    }
  };

  return (
    <IonPage>
      <AppHeader seccion="Usuarios y tiendas" icono={peopleOutline} />
      <IonContent className="ca-content ion-padding">
        <IonRefresher slot="fixed" onIonRefresh={e => recargar().finally(() => e.detail.complete())}>
          <IonRefresherContent pullingText="Desliza para actualizar" refreshingText="Actualizando…" />
        </IonRefresher>
        <div className="ca-contenedor">
          {error && (
            <div className="ca-aviso ca-aviso--error" role="alert">
              <IonIcon icon={alertCircleOutline} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <section className="ca-card" aria-labelledby="titulo-espera">
            <h2 id="titulo-espera" className="ca-card__titulo">
              <IonIcon icon={timeOutline} aria-hidden="true" />
              En espera de rol ({enEspera.length})
            </h2>
            <p className="ca-texto-2" style={{ marginTop: -6 }}>
              Se registraron en la app. No pueden ver nada hasta que les asignes un rol.
            </p>
            {cargando ? (
              <IonSkeletonText animated style={{ height: 80, borderRadius: 12 }} />
            ) : enEspera.length === 0 ? (
              <p className="ca-texto-2">Nadie está esperando.</p>
            ) : (
              <ul className="ca-usuarios">
                {enEspera.map(p => <FilaUsuario key={p.id} perfil={p} esYo={p.id === yo.id} />)}
              </ul>
            )}
          </section>

          <section className="ca-card" aria-labelledby="titulo-equipo">
            <h2 id="titulo-equipo" className="ca-card__titulo">
              <IonIcon icon={peopleOutline} aria-hidden="true" />
              Equipo ({resto.length})
            </h2>
            {cargando ? (
              <IonSkeletonText animated style={{ height: 120, borderRadius: 12 }} />
            ) : (
              <ul className="ca-usuarios">
                {resto.map(p => <FilaUsuario key={p.id} perfil={p} esYo={p.id === yo.id} />)}
              </ul>
            )}
          </section>

          <section className="ca-card" aria-labelledby="titulo-tiendas">
            <h2 id="titulo-tiendas" className="ca-card__titulo">
              <IonIcon icon={storefrontOutline} aria-hidden="true" />
              Tiendas ({estado.tiendas.length})
            </h2>
            <ul className="ca-lista">
              {estado.tiendas.map(t => (
                <li key={t.id}>
                  <span className="ca-lista__titulo">{t.nombre}</span>
                  <span className="ca-texto-2" style={{ fontSize: 14 }}>
                    {perfiles.filter(p => p.tienda_id === t.id && p.rol === 'gerente').length} encargados ·{' '}
                    {estado.productos.filter(p => p.tienda_id === t.id).length} productos
                  </span>
                </li>
              ))}
            </ul>
            <form className="ca-form" onSubmit={agregarTienda} noValidate style={{ marginTop: 12 }}>
              <div className="ca-campo">
                <label htmlFor="nueva-tienda">Nueva tienda</label>
                <input id="nueva-tienda" value={nuevaTienda} onChange={e => setNuevaTienda(e.target.value)} maxLength={60} placeholder="Ej. Sucursal Centro" aria-invalid={!!errorTienda} />
                {errorTienda && <span className="ca-campo__error" role="alert">{errorTienda}</span>}
              </div>
              <button type="submit" className="ca-btn ca-btn--secundario" disabled={creando}>
                {creando ? <IonSpinner name="crescent" aria-hidden="true" /> : <IonIcon icon={addOutline} aria-hidden="true" />}
                Crear tienda
              </button>
            </form>
          </section>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default Usuarios;
