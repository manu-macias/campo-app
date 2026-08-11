# 🌱 campo-app

App de gestión para grupos de productores agropecuarios: varios socios comparten un grupo con su contrato, registran las ventas de cada grano con el precio oficial de pizarra del día, y ven el reparto de la plata socio por socio.

Es la evolución multi-usuario de dos prototipos previos ([agro-dashboard](https://github.com/manu-macias/agro-dashboard) y [herramientas-campo](https://github.com/manu-macias/herramientas-campo)): la misma lógica de decisión y precios, pero con cuentas reales y datos aislados por grupo.

> **Estado:** en producción → **[campo-app-six.vercel.app](https://campo-app-six.vercel.app)**
> Fases 1 a 9 terminadas. Falta empaquetar para las stores (Android está generado, iOS no).

---

## Arquitectura

```
Productor                                  ┌─ Auth (Google + Apple OAuth)
   │ login                                 │
   ▼                                       ├─ Postgres (los datos)
App React ──── Capacitor ────▶ Supabase ◀──┤
   ├─ Web (Vercel)                         └─ RLS (aislamiento por grupo)
   ├─ Android (Play Store)
   └─ iOS (App Store)
```

- **Un solo código base (React + Vite)** que corre como web y, vía **Capacitor**, como app nativa Android/iOS publicable en ambas tiendas.
- **Supabase** resuelve login + base de datos + seguridad en una sola pieza, con plan gratis. El mismo backend sirve para web y nativo.
- **Row-Level Security (RLS):** cada usuario accede solo a los datos de los grupos donde es miembro, forzado en la base de datos (no en el cliente). El cliente solo decide **qué mostrar**; lo que se puede **hacer** lo decide Postgres.
- **precios** es la única tabla **compartida/global** (serie diaria de los granos y el dólar); el resto es por grupo.

## Modelo de datos

| Tabla | Qué guarda | Alcance |
|-------|------------|---------|
| `grupos` | La explotación / grupo de socios (raíz del tenant) | por grupo |
| `miembros` | Qué usuarios entran a qué grupo y con qué rol (`admin` / `socio`) | por grupo |
| `invitaciones` | Códigos de un solo uso para sumar gente al grupo | por grupo |
| `perfiles` | Datos del usuario (1:1 con `auth.users`) + grupo activo | por usuario |
| `socios` | Integrantes del reparto: nombre + participación (tn o %) | por grupo |
| `campanias` | El contrato: qué granos, cuánto de cada uno, stock de dólares | por grupo |
| `ventas` | Cada línea de venta: socio, fecha, grano, tn, **precio del día**, importe | por grupo |
| `precios` | Serie diaria de soja, trigo, maíz, girasol, sorgo (BCR) y dólar oficial | **compartida** |

Tres decisiones que sostienen todo lo demás:

- **`ventas.importe` es una columna calculada** (`toneladas × precio_soja`), así la facturación sale exacta sin depender del precio actual. La columna se sigue llamando `precio_soja` por compatibilidad, pero desde la Fase 6 guarda *el precio del grano de esa venta*.
- **`socios` ≠ usuarios.** Un socio es una fila del reparto; puede tener una cuenta conectada o no. `miembros.socio_id` es el puente entre ambos mundos.
- **Una venta puede ser de varios socios.** Las filas que comparten `operacion_id` son la misma operación: individual = 1 fila, conjunta = N filas con el mismo id.

### Migraciones

Cada archivo es idempotente y hace backfill de lo que ya existía. **El orden importa**:

| # | Archivo | Qué agrega |
|---|---------|-----------|
| 1 | [`schema.sql`](supabase/schema.sql) | Tablas base e índices |
| 2 | [`rls.sql`](supabase/rls.sql) | RLS + policies |
| 3 | [`miembros.sql`](supabase/miembros.sql) | Fase 5 · grupos compartidos: membresías, roles, invitaciones |
| 4 | [`desvincular-socio.sql`](supabase/desvincular-socio.sql) | Fase 5b · sacar a alguien del grupo archivando su historial |
| 5 | [`perfil.sql`](supabase/perfil.sql) | Fase 7 · salir de un grupo / eliminar cuenta, con candados |
| 6 | [`granos.sql`](supabase/granos.sql) | Fase 6 · múltiples granos por contrato |
| 7 | [`stock.sql`](supabase/stock.sql) | Fase 7 · cuánto hay de cada grano + stock de dólares |
| 8 | [`operaciones.sql`](supabase/operaciones.sql) | Fase 8 · ventas individuales vs. conjuntas (`operacion_id`) |
| 9 | [`cobro.sql`](supabase/cobro.sql) | Fase 9 · plazo de cobro por venta |

Cada archivo arranca con un comentario que explica qué resuelve y después de cuál va. [`seed.example.sql`](supabase/seed.example.sql) es una plantilla de datos de ejemplo.

## Cómo montar la base de datos

1. Crear un proyecto en [supabase.com](https://supabase.com) (gratis).
2. **Authentication → Providers → Google:** habilitarlo (con un OAuth client de Google Cloud).
3. **SQL Editor:** correr los archivos de `supabase/` **en el orden de la tabla de arriba**.
4. Verificar en **Authentication → Policies** que RLS quede activo en todas las tablas.

Para probar el aislamiento: logueate con dos cuentas distintas y confirmá que cada una solo ve sus propios grupos.

> **Ojo con el SQL Editor de Supabase:** el autocompletado puede corromper el SQL pegado (mete alias o rompe saltos de línea). Antes de darle *Run*, verificá que lo que quedó en el editor sea idéntico al archivo.

## Cómo correr la app

```bash
npm install
cp .env.example .env      # completá VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run dev               # http://localhost:5180
```

Sin `.env` configurado, la app muestra un aviso en vez de romper. Con las credenciales puestas: login (Google/Apple) → si es tu primer ingreso, el wizard de onboarding (5 pasos) → dashboard.

El dev server escucha en `0.0.0.0`, así que desde el celular en la misma WiFi se abre con `http://<ip-de-la-mac>:5180` — la forma más rápida de probar la UI en un teléfono de verdad.

Estructura:
```
src/
├── App.jsx              gate de sesión (login / onboarding / dashboard)
├── supabaseClient.js    cliente de Supabase (PKCE)
├── auth/Login.jsx       login Google + Apple
├── onboarding/          wizard: bienvenida → grupo → cuántos socios → socios → contrato
├── dashboard/           las 5 pestañas + Perfil + controles compartidos
├── lib/db.js            altas/consultas en Supabase
├── lib/scoring.js       algoritmo de decisión + catálogo de granos
├── lib/ticket.js        ticket de reparto en PNG, para mandar por WhatsApp
└── lib/nativeAuth.js    OAuth en web y en nativo (deep link)
```

### Las pantallas

| Pestaña | Qué hace |
|---------|----------|
| **Ventas** | Registrar una operación: grano (o dólares), fecha, toneladas y socios. El precio sale de la pizarra vigente en la fecha elegida. Individual o conjunta. |
| **Historia** | El historial de operaciones, con el reparto por socio, una barra de progreso venta → cobro y un ticket en PNG para mandar por WhatsApp. El admin puede borrar una venta (doble confirmación). |
| **Decisión** | Scoring de precio de grano y dólar contra su promedio, más el contexto del productor (stock, urgencia, expectativa) → veredicto. |
| **Precios** | Gráfico diario del grano elegido y del dólar. El dólar es el **promedio compra-venta** del oficial. |
| **Socios** | El reparto y el estado de conexión de cada socio (cuenta conectada / invitación enviada / sin cuenta). El admin genera códigos de invitación de un solo uso. |
| **Perfil** | Editar el nombre, cambiar de grupo activo, unirse con un código, salir del grupo, eliminar la cuenta. |

## Job de precios

[`scripts/update_prices.py`](scripts/update_prices.py) puebla la tabla `precios` con la serie diaria de los cinco granos (API Cámara Arbitral de la BCR) y el dólar oficial (dolarapi.com + ArgentinaDatos para la historia). Misma lógica que `herramientas-campo/scripts/update_prices.py`, adaptada para escribir en Supabase (upsert por `fecha`, vía PostgREST) en vez de `prices.json`.

- Sin dependencias (solo stdlib de Python 3).
- Escribe con la **SERVICE_ROLE key**, necesaria porque la policy de `precios` solo permite `SELECT` a `authenticated`. Esa key nunca va al cliente ni al repo: es un secret de GitHub.
- Corre vía [`.github/workflows/update-precios.yml`](.github/workflows/update-precios.yml): **tres veces por día**, lunes a viernes (10:20 / 14:10 / 18:00 ART), o manual con *Run workflow*. La pizarra no sale a una hora fija, así que una sola corrida diaria se perdía el precio algunos días.

Secrets a cargar en **Settings → Secrets and variables → Actions**:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API → `service_role`, **secret**)

Correrlo a mano en local:
```bash
SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=xxx python3 scripts/update_prices.py
```

## 📱 Móvil y publicación en stores

Objetivo: una sola app que sea **web + Android (Play Store) + iOS (App Store)**, con un único código base React envuelto con [Capacitor](https://capacitorjs.com).

- **Config:** [`capacitor.config.json`](capacitor.config.json) — `appId` `ar.campoapp.app`, esquema propio `campoapp://` para el deep link de OAuth.
- **OAuth nativo:** [`src/lib/nativeAuth.js`](src/lib/nativeAuth.js) maneja el login en web y en nativo. En nativo abre el OAuth en el navegador del sistema (`@capacitor/browser`) y captura la vuelta por deep link `campoapp://login-callback` (`@capacitor/app` → `appUrlOpen`), intercambiando el `code` con **flujo PKCE**. El cliente Supabase usa `flowType: 'pkce'` y `detectSessionInUrl` solo en web.
- **Android:** proyecto generado en [`android/`](android/); el intent-filter del esquema `campoapp` ya está en el `AndroidManifest.xml`.
- **iOS:** todavía **no** generado — `npx cap add ios` requiere [CocoaPods](https://capacitorjs.com/docs/getting-started/environment-setup#homebrew) instalado (`brew install cocoapods`).

A tener en cuenta para publicar:
- **Cuentas de desarrollador:** Apple Developer Program (US$99/año) y Google Play (US$25, único). Compilar iOS requiere una Mac.
- **Sign in with Apple:** si se ofrece login con Google, Apple exige también ofrecer login con Apple (guía 4.8). Por eso el auth contempla Google **y** Apple desde el diseño.
- **No-webview:** Apple rechaza apps que son solo el sitio embebido (guía 4.2). Hay que sumar funciones nativas (push, splash, offline básico).

> **Nota de versiones:** Capacitor está fijado en **v7** porque la v8 exige Node ≥ 22 y el entorno usa Node 20. Al subir Node se puede migrar a v8.

Comandos:
```bash
npm run build            # genera dist/
npm run sync             # build + cap sync (copia dist a las plataformas)
npm run android          # build + sync + abre Android Studio
npm run ios              # build + sync + abre Xcode (requiere CocoaPods + Mac)
```

**Configurar en Supabase** (Authentication → URL Configuration → Redirect URLs), sumar el deep link nativo además del origin web:
```
campoapp://login-callback
```

Pendiente para publicar de verdad: íconos/splash, "Sign in with Apple" nativo en iOS, y las cuentas de desarrollador.

## Decisiones de diseño

- **El precio se captura al vender** y no se recalcula nunca: facturación inmutable. Es la regla de la que cuelga todo el resto del modelo.
- **La cotización es la de la fecha de la venta**, no la de hoy ni la del día siguiente. Si se carga una venta de la semana pasada, se usa la pizarra que estaba vigente ese día.
- **El dólar del gráfico es el promedio compra-venta** del oficial. Ni la punta compradora ni la vendedora sola representan lo que el productor termina viendo.
- **Los dólares son un "vendible" más.** No son un grano, pero el productor los cuenta como stock y los vende igual, así que comparten pantalla, ticket y reparto.
- **Roles gruesos: `admin` y `socio`.** El admin toca la estructura (socios, contrato, nombre del grupo, borrar ventas); el socio ve todo y registra ventas. Dos roles alcanzan para un grupo familiar; más granularidad sería complejidad sin demanda.
- **Desvincular archiva, no borra.** Si un socio tiene ventas, su fila queda `activo = false`: desaparece de las listas pero el historial y los tickets viejos siguen mostrando su nombre.
- **Coma decimal.** Se acepta `1,5` además de `1.5` — es lo que se tipea en Argentina.

## Roadmap

- [x] **Fase 1** — Modelo de datos (schema + RLS)
- [x] **Fase 2** — App React (Vite) + login Google/Apple + wizard de onboarding
- [x] **Fase 3** — Dashboard: decisión, registro de ventas con precio del día, facturación por socio, gráfico soja/dólar, ticket de reparto compartible
- [x] **Fase 4a** — Job de precios server-side (BCR + dólar)
- [x] **Fase 4b** — Capacitor + OAuth nativo por deep link + proyecto Android
- [x] **Fase 5** — Grupos compartidos: membresías, roles admin/socio, invitaciones por código
- [x] **Fase 6** — Múltiples granos por contrato (soja, trigo, maíz, girasol, sorgo)
- [x] **Fase 7** — Stock por grano + dólares · sección "Mi Perfil"
- [x] **Fase 8** — Operaciones individuales vs. conjuntas + pestaña Historia
- [x] **Fase 9** — Plazo de cobro: barra de progreso venta → cobro
- [ ] **Fase 10** — Multi-campaña, exportar, notificaciones de precio
- [ ] **Stores** — íconos/splash, proyecto iOS, publicación en Play Store y App Store

## Qué se reusa de los prototipos

Algoritmo de decisión y scoring, gráfico grano/dólar, captura de precio al vender y el pipeline de precios diarios (API Cámara Arbitral BCR + dólar oficial). Lo único que cambia es de dónde salen y a dónde van los datos: de Google Sheets a Supabase.
