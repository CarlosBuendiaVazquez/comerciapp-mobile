# ComerciApp · Aplicación Móvil Híbrida

> **Proyecto Integrador – Fase 3 (v0.8.0-avance3)**
> **Materia:** Desarrollo de Aplicaciones Móviles Híbridas
> **Institución:** Instituto Tecnológico de Cancún
> **Carrera:** Ingeniería en Sistemas Computacionales

**ComerciApp: control de stock para pequeños negocios que funciona incluso sin internet y avisa cuando un producto se está acabando.**

---

## Funcionalidad

| Pantalla | Para qué sirve |
| :--- | :--- |
| Login y registro | Entrar con usuarios reales (Supabase Auth). Cada cuenta es un negocio con su propio inventario. |
| Inventario | Lista con búsqueda por nombre o código, botones +/− para piezas y marca de stock bajo. |
| Agregar / editar producto | Nombre, código de barras, cantidad, stock mínimo y foto. |
| Alertas | Productos en su mínimo o por debajo, primero los más urgentes. La pestaña muestra cuántos hay. |

**Offline-first:** sin internet se puede seguir trabajando (agregar, editar, ajustar stock, tomar fotos, eliminar). Los cambios se guardan en el celular y se envían solos al volver la conexión.

---

## Stack tecnológico

* **Frontend:** Ionic Framework 9 + React 19 + TypeScript
* **Contenedor nativo:** Capacitor 8 (`@capacitor/preferences`, `@capacitor/network`)
* **Backend:** Supabase (PostgreSQL, Auth, Storage, Realtime)
* **Pruebas:** Vitest + Testing Library, PGlite (base de datos), Cypress
* **Gestión:** Jira (Kanban), Git y GitHub

---

## Integrantes del equipo y roles

| Integrante | Rol principal | Sub-roles / Responsabilidades |
| :--- | :--- | :--- |
| **Emilio Loeza Muñoz** | Gestión de proyecto y arquitectura | QA Testing, DevOps y control de versiones |
| **Carlos Buendía Vázquez** | Programador frontend mobile | Diseño UI/UX (kits open source) y maquetado |
| **Yahir Alexis Martín Uluac** | Programador backend | Integración nativa (Capacitor) y base de datos |

---

## Instalación local

