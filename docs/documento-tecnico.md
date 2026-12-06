# Laboratorio técnico: pipeline CI/CD con seguridad y monitoreo

**Estudiante:** Edwin Geovany Castro Rosero
**Curso:** Fundamentos de DevOps
**Profesora:** María Fernanda Ochoa Paipilla
**Universidad de La Sabana — Unidad 3, Actividad 1**
**Fecha:** 6 de diciembre de 2026

**Repositorio:** https://github.com/3dwinC4astro/gestor_tareas

---

## 1. Introducción

En este laboratorio monté un pipeline CI/CD completo para una aplicación web sencilla: un **gestor de tareas** hecho con Node.js y Express. La idea era no quedarme solo en "compila y despliega", sino que cada cambio pasara por pruebas, por análisis de seguridad y que, una vez desplegado en Kubernetes, quedara monitoreado con métricas y alertas.

Las herramientas que integré son las que pide la guía: **GitHub Actions** (CI), **Jenkins** (CD), **SonarQube** (en su versión en la nube, SonarCloud), **Snyk**, **Prometheus** y **Grafana**. Todo corre sobre un clúster de **Kubernetes** local creado con **kind**.

## 2. La aplicación

Es una API REST con una página web para crear, listar, completar y borrar tareas.

| Método | Ruta | Para qué sirve |
|---|---|---|
| GET | `/` | Página web del gestor |
| GET / POST | `/api/tareas` | Listar / crear tareas |
| GET / PUT / DELETE | `/api/tareas/:id` | Ver / actualizar / borrar una tarea |
| GET | `/health` | Lo usan las *probes* de Kubernetes y el smoke test de Jenkins |
| GET | `/metrics` | Métricas en formato Prometheus |

Para el monitoreo usé la librería `prom-client`. Además de las métricas por defecto de Node.js (memoria heap, event loop, CPU del proceso), agregué tres métricas propias:

- `http_requests_total`: contador de peticiones por método, ruta y código de respuesta.
- `http_request_duration_seconds`: histograma de latencia, con el que calculo el percentil 95.
- `gestor_tareas_total`: cuántas tareas hay pendientes y cuántas completadas (métrica de negocio).

La app tiene **11 pruebas automáticas** con Jest y Supertest, con **90 % de cobertura** según SonarCloud.

![Aplicación](evidencias/app-gestor-tareas.png)

## 3. Descripción del flujo CI/CD

```
 Desarrollador
     │ git push (main)
     ▼
 ┌──────────────────────── GitHub Actions (CI) ───────────────────────┐
 │ 1. Build y pruebas ──┬─► 2. SonarQube (SonarCloud) ──┐               │
 │   npm ci, Jest,      │                               ├─► 4. Imagen Docker │
 │   cobertura          └─► 3. Snyk dependencias ───────┘   + smoke test │
 │                         (falla si hay High/Critical)     + Snyk Container│
 └────────────────────────────────────────────────────────────────────┘
     │ Jenkins revisa GitHub cada 2 minutos (pollSCM)
     ▼
 ┌──────────────────────────── Jenkins (CD) ──────────────────────────┐
 │ Checkout → Pruebas → Build imagen → Cargar en kind →                 │
 │ Desplegar en Kubernetes (rolling update) → Smoke test /health        │
 │ Si algo falla: kubectl rollout undo (vuelve a la versión anterior)   │
 └────────────────────────────────────────────────────────────────────┘
     ▼
 ┌──────────────────────── Kubernetes (kind) ─────────────────────────┐
 │ ns gestor:     Deployment (2 réplicas) + Service + ServiceMonitor     │
 │                + PrometheusRule (6 alertas)                          │
 │ ns monitoring: Prometheus ──► Grafana (dashboard + alertas)          │
 │                kube-state-metrics, node-exporter, Alertmanager       │
 └────────────────────────────────────────────────────────────────────┘
```

### 3.1 Integración continua: GitHub Actions (`.github/workflows/ci.yml`)

Se ejecuta en cada `push` y en cada Pull Request a `main`. Tiene 4 jobs encadenados con `needs`:

