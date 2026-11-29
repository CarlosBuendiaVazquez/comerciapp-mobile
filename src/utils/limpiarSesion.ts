/**
 * Borrado profundo del almacenamiento local al cerrar sesión.
 * Evita que credenciales o tokens de Supabase persistan entre usuarios
 * en el mismo dispositivo (el error de persistencia que ya habían detectado).
 */
export const limpiarAlmacenamientoLocal = async (): Promise<void> => {
  try {
    localStorage.clear();
  } catch {
    /* almacenamiento bloqueado: nada que limpiar */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* idem */
  }

  try {
    if (typeof indexedDB !== 'undefined' && 'databases' in indexedDB) {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .filter(db => !!db.name)
          .map(
            db =>
              new Promise<void>(resolve => {
                const req = indexedDB.deleteDatabase(db.name as string);
                req.onsuccess = req.onerror = req.onblocked = () => resolve();
              })
          )
      );
    }
  } catch {
    /* algunos WebViews no soportan indexedDB.databases() */
  }
};