### Prerrequisitos
* Node.js 20 o superior y npm
* Un proyecto de Supabase (gratis en [supabase.com](https://supabase.com))

### 1. Instalar dependencias
```bash
npm install
```

### 2. Variables de entorno
Copia `.env.example` como `.env` (este archivo **no** se sube a GitHub) y llénalo con los datos de *Supabase → Project Settings → API*:

| Variable | Descripción | Ejemplo |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | URL del proyecto | `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Clave pública (*anon* / *publishable*). La seguridad la dan las políticas RLS. | `sb_publishable_…` |

### 3. Base de datos
En Supabase → **SQL Editor**, ejecuta completo `supabase/migrations/20261128000000_fase3_control_stock.sql`. Crea:

* Tabla `productos` y tabla `movimientos` (historial de entradas y salidas).
* Políticas RLS: cada usuario solo ve y modifica lo suyo.
* Función `registrar_movimiento` para ajustar el stock sin perder ventas.
* Bucket `fotos-productos` en Storage y tiempo real para `productos`.

Para la demo conviene desactivar *Authentication → Providers → Email → Confirm email*, así el registro entra directo.

### 4. Ejecutar
```bash
npm run dev          # http://localhost:5173
npm run dev:movil    # HTTPS en la red local, para probar desde el celular
```

---

## Modelo de datos

**`productos`**

| Columna | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | uuid (PK) | Lo genera la app, para poder crear productos sin internet |
| `usuario_id` | uuid → `auth.users` | Se llena solo con el usuario de la sesión |
| `codigo_barras` | text | Opcional, único dentro del inventario de cada usuario |
| `nombre` | text | 1 a 80 caracteres |
| `cantidad` | integer | ≥ 0. Se modifica con movimientos |
| `stock_minimo` | integer | ≥ 0. En o por debajo de este valor aparece en Alertas |
| `foto_url` | text | URL pública en Storage |
| `created_at` | timestamptz | Fecha de alta |
| `updated_at` | timestamptz | Hora del último cambio (para resolver conflictos) |

**`movimientos`**: `id` (lo genera la app), `producto_id`, `usuario_id`, `delta` (+3, −1…), `cantidad_resultante`, `realizado_en` (hora en el celular), `created_at`.

---

## Endpoints (API REST de Supabase)

Todas las peticiones llevan los encabezados:

```
apikey: <VITE_SUPABASE_ANON_KEY>
Authorization: Bearer <access_token del usuario>
Content-Type: application/json
```

El `access_token` se obtiene al iniciar sesión. Sin él, RLS devuelve una lista vacía.

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| POST | `/auth/v1/signup` | Registrar usuario `{ "email", "password" }` |
| POST | `/auth/v1/token?grant_type=password` | Iniciar sesión; devuelve `access_token` |
| GET | `/rest/v1/productos?select=*&order=nombre.asc` | Listar productos del usuario |
| GET | `/rest/v1/productos?id=eq.{id}` | Obtener un producto |
| GET | `/rest/v1/productos?select=*&cantidad=lte.stock_minimo` ¹ | Productos con stock bajo |
| POST | `/rest/v1/productos` | Crear producto (encabezado `Prefer: return=representation`) |
| PATCH | `/rest/v1/productos?id=eq.{id}` | Actualizar campos de un producto |
| PUT | `/rest/v1/productos?id=eq.{id}` | Reemplazar el producto completo (cuerpo con **todas** las columnas, incluido `id` y `usuario_id`) |
| DELETE | `/rest/v1/productos?id=eq.{id}` | Eliminar producto (y su historial) |
| POST | `/rest/v1/rpc/registrar_movimiento` | Sumar o restar piezas `{ "p_id", "p_producto_id", "p_delta", "p_realizado_en" }` |
| GET | `/rest/v1/movimientos?producto_id=eq.{id}&order=realizado_en.desc` | Historial de un producto |
| POST | `/storage/v1/object/fotos-productos/{usuario_id}/{archivo}.jpg` | Subir foto |

¹ PostgREST no compara dos columnas en un filtro; la app calcula las alertas en el celular. En Postman se puede listar todo y revisar.

La colección de Postman está en `docs/ComerciApp-Fase3.postman_collection.json`.

---

## Arquitectura

```
src/
├── models/producto.ts          Tipos y reglas (stock bajo / agotado)
├── services/                   Lógica sin interfaz (TypeScript puro)
│   ├── supabase.ts             Cliente único, lee .env
│   ├── authService.ts          Login, registro y cierre de sesión
│   ├── productosApi.ts         Endpoints: GET, POST, PATCH, DELETE, RPC, Storage, Realtime
│   ├── almacenLocal.ts         Caché local con @capacitor/preferences
│   ├── red.ts                  Estado de conexión con @capacitor/network
│   └── inventarioService.ts    Offline-first: cola de cambios y sincronización
├── context/                    Puente entre los servicios y React
├── hooks/useEditorProducto.tsx Abre el formulario y muestra el toast
├── components/                 Lista, formulario, barra de conexión, encabezado
└── pages/                      Login, Inventario, Alertas
```

Las pantallas nunca llaman a Supabase directamente: usan `useInventario()`, que expone el estado y las acciones de `InventarioService`.

### Offline-first y sincronización

1. Cada acción se guarda primero en el celular como una **operación** (crear, editar, movimiento, foto, eliminar) y la pantalla se actualiza al instante.
2. Si hay internet, la cola se envía en orden. Si no, espera y la barra superior muestra **Sin internet** y cuántos cambios hay pendientes.
3. `@capacitor/network` avisa cuando vuelve la conexión; entonces se envía la cola y se descarga la versión del servidor.
4. Lo que ve la pantalla = último estado del servidor + operaciones pendientes. Los productos con cambios sin enviar muestran **Pendiente de sincronizar**.

**Conflictos**

* **Cantidad:** se envía como movimiento (+1, −3) y no como valor final. Si dos celulares venden sin internet, las ventas se suman en vez de pisarse.
* **Reintentos:** cada movimiento y cada alta llevan un id único. Si la respuesta se pierde y la app reintenta, el servidor no lo aplica dos veces.
* **Nombre, código, mínimo y foto:** gana el cambio más reciente según `updated_at` (la hora en que se hizo). Si el servidor tiene uno posterior, se conserva y se avisa.
* **Eliminados:** borrar sin internet un producto que nunca llegó al servidor no envía nada. Editar uno que otro dispositivo borró no lo recrea.
* **Errores de datos** (por ejemplo, código de barras repetido): se avisa con un toast y la cola sigue avanzando.

### Retroalimentación visual

* **Skeleton:** primera carga de la lista.
* **Spinner:** al iniciar sesión, al guardar y en la barra "Sincronizando…".
* **Toast:** guardado (verde), guardado sin internet (amarillo), sincronización completada, conflictos y errores (rojo).

---

## Pruebas

```bash
npx vitest run      # App y servicios: offline, reconexión, duplicados, conflictos (27 pruebas)
npm run test.db     # Migración y políticas RLS en PostgreSQL embebido (36 comprobaciones)
npm run lint
npm run build
```

Prueba manual del modo offline:

* **Navegador:** DevTools → Network → *Offline*. No recargues la página sin internet: el navegador necesita descargar la app. En el APK sí abre sin conexión.
* **Celular:** modo avión.

---

## Flujo de la demo

Login → inventario con datos del servidor → agregar un producto → cortar el internet → registrar cambios sin conexión → reconectar y ver la sincronización → alerta de stock bajo.
