# gestor_tareas

Gestor de tareas sencillo (API REST en Node.js/Express + página web) que uso como aplicación base para el laboratorio de **Fundamentos de DevOps**: pipeline CI/CD con seguridad y monitoreo.

**Autor:** Edwin Geovany Castro Rosero

![CI](https://github.com/3dwinC4astro/gestor_tareas/actions/workflows/ci.yml/badge.svg)

## Arquitectura del pipeline

```
 git push ──► GitHub Actions (CI)                         Jenkins (CD, local)
              ├─ npm ci + pruebas (Jest) + cobertura       ├─ Checkout desde GitHub (poll cada 2 min)
              ├─ SonarCloud (análisis estático)            ├─ Pruebas (docker build --target test)
              ├─ Snyk (dependencias) → GitHub Security     ├─ Build de la imagen
              └─ Build Docker + Snyk Container             ├─ kind load (imagen al clúster)
                                                           ├─ kubectl apply + rollout
                                                           └─ Smoke test /health (rollback si falla)
                                                                     │
                                Kubernetes (kind) ◄──────────────────┘
                                ├─ namespace gestor: 2 réplicas de la app
                                └─ namespace monitoring: Prometheus ─► Grafana (dashboard + alertas)
```

## Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `src/`, `public/`, `tests/` | Código de la app, página web y pruebas |
| `Dockerfile` | Imagen multi-etapa (deps → test → runtime sin root) |
| `.github/workflows/ci.yml` | Pipeline de CI en GitHub Actions |
| `sonar-project.properties` | Configuración de SonarCloud |
| `Jenkinsfile` | Pipeline de CD |
| `jenkins/` | Jenkins en Docker con configuración como código (JCasC) |
| `k8s/` | Manifiestos de Kubernetes, ServiceMonitor y alertas (PrometheusRule) |
| `monitoring/` | Valores de Helm de Prometheus/Grafana y dashboard |
| `scripts/` | Montaje del entorno local y generador de tráfico |
| `docs/` | Documento técnico, informe de seguridad y evidencias |

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` | Página web |
| GET | `/api/tareas` | Lista de tareas |
| POST | `/api/tareas` | Crear `{ "titulo": "..." }` |
| PUT | `/api/tareas/:id` | Actualizar `{ "titulo"?, "completada"? }` |
| DELETE | `/api/tareas/:id` | Eliminar |
| GET | `/health` | Estado (probes de Kubernetes) |
| GET | `/metrics` | Métricas para Prometheus |

## Cómo ejecutarlo

Local:

```bash
npm install
npm test
npm start          # http://localhost:3000
```

Entorno completo (requiere Docker Desktop, kind, kubectl y helm):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
```

| Servicio | URL |
|---|---|
| Jenkins | http://localhost:8080 |
| Aplicación | http://localhost:8088 |
| Grafana | http://localhost:3000 |
| Prometheus | http://localhost:9090 |

Secrets necesarios en GitHub (*Settings → Secrets and variables → Actions*): `SONAR_TOKEN` y `SNYK_TOKEN`.