1. **Build y pruebas:** instala con `npm ci` (usando caché de npm), ejecuta `npm test` con cobertura y guarda la cobertura como artefacto.
2. **SonarQube (SonarCloud):** descarga ese artefacto y hace el análisis estático, incluyendo la cobertura. Usa el secreto `SONAR_TOKEN`.
3. **Snyk – dependencias:** `snyk test --severity-threshold=high`. Si hay una vulnerabilidad alta o crítica, **el pipeline se detiene**. El resultado se sube a la pestaña *Security* de GitHub en formato SARIF y `snyk monitor` registra el proyecto en el dashboard de Snyk.
4. **Imagen Docker + Snyk Container:** construye la imagen, la arranca, comprueba `/health` con `curl` y analiza la imagen con Snyk Container.

Los jobs 2 y 3 corren **en paralelo**, lo que ahorra tiempo. El 4 solo corre si los dos anteriores pasan.

![Ejecución del CI](evidencias/ci-github-actions-run.png)

![Historial de ejecuciones del CI](evidencias/ci-github-actions-historial.png)

### 3.2 Entrega continua: Jenkins (`Jenkinsfile`)

Jenkins corre en Docker (`jenkins/docker-compose.yml`) y está configurado **como código**:

- `jenkins/Dockerfile`: imagen de Jenkins con Docker CLI, `kubectl` y `kind`.
- `jenkins/plugins.txt`: los plugins se instalan solos.
- `jenkins/casc.yaml` (*Configuration as Code*): crea el usuario admin, salta el asistente inicial y **crea el job `gestor-tareas-cd` automáticamente** apuntando a mi repositorio y al `Jenkinsfile`.

Así, si se borra Jenkins, se vuelve a levantar igual con un solo comando, sin hacer clics.

Etapas del pipeline:

| Etapa | Qué hace |
|---|---|
| Checkout | Baja el código de GitHub y muestra el commit que va a desplegar |
| Pruebas | `docker build --target test`: la etapa `test` del Dockerfile corre `npm ci` + `npm test`. Así Jenkins no necesita Node instalado |
| Build imagen | Construye la imagen final etiquetada con el número de build (`gestor-tareas:4`) |
| Cargar imagen en kind | `kind load docker-image` mete la imagen al nodo de Kubernetes |
| Desplegar en Kubernetes | Aplica los manifiestos de `k8s/`, reemplaza `IMAGE_TAG` por la versión y espera el `rollout status` |
| Smoke test | Llama a `/health` dentro del clúster. Si no responde, el build falla |
| Post (si falla) | `kubectl rollout undo`: **rollback automático** a la versión anterior |

![Jenkins Stage View](evidencias/cd-jenkins-stage-view.png)

En la imagen se ven los builds #1 y #2 en rojo: son los errores reales que tuve mientras lo montaba (los explico en la sección 7). Los #3 y #4 ya salen completos.

![Jenkins pipeline](evidencias/cd-jenkins-pipeline-graph.png)

### 3.3 Despliegue en Kubernetes (`k8s/`)

| Archivo | Contenido |
|---|---|
| `kind-config.yaml` | Clúster `devops` que publica la app (8088), Grafana (3000) y Prometheus (9090) en localhost |
| `namespace.yaml` | Namespace `gestor` |
| `deployment.yaml` | 2 réplicas, *rolling update* sin caída (`maxUnavailable: 0`), *readiness* y *liveness probes* sobre `/health`, límites de CPU y memoria, y contexto de seguridad endurecido (sin root, sistema de archivos de solo lectura) |
| `service.yaml` | Service NodePort con `sessionAffinity: ClientIP`, porque las tareas se guardan en memoria en cada pod |
| `servicemonitor.yaml` | Le indica a Prometheus que lea `/metrics` cada 15 s |
| `prometheusrule.yaml` | Las 6 alertas de la aplicación |

### 3.4 Seguridad en el pipeline

Está explicada a fondo en el **Informe de seguridad** (`docs/informe-seguridad.md`). En resumen:

