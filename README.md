# Countries Middleware API

API REST intermedia construida en **Node.js 20+**, **TypeScript (`strict: true`)** y **Express** sobre **REST Countries v5**. Expone información normalizada de países, cálculo de ruta terrestre más corta entre países, rankings regionales y monitoreo de salud del servicio.

## Requisitos previos

- **Node.js 20+** (probado en **Node.js 22**)
- **npm 10+**
- Una API key válida de **REST Countries v5**

## Instalación

```bash
git clone <url-del-repositorio>
cd countries-middleware-api
npm install
```

## Configuración (`.env`)

Copia el archivo de ejemplo y define tus variables de entorno:

```bash
cp .env.example .env
```

Variables soportadas (validadas al arranque con Zod en `src/config/env.ts`):

| Variable | Requerida | Valor por defecto | Descripción |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Puerto HTTP de escucha (1–65535). |
| `REST_COUNTRIES_API_KEY` | Sí | — | Bearer token para autenticar contra REST Countries v5. |
| `REST_COUNTRIES_BASE_URL` | Sí | `https://api.restcountries.com` | URL base del proveedor REST Countries v5. |
| `CACHE_TTL_SECONDS` | No | `86400` | Tiempo de vida de la caché en memoria en segundos (24 horas por defecto). |

### Cómo obtener la API key de REST Countries v5

1. Crea una cuenta o inicia sesión en el portal de **REST Countries v5** (proveedor configurado en `REST_COUNTRIES_BASE_URL`).
2. Genera una clave de acceso (Bearer token) desde el panel de credenciales de tu cuenta.
3. Coloca la clave en `REST_COUNTRIES_API_KEY` dentro de tu archivo `.env` local. Nunca subas `.env` al repositorio (está incluido en `.gitignore`).

## Comandos disponibles

```bash
# Servidor en modo desarrollo (recarga automática con tsx)
npm run dev

# Verificación estricta de tipos TypeScript
npm run typecheck

# Compilación a JavaScript en dist/
npm run build

# Ejecución de la compilación en producción
npm start

# Ejecución de pruebas unitarias e integración (Vitest + Supertest, sin red real)
npm test
```

## Endpoints y ejemplos `curl`

La API expone únicamente 4 endpoints en la raíz (sin prefijo `/api/v1/`).

### 1. Detalle de país — `GET /countries/:code`

```bash
curl -s http://localhost:3000/countries/GTM
```

Respuesta `200 OK`:

```json
{
  "code": "GTM",
  "name": "Guatemala",
  "region": "Americas",
  "capital": "Guatemala City",
  "population": 16858333,
  "areaKm2": 108889,
  "densityPerKm2": 154.82,
  "currencies": ["GTQ"],
  "languages": ["Spanish"],
  "neighbors": [
    { "code": "BLZ", "name": "Belize" },
    { "code": "SLV", "name": "El Salvador" },
    { "code": "HND", "name": "Honduras" },
    { "code": "MEX", "name": "Mexico" }
  ]
}
```

### 2. Ruta terrestre más corta — `GET /routes?from=GTM&to=PAN`

```bash
curl -s "http://localhost:3000/routes?from=GTM&to=PAN"
```

Respuesta `200 OK` (con ruta terrestre):

```json
{
  "from": "GTM",
  "to": "PAN",
  "reachable": true,
  "crossings": 4,
  "path": [
    { "code": "GTM", "name": "Guatemala" },
    { "code": "HND", "name": "Honduras" },
    { "code": "NIC", "name": "Nicaragua" },
    { "code": "CRI", "name": "Costa Rica" },
    { "code": "PAN", "name": "Panama" }
  ]
}
```

Respuesta `200 OK` (sin ruta terrestre, por ejemplo `GTM` a `JPN`):

```bash
curl -s "http://localhost:3000/routes?from=GTM&to=JPN"
```

