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
| Login y registro | Entrar con usuarios reales (Supabase Auth). Quien se registra queda **en espera** hasta que el Administrador le asigna rol. |
| Inventario | Productos activos con búsqueda por nombre, código o categoría, botones +/− y marca de stock bajo. Filtro por tienda para quien ve varias. |
| Agregar / editar producto | Nombre, código de barras (escrito o escaneado), categoría de una lista fija, cantidad, stock mínimo y foto (cámara o galería). El Administrador además elige tienda, precio de venta y costo. |
| Escanear *(app Android)* | Con la cámara: si el producto ya existe, abre un ajuste rápido de piezas (+1, +5, +10, +20); si no existe, busca el código en Open Food Facts y llena nombre, categoría y foto. El Supervisor solo consulta. |
| Alertas | Productos activos en su mínimo o por debajo, primero los más urgentes. |
| Pendientes *(Admin)* | Productos creados por los encargados que esperan precio. Se activan desde aquí. |
| Ganancias *(Admin)* | Margen del inventario por tienda y total: (precio de venta − costo) × piezas en stock. |
| Usuarios y tiendas *(Admin)* | Asignar rol y tienda a quien se registró; crear tiendas. |

### Roles

| Rol | Qué puede hacer |
| :--- | :--- |
| **Encargado de Inventario / Gerente de Tienda** (`gerente`) | Agregar y editar productos **de su tienda** y actualizar stock. No pone precios, no ve costos y no elimina. |
| **Supervisor de Zona** (`supervisor`) | Ver el inventario y las alertas de **todas las tiendas**. No modifica nada. |
| **Administrador General** (`admin`) | Todo: asignar roles, crear tiendas, poner y cambiar precios, activar productos, ver ganancias y eliminar. |
| En espera (`pendiente`) | Se acaba de registrar. No ve nada hasta que el Administrador le asigne rol. |

Las reglas se cumplen en la **base de datos** (políticas RLS y triggers), no solo en la app: aunque alguien use Postman con su token, un encargado no puede poner precios ni ver costos.

### Estados de un producto

1. **`pendiente_precio` (borrador):** el encargado crea el producto con nombre, código, categoría y stock, sin precio. No se vende, no aparece en el inventario ni en la búsqueda. El encargado lo ve aparte, en "Esperando precio".
2. Al Administrador le llega el aviso *"Nuevo producto pendiente de precio: Coca 600ml"* y la pestaña **Pendientes** muestra el contador.
3. **`activo`:** el Administrador pone precio de venta (y costo) y toca **Poner precio y activar**. Desde ese momento aparece en el inventario y se puede vender.

Si el Administrador no pone precio, no pasa nada malo: el producto se queda en Pendientes y no se vende. La base de datos rechaza activar un producto sin precio.

**Offline-first:** sin internet se puede seguir trabajando (agregar, editar, ajustar stock, tomar fotos, activar). Los cambios se guardan en el celular y se envían solos al volver la conexión. Lo único que necesita internet es la administración de usuarios y tiendas.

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
En Supabase → **SQL Editor**, ejecuta completos y en este orden:

1. `supabase/migrations/20261128000000_fase3_control_stock.sql`: tablas `productos` y `movimientos`, función `registrar_movimiento`, bucket de fotos y tiempo real.
2. `supabase/migrations/20261129000000_roles_tiendas.sql`: tablas `tiendas`, `perfiles` y `producto_costos`, roles, estados de producto y todas las políticas de acceso.
3. `supabase/migrations/20261129130000_categorias.sql`: categorías cerradas. La base de datos rechaza categorías que no estén en la lista; los productos viejos con otra categoría la conservan y siguen funcionando.

Las tres se pueden volver a correr sin problema. Si ya había productos, pasan a una tienda llamada "Tienda principal", en borrador.

Después, **nombra al primer Administrador** (regístrate en la app y luego, en el SQL Editor):

```sql
update public.perfiles set rol = 'admin' where email = 'tu-correo@ejemplo.com';
```

A partir de ahí, el Administrador asigna los demás roles desde la pestaña **Usuarios**.

Para la demo conviene desactivar *Authentication → Providers → Email → Confirm email*, así el registro entra directo.

### 4. Ejecutar
```bash
npm run dev               # http://localhost:5173
npm run dev -- --host     # también en la red local, para abrirla desde el celular (misma Wi-Fi)
```