- **SonarCloud** encontró 1 bug de accesibilidad: un input sin label.
- **Snyk Container** encontró **42 vulnerabilidades (2 críticas y 40 altas)** en el npm que trae la imagen base.
- Corregí ambas cosas y en el siguiente análisis los dos quedaron **en 0**.

### 3.5 Monitoreo: Prometheus + Grafana

Instalé el chart de Helm **kube-prometheus-stack** con mis valores (`monitoring/values-kube-prometheus-stack.yaml`). Ese chart trae Prometheus, Grafana, Alertmanager, kube-state-metrics (estado de pods y deployments) y node-exporter. Desactivé los componentes del *control plane* que en kind no exponen métricas, para que no generaran alertas falsas.

Prometheus descubre la app por el `ServiceMonitor` y lee los 2 pods:

![Targets en Prometheus](evidencias/prometheus-targets.png)

**Dashboard de Grafana** (`monitoring/grafana/dashboard-gestor-tareas.json`). Se carga solo, mediante un ConfigMap con la etiqueta `grafana_dashboard=1`, y muestra:

- Pods en estado *Running*, réplicas disponibles, reinicios y alertas activas.
- **Uso de CPU** y **uso de memoria** por pod.
- Peticiones por segundo por ruta y código HTTP, y **latencia p95**.
- **Estado de los pods** en el tiempo (Running, Pending, Failed…).
- Memoria heap de Node.js y tareas pendientes/completadas.

Para que hubiera datos generé tráfico con `scripts/generar-trafico.ps1`, que crea, consulta y completa tareas y provoca algunos 404 a propósito.

![Dashboard de Grafana](evidencias/grafana-dashboard.png)

En el dashboard se ven tres momentos reales:
1. **Hacia las 10:44**, Jenkins desplegó la versión 4. En CPU y memoria aparecen pods nuevos (`ff555b688-…`) que reemplazan a los anteriores (`69477dcdd6-…`), y en "Estado de los pods" hay un pico de 3 durante el *rolling update*, sin caída del servicio.
2. **Entre 10:48 y 10:53** los pods bajan a 1: es la prueba de alerta que explico más abajo.
3. **Después vuelven a 2** y entra un pod nuevo (`z4v9q`).

**Alertas básicas** (`k8s/prometheusrule.yaml`), visibles en Grafana → *Alerting*:

| Alerta | Condición |
|---|---|
| GestorTareasCaido | Ningún pod responde `/metrics` durante 1 min (crítica) |
| GestorTareasPocasReplicas | Menos de 2 réplicas disponibles durante 2 min |
| GestorTareasCPUAlta | Más del 80 % del límite de CPU durante 2 min |
| GestorTareasMemoriaAlta | Más de 100 MiB (límite 128 MiB) durante 2 min |
| GestorTareasErrores5xx | La app responde errores 5xx |
| GestorTareasReinicios | Más de 2 reinicios de un pod en 10 min |

![Alertas en Grafana](evidencias/grafana-alertas.png)

**Prueba de que las alertas funcionan:** bajé el deployment a 1 réplica (`kubectl scale --replicas=1`), esperé a que se disparara `GestorTareasPocasReplicas` y luego lo devolví a 2.

![Prueba de alerta en Prometheus](evidencias/prueba-alerta-prometheus.png)

![Prueba de alerta en Grafana](evidencias/prueba-alerta-grafana.png)

## 4. Herramientas utilizadas y justificación