```json
{
  "from": "GTM",
  "to": "JPN",
  "reachable": false,
  "crossings": null,
  "path": [],
  "message": "No land route exists between GTM and JPN."
}
```

### 3. Ranking regional — `GET /regions/:region/ranking?sortBy=density&limit=5`

```bash
curl -s "http://localhost:3000/regions/Americas/ranking?sortBy=density&limit=5"
```

Respuesta `200 OK`:

```json
{
  "region": "Americas",
  "sortBy": "density",
  "count": 5,
  "items": [
    { "rank": 1, "code": "BRB", "name": "Barbados", "value": 668.32 },
    { "rank": 2, "code": "HTI", "name": "Haiti", "value": 410.89 }
  ]
}
```

### 4. Salud del servicio — `GET /health`

```bash
curl -s http://localhost:3000/health
```

Respuesta `200 OK` (`503 Service Unavailable` si `upstream` es `"unavailable"`):

```json
{
  "status": "ok",
  "timestamp": "2026-12-16T22:00:00.000Z",
  "upstream": "ok"
}
```

## Arquitectura

La API sigue una **Layered Architecture con Anti-Corruption Layer (ACL)**: el cliente HTTP absorbe las particularidades del proveedor externo (paginación, `capitals` anidado, territorios sin `alpha_3` y errores crudos) para que el dominio trabaje siempre con datos limpios y desacoplados.

```mermaid
flowchart TB
    Client["Cliente Web / Móvil"]

    subgraph API["countries-middleware-api (Express + TypeScript)"]
        direction TB
        Sec["Middlewares de Seguridad<br/>Helmet · CORS · Rate Limit · sin x-powered-by"]
        Val["Validación de Entrada<br/>Zod (params y query estrictos)"]
        Routes["Capa HTTP (Routes)<br/>/countries/:code · /routes · /regions/:region/ranking · /health"]
        Domain["Lógica de Dominio Pura (CountryService)<br/>Normalización · Densidad · BFS · Ranking<br/>(100% testeable sin red)"]
        Cache["CacheService (Memoria)<br/>TTL 24h + Deduplicación In-Flight"]
        ACL["Anti-Corruption Layer (RestCountriesClient)<br/>Bearer Auth · Paginación meta.more<br/>Timeout 8s · 1 Retry en 5xx/red · 0 en 4xx"]
        Err["Global Error Handler<br/>Traduce y sanitiza errores a<br/>{ error: { code, message } }"]
    end

    Upstream["REST Countries API v5<br/>(Proveedor Externo)"]

    Client --> Sec --> Val --> Routes
    Routes --> Domain
    Routes -. "/health (limit=1)" .-> ACL
    Domain --> Cache
    Cache -- "Cache Miss (1 sola llamada en vuelo)" --> ACL
    ACL --> Upstream

    Val -. "400" .-> Err
    Domain -. "404" .-> Err
    ACL -. "502 / 503" .-> Err
    Err --> Client
```

### Formato estándar de errores