En el navegador todo funciona excepto el **escáner**, que necesita la app Android.

### 5. Generar el APK (Android)
Requisitos: Android Studio con el SDK de Android y Java 21.

```bash
npm run build             # genera dist/ con el .env actual
npx cap sync android      # copia dist/ y los plugins al proyecto android/
npx cap open android      # abre Android Studio
```

En Android Studio: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**. El APK queda en `android/app/build/outputs/apk/debug/`. También se puede correr directo en un celular conectado por USB con **Run ▶**.

Notas:
* Cada vez que cambie el código o el `.env`, repite `npm run build` y `npx cap sync android`.
* El escáner usa Google ML Kit. En algunos celulares la primera vez descarga un módulo de Google: la app espera a que termine (hace falta internet esa primera vez).
* La búsqueda en Open Food Facts necesita internet. Sin conexión, el escaneo abre el formulario solo con el código.

---

## Modelo de datos

**`tiendas`**: `id`, `nombre` (único), `created_at`.

**`perfiles`** (uno por usuario de Supabase Auth; se crea solo al registrarse):

| Columna | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | uuid (PK) → `auth.users` | |
| `email`, `nombre` | text | |
| `rol` | text | `pendiente`, `gerente`, `supervisor` o `admin` |
| `tienda_id` | uuid → `tiendas` | Obligatoria para `gerente` |

**`productos`**

| Columna | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | uuid (PK) | Lo genera la app, para poder crear productos sin internet |
| `tienda_id` | uuid → `tiendas` | Al gerente se le asigna su tienda automáticamente |
| `usuario_id` | uuid → `auth.users` | Quién lo creó |
| `codigo_barras` | text | Opcional, único dentro de cada tienda |
| `nombre` | text | 1 a 80 caracteres |
| `categoria` | text | Opcional |
| `cantidad` | integer | ≥ 0. Se modifica con movimientos |
| `stock_minimo` | integer | ≥ 0. En o por debajo de este valor aparece en Alertas |
| `precio_venta` | numeric(10,2) | Solo lo escribe el admin. Obligatorio si está activo |
| `estado` | text | `pendiente_precio` o `activo` |
| `foto_url` | text | URL pública en Storage |
| `created_at`, `updated_at` | timestamptz | `updated_at` resuelve conflictos de edición |

**`producto_costos`** (solo admin): `producto_id` (PK), `precio_costo`, `updated_at`. Va en una tabla aparte para que RLS oculte el costo a los demás roles.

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

| Método | Ruta | Descripción | Quién |
| :--- | :--- | :--- | :--- |
| POST | `/auth/v1/signup` | Registrar usuario `{ "email", "password" }` | Cualquiera |
| POST | `/auth/v1/token?grant_type=password` | Iniciar sesión; devuelve `access_token` | Cualquiera |
| GET | `/rest/v1/perfiles?id=eq.{uid}` | Mi rol y mi tienda | Todos |
| GET | `/rest/v1/perfiles?order=created_at.desc` | Usuarios registrados | Admin |
| PATCH | `/rest/v1/perfiles?id=eq.{id}` | Asignar rol y tienda `{ "rol", "tienda_id" }` | Admin |
| GET | `/rest/v1/tiendas?order=nombre.asc` | Tiendas visibles | Todos |
| POST | `/rest/v1/tiendas` | Crear tienda `{ "nombre" }` | Admin |
| GET | `/rest/v1/productos?select=*&order=nombre.asc` | Productos que el rol puede ver | Todos |
| GET | `/rest/v1/productos?estado=eq.pendiente_precio` | Pendientes de precio | Admin |
| GET | `/rest/v1/productos?id=eq.{id}` | Obtener un producto | Todos |
| POST | `/rest/v1/productos` | Crear producto (el gerente lo crea en borrador) | Admin, gerente |
| PATCH | `/rest/v1/productos?id=eq.{id}` | Actualizar campos | Admin, gerente (sin precio ni estado) |
| PATCH | `/rest/v1/productos?id=eq.{id}` con `{ "precio_venta", "estado": "activo" }` | Poner precio y activar | Admin |
| PUT | `/rest/v1/productos?id=eq.{id}` | Reemplazar el producto completo (cuerpo con **todas** las columnas) | Admin |
| DELETE | `/rest/v1/productos?id=eq.{id}` | Eliminar producto (y su historial) | Admin |
| GET | `/rest/v1/producto_costos` | Costos (para ganancias) | Admin |
| POST | `/rest/v1/producto_costos` (`Prefer: resolution=merge-duplicates`) | Guardar costo `{ "producto_id", "precio_costo" }` | Admin |
| POST | `/rest/v1/rpc/registrar_movimiento` | Sumar o restar piezas `{ "p_id", "p_producto_id", "p_delta" }` | Admin, gerente |
| GET | `/rest/v1/movimientos?producto_id=eq.{id}&order=realizado_en.desc` | Historial de un producto | Todos |
| POST | `/storage/v1/object/fotos-productos/{tienda_id}/{archivo}.jpg` | Subir foto | Admin, gerente de esa tienda |