| Herramienta | Para qué la usé | Por qué |
|---|---|---|
| **GitHub Actions** | CI | Está en el mismo repositorio, es gratis para repos públicos y no hay que mantener servidores. Tiene *actions* oficiales de SonarCloud y Snyk |
| **Jenkins** | CD | Corre en mi infraestructura, así que puede llegar al clúster local sin exponerlo a internet. Con JCasC + Job DSL queda reproducible como código |
| **Docker** | Empaquetar la app | La misma imagen se prueba en CI y en Jenkins y se despliega en Kubernetes. El Dockerfile multi-etapa separa dependencias, pruebas y runtime |
| **Kubernetes (kind)** | Ejecutar la app | Da réplicas, *rolling updates*, *health checks* y rollback. kind permite tener un clúster real en mi PC sin pagar nube |
| **SonarQube Cloud** | Análisis estático | Es SonarQube como servicio. Se integra directo con GitHub, muestra cobertura y tiene *Quality Gate* |
| **Snyk** | Vulnerabilidades en dependencias e imagen | Revisa tanto `package-lock.json` como la imagen Docker y dice exactamente qué actualizar |
| **Prometheus** | Recolectar métricas | Es el estándar en Kubernetes. Con el Operator, el `ServiceMonitor` y la `PrometheusRule` el monitoreo también queda como código, dentro del repo |
| **Grafana** | Dashboards y alertas | Visualización clara. El dashboard está versionado en JSON y se carga solo |
| **Helm** | Instalar Prometheus/Grafana | Instala todo el stack de monitoreo con un comando y un archivo de valores |

## 5. Evidencias

Todas las capturas están en `docs/evidencias/` y son de mi entorno real:

| Evidencia | Archivo |
|---|---|
| CI en ejecución (los 4 jobs en verde) | `ci-github-actions-run.png`, `ci-github-actions-historial.png` |
| CD en Jenkins | `cd-jenkins-stage-view.png`, `cd-jenkins-pipeline-graph.png`, `cd-jenkins-consola.png` |
| Dashboard de Grafana | `grafana-dashboard.png`, `grafana-dashboard-kiosk.png` |
| Alertas | `grafana-alertas.png`, `prometheus-alertas.png`, `prueba-alerta-*.png` |
| Prometheus leyendo la app | `prometheus-targets.png` |
| SonarCloud antes y después | `sonarcloud-*-antes.png`, `sonarcloud-*-despues.png` |
| Snyk | `snyk-dependencias.txt`, `snyk-container-antes.txt`, `snyk-container-despues.txt` |
| Repositorio | `repositorio-github.png` |