Todos los errores (400, 404, 429, 502, 503 y 500) responden con el mismo contrato:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "code: must be a 3-letter ISO alpha-3 code"
  }
}
```

## Decisiones de Diseño y Seguridad

### Separación de capas
- `src/config/env.ts`: carga y validación estricta de variables de entorno al inicio (fail-fast).
- `src/clients/restCountries.client.ts`: cliente HTTP puro con `fetch` nativo de Node 20+, paginación, timeouts, reintentos y chequeo de salud.
- `src/services/cache.service.ts`: caché genérica en memoria con TTL configurable y deduplicación de promesas en vuelo.
- `src/services/country.service.ts`: lógica de negocio 100% pura y testeable sin red (indexación, transformación de DTOs, BFS y rankings).
- `src/routes/` y `src/middlewares/`: validación de entradas con Zod, cabeceras de seguridad, rate limiting y manejo centralizado de errores.
- `src/app.ts` y `src/server.ts`: inyección de dependencias mediante `createApp(...)` para pruebas de integración deterministas con Supertest sin dependencias de red real.

### Caché en memoria (TTL de 24 horas y deduplicación in-flight)
- **TTL de 24 horas (`86400` s)**: los países, fronteras, capitales y datos demográficos cambian con muy poca frecuencia; un TTL largo evita tráfico innecesario y protege la cuota del proveedor externo, manteniendo la capacidad de ajustarlo vía `CACHE_TTL_SECONDS`.
- **Deduplicación in-flight (`getOrSet`)**: si múltiples peticiones llegan simultáneamente con la caché vacía o expirada, comparten una única promesa en vuelo hacia REST Countries v5 (evitando *cache stampede*). Si la carga falla, la entrada en vuelo se limpia de inmediato para permitir reintentos posteriores sin envenenar la caché.

### Algoritmo BFS para rutas terrestres
- `findShortestLandRoute` modela el catálogo como un grafo no ponderado sobre `borders` y aplica **Breadth-First Search (BFS)** con cola indexada ($O(V + E)$), lo que garantiza el mínimo número de cruces fronterizos.
- Los códigos de frontera huérfanos (que no existen en el catálogo indexado) se ignoran de forma segura, los vecinos se ordenan de manera determinista y los casos sin conexión terrestre responden con HTTP `200` y `reachable: false`.

### Contrato real de REST Countries v5
- La consulta solicita únicamente los campos necesarios: `codes.alpha_3,names.common,capitals,currencies,languages,borders,population,area.kilometers,region`, recorriendo todas las páginas con `limit=100` mientras `data.meta.more === true` (con un tope de seguridad de 10 páginas).
- El esquema Zod de ingesta tolera campos opcionales, nulos o cadenas vacías (como territorios en disputa tipo Abkhazia con `codes.alpha_3: ""`) para no rechazar páginas completas.
- Al indexar el catálogo en `country.service.ts`, se descartan registros cuyo `alpha_3` no cumpla `/^[A-Za-z]{3}$/` para evitar colisiones o resultados sin código en rankings y rutas.
- `capitals` es un arreglo de objetos: se selecciona la entrada con `attributes?.primary === true` y se usa `capitals[0]?.name ?? null` como fallback. `currencies` se normaliza a `string[]` (por `code`) y `languages` a `string[]` (por `name`).

### Resiliencia HTTP
- **Timeout estricto de 8 segundos** por petición usando `AbortController` con limpieza garantizada del temporizador.
- **Reintento selectivo**: exactamente 1 reintento con backoff de 300ms ante fallos de red, timeout o respuestas HTTP `5xx`. Nunca se reintenta ante `4xx` (como `401`/`403`) para evitar amplificación de fallos de autenticación o cuota.
- **Health check ligero**: `checkHealth()` consulta `limit=1` sin reintentos para responder rápido en `/health`.

### Mitigaciones OWASP
- **Validación estricta de entrada (Zod)**: regex estricto `/^[A-Za-z]{3}$/` para códigos ISO alpha-3, `/^[A-Za-z ]+$/` (1–40 caracteres) para `:region`, enum cerrado para `sortBy` y enteros estrictos `1..50` para `limit`, bloqueando entradas maliciosas o intentos de path traversal con HTTP `400`.
- **Cero fuga de información interna**: errores del proveedor (`401`/`403`/`5xx`/timeout) se traducen a `ExternalServiceError` (`502`/`503`) sin exponer status crudos, mensajes del proveedor ni API keys; errores inesperados responden `500 INTERNAL_ERROR` sin `err.stack`.
- **Hardening HTTP**: `helmet()` con CSP restrictiva, `app.disable('x-powered-by')`, configuración explícita de `cors()`, límite de payload JSON (`16kb`) y `express-rate-limit` respondiendo `429 RATE_LIMIT_EXCEEDED` en el formato estándar.