La colección de Postman está en `docs/ComerciApp-Fase3.postman_collection.json`.

---

## Arquitectura

```
src/
├── models/producto.ts          Tipos y reglas (stock bajo, estados, margen)
├── models/perfil.ts            Roles y qué puede hacer cada uno
├── services/                   Lógica sin interfaz (TypeScript puro)
│   ├── escaner.ts              Escáner nativo de códigos (ML Kit)
│   ├── catalogoExterno.ts      Datos del producto por código (Open Food Facts)
│   ├── supabase.ts             Cliente único, lee .env
│   ├── authService.ts          Login, registro y cierre de sesión
│   ├── perfilesApi.ts          Rol y tienda de cada usuario; crear tiendas
│   ├── productosApi.ts         Endpoints: productos, costos, tiendas, RPC, Storage, Realtime
│   ├── almacenLocal.ts         Caché local con @capacitor/preferences
│   ├── red.ts                  Estado de conexión con @capacitor/network
│   └── inventarioService.ts    Offline-first: cola de cambios y sincronización
├── context/                    Puente entre los servicios y React (sesión y perfil, inventario, usuarios)
├── hooks/useEditorProducto.tsx Abre el formulario y muestra el toast
├── components/                 Lista, formulario, barra de conexión, encabezado
└── pages/                      Login, Cuenta en espera, Inventario, Alertas, Pendientes, Ganancias, Usuarios
```

Las pantallas nunca llaman a Supabase directamente: usan `useInventario()`, que expone el estado y las acciones de `InventarioService`. Las pestañas se arman según el rol (`permisos()` en `models/perfil.ts`); el gerente y el supervisor ven 2 y el admin 5. Si alguien escribe una ruta que su rol no tiene, regresa al inventario.

### Offline-first y sincronización

1. Cada acción se guarda primero en el celular como una **operación** (crear, editar, movimiento, foto, costo, eliminar) y la pantalla se actualiza al instante. El rol del usuario también se guarda en el celular, así la app abre sin internet con los permisos correctos.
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
npx vitest run      # App, roles, servicios, escáner y catálogo externo (54 pruebas)
npm run test.db     # Migraciones, políticas RLS por rol y categorías en PostgreSQL embebido (36 + 51 + 10 comprobaciones)
npm run lint
npm run build
```

Prueba manual del modo offline:

* **Navegador:** DevTools → Network → *Offline*. No recargues la página sin internet: el navegador necesita descargar la app. En el APK sí abre sin conexión.
* **Celular:** modo avión.

---

## Flujo de la demo

Tres sesiones (por ejemplo, tres pestañas o tres celulares):

1. **Admin** inicia sesión y crea las tiendas "Centro" y "Playa".
2. **Encargado** y **Supervisor** se registran: quedan en espera. El Admin les asigna rol (Centro para el encargado) y sus pantallas cambian solas.
3. **Encargado** agrega "Coca-Cola 600ml" sin precio: queda en borrador y no aparece en el inventario.
4. **Admin** recibe el aviso, entra a **Pendientes**, pone precio y costo y lo activa.
5. **Encargado** ya lo ve en su inventario con precio. Corta el internet, vende piezas, reconecta y se sincroniza.
6. **Supervisor** ve las dos tiendas en modo consulta; si intenta abrir /ganancias, regresa al inventario.
7. **Admin** revisa **Ganancias** y las **Alertas** de stock bajo.