Resultado del CD en Kubernetes (salida del build #4 de Jenkins):

```
deployment "gestor-tareas" successfully rolled out
+ curl -fsS http://devops-control-plane:30080/health
{"status":"ok","version":"4"}
NAME                             READY   STATUS    RESTARTS
gestor-tareas-ff555b688-65b7z    1/1     Running   0
gestor-tareas-ff555b688-gx596    1/1     Running   0
Finished: SUCCESS
```

## 6. Reflexión sobre eficiencia operativa

Lo que más me quedó de este laboratorio es la diferencia entre **saber** que algo funciona y **comprobarlo**.

**Menos trabajo manual y menos errores.** Antes, desplegar habría sido: correr pruebas a mano, construir la imagen, subirla y aplicar los YAML, rezando para no olvidar nada. Ahora todo pasa con un `git push`. El CI tarda unos **2 minutos** y el CD alrededor de **1 minuto y 15 segundos** en total (lo más pesado son las pruebas dentro de Docker). Un despliegue manual me tomaría fácilmente 10–15 minutos, y con más riesgo de equivocarme.

**La seguridad dejó de ser "al final".** Lo más valioso fue que Snyk encontró **42 vulnerabilidades (2 críticas)** en algo que yo nunca habría revisado: el npm que viene dentro de la imagen oficial de Node. Mi código estaba limpio, pero la imagen no. Sin el escaneo automático esto habría llegado a "producción" sin que nadie lo notara. La corrección fueron 2 líneas en el Dockerfile y el siguiente análisis lo confirmó en 0. Lo mismo con SonarCloud: un detalle de accesibilidad que a simple vista no se nota. Esto es lo que llaman *shift-left*: encontrar el problema cuando arreglarlo es barato.

**Fallar rápido también es eficiencia.** Mis builds #1 y #2 de Jenkins fallaron, y lo bueno fue que fallaron **antes** de tocar el clúster, con un mensaje claro de qué estaba mal. Además, el pipeline tiene *rollback* automático y el deployment usa `maxUnavailable: 0`, así que una versión mala no deja la app caída.

**Observabilidad = poder responder preguntas.** Con Grafana puedo ver en segundos cuántos pods hay, cuánta CPU y memoria usan, qué rutas reciben más tráfico y cuánto tardan. En la prueba de la alerta, al quitar una réplica Prometheus lo detectó y la alerta se disparó sola. En un equipo real eso significa enterarse antes que los usuarios.

**Todo como código.** El pipeline, la infraestructura de Jenkins, los manifiestos, el dashboard y las alertas están versionados en el repositorio. Si mañana se daña mi PC, con `scripts/setup-local.ps1` vuelvo a tener el entorno completo. Eso es reutilizar configuración en vez de repetir pasos.

**Qué mejoraría** si fuera un proyecto real:
- Usar un *registry* (GHCR) y que GitHub Actions dispare a Jenkins por *webhook* en lugar de *polling*.
- Pasar a GitOps con Argo CD.
- Volver bloqueante el escaneo de la imagen.
- Agregar una base de datos para que las tareas no se pierdan al reiniciar un pod.
- Conectar Alertmanager a Slack o al correo para que las alertas lleguen a alguien.

## 7. Problemas que encontré y cómo los resolví

| Problema | Causa | Solución |
|---|---|---|
| Build #1 de Jenkins: `yaml: mapping values are not allowed` | Mi script guardaba el kubeconfig en una sola línea (`Set-Content -NoNewline` sobre varias líneas) | Lo guardé conservando los saltos de línea y reinicié Jenkins |
| Build #2: `unknown containerd config version: 4` | La versión de `kind` dentro de Jenkins (0.29) era más vieja que la que creó el clúster (0.33) | Actualicé `kind` a 0.33 y `kubectl` a la versión estable en la imagen de Jenkins |
| El puerto 8080 estaba ocupado | Ya tenía otro Jenkins en mi máquina | Publiqué el Jenkins del laboratorio en el **8081** |
| Las tareas "desaparecían" entre peticiones | Cada pod guarda sus tareas en memoria y el Service balancea entre los 2 pods | `sessionAffinity: ClientIP` en el Service |
| Advertencias de *actions* deprecadas en el CI | `sonarqube-scan-action@v5` y `codeql-action@v3` ya no tienen soporte | Actualicé a `@v6` y `@v4` |

## 8. Cómo reproducirlo

```powershell
git clone https://github.com/3dwinC4astro/gestor_tareas.git
cd gestor_tareas
powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
```

| Servicio | URL |
|---|---|
| Jenkins | http://localhost:8081 |
| Aplicación | http://localhost:8088 |
| Grafana | http://localhost:3000 |
| Prometheus | http://localhost:9090 |

## 9. Conclusión

Logré un pipeline completo y automatizado. Cada cambio en GitHub pasa por pruebas, análisis estático (SonarCloud) y análisis de vulnerabilidades (Snyk) en el CI. Jenkins lo despliega en Kubernetes con verificación y rollback automático. Prometheus y Grafana lo monitorean con un dashboard y alertas que comprobé que se disparan. El pipeline encontró problemas reales de seguridad, los corregí y comprobé la corrección con el mismo pipeline. Para mí eso es el valor de DevOps: no es solo usar herramientas, sino tener un ciclo en el que cada cambio se valida, se entrega y se observa.

## Referencias

- Humble, J., & Farley, D. (2010). *Continuous Delivery: Reliable Software Releases through Build, Test, and Deployment Automation*. Addison-Wesley Professional.
- GitHub. (s.f.). *GitHub Actions documentation*. https://docs.github.com/actions
- Jenkins. (s.f.). *Pipeline* y *Configuration as Code*. https://www.jenkins.io/doc/
- SonarSource. (s.f.). *SonarQube Cloud documentation*. https://docs.sonarsource.com/sonarqube-cloud/
- Snyk. (s.f.). *Snyk CLI and GitHub Actions*. https://docs.snyk.io/
- Prometheus Community. (s.f.). *kube-prometheus-stack Helm chart*. https://github.com/prometheus-community/helm-charts
- Grafana Labs. (s.f.). *Grafana documentation*. https://grafana.com/docs/grafana/latest/
