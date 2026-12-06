# Informe de seguridad — gestor_tareas

**Estudiante:** Edwin Geovany Castro Rosero
**Curso:** Fundamentos de DevOps — Profesora María Fernanda Ochoa Paipilla
**Fecha:** 6 de diciembre de 2026
**Repositorio:** https://github.com/3dwinC4astro/gestor_tareas

## 1. Qué se analizó y con qué

En cada `push` a `main`, el pipeline de CI (GitHub Actions) ejecuta tres revisiones de seguridad:

| Herramienta | Qué revisa | Cómo está configurada |
|---|---|---|
| **SonarQube Cloud (SonarCloud)** | El código fuente: bugs, vulnerabilidades, *code smells*, duplicación y cobertura de pruebas | Job `sonarqube` con `SonarSource/sonarqube-scan-action`, configurado en `sonar-project.properties` y usando la cobertura de Jest (`coverage/lcov.info`) |
| **Snyk Open Source** | Las dependencias de npm (`package-lock.json`) contra la base de vulnerabilidades de Snyk | Job `snyk`: `snyk test --severity-threshold=high`. **El pipeline falla** si aparece algo alto o crítico. El resultado se sube a GitHub Security (SARIF) y `snyk monitor` lo publica en el dashboard de Snyk |
| **Snyk Container** | La imagen Docker final: paquetes del sistema operativo (Alpine) y todo lo que trae la imagen base | Job `docker`: `snyk container test` sobre la imagen recién construida |

Como apoyo también revisé `npm audit`, que incluye las dependencias de desarrollo.

## 2. Resultados del primer análisis (antes de corregir)

### 2.1 SonarCloud

| Métrica | Resultado |
|---|---|
| Quality Gate | Passed |
| Vulnerabilidades | 0 (Security **A**) |
| Bugs | **1** (Reliability **C**) |
| Code smells | 0 (Maintainability A) |
| Cobertura | 90,1 % |
| Duplicación | 0,0 % |

**Hallazgo S-1: campo de texto sin etiqueta** (regla `Web:InputWithoutLabelCheck`, severidad media, tipo bug de confiabilidad).
En `public/index.html`, línea 26, el campo "Nueva tarea" no tenía un `<label>` asociado. Eso incumple WCAG 2 nivel A: un lector de pantalla no puede decirle al usuario para qué sirve el campo.

![SonarCloud antes](evidencias/sonarcloud-resumen-antes.png)
![Issue de SonarCloud](evidencias/sonarcloud-issues-antes.png)

### 2.2 Snyk Open Source (dependencias)

```
Tested 72 dependencies for known issues, found 0 issues, 0 vulnerable paths.
Total security issues: 0
```

Las dependencias de producción (`express`, `prom-client` y sus subdependencias) no tienen vulnerabilidades conocidas. Salida completa en `evidencias/snyk-dependencias.txt`.

### 2.3 Snyk Container (imagen Docker) — el hallazgo más importante

```
Base image:  node:22-alpine
Tested 182 dependencies for known issues, found 42 issues.
Upgrade npm@10.9.9 to npm@11.6.4 to fix
```

| Severidad | Cantidad |
|---|---|
| Crítica | 2 |
| Alta | 40 |
| Media / Baja | 0 |

| Paquete vulnerable | Issues | Ejemplos |
|---|---|---|
| `tar@7.5.22` | 26 | Directory Traversal, Symlink Attack, CRLF Injection, Data Amplification |
| `brace-expansion@2.0.2` | 6 | Infinite loop, Uncontrolled Recursion |
| `cross-spawn@7.0.6` | 3 | **Command Injection (crítica)**, Arbitrary Argument Injection |
| `postcss-selector-parser@7.1.1` | 2 | — |
| `sigstore`, `@sigstore/verify` | 2 | Improper Verification of Cryptographic Signature |
| `pacote`, `picomatch`, `http-cache-semantics` | 3 | DoS, ReDoS, Origin Validation Error |

**Hallazgo C-1:** ninguna de estas vulnerabilidades está en mi código ni en mis dependencias. Todas vienen del **npm** que trae la imagen base `node:22-alpine` (`npm@10.9.9 > ...`). Mi aplicación no usa npm en ejecución: solo lo necesita durante el build. Aun así, si alguien lograra ejecutar comandos dentro del contenedor, tendría a mano un npm vulnerable. Además, cualquier escáner de seguridad de la empresa marcaría la imagen como insegura.

Salida completa en `evidencias/snyk-container-antes.txt`.

### 2.4 npm audit (dependencias de desarrollo)

`npm audit` reporta **18 vulnerabilidades de severidad moderada**, todas dentro de **Jest** (`glob` y `minimatch`, a través de `@jest/core`, `babel-plugin-istanbul` y otras). Con `npm audit --omit=dev` el resultado es **0**, así que **no llegan a producción**: la imagen final se construye con `npm ci --omit=dev`. Detalle en `evidencias/npm-audit-devdependencies.txt`.

## 3. Correcciones aplicadas

| Hallazgo | Corrección | Commit |
|---|---|---|
| S-1 Input sin label | Agregué un `<label for="titulo">` visualmente oculto (clase `.oculto`), para que no cambie el diseño pero sí lo lean los lectores de pantalla | `b5946b0` |
| C-1 npm vulnerable en la imagen | En la etapa `runtime` del Dockerfile se eliminan `npm`, `npx`, `corepack` y `yarn`. La app solo necesita `node` | `b5946b0` |

```dockerfile
# npm y corepack no se usan en ejecución y traen vulnerabilidades (hallazgo de Snyk Container)
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* ...
```

## 4. Resultados después de corregir

| Revisión | Antes | Después |
|---|---|---|
| SonarCloud — Bugs | 1 (Reliability C) | **0 (Reliability A)** |
| SonarCloud — Vulnerabilidades | 0 (A) | 0 (A) |
| Snyk Open Source | 0 | 0 |
| Snyk Container | **42 (2 críticas, 40 altas)** | **0** — *"Tested 2 projects, no vulnerable paths were found"* |

![SonarCloud después](evidencias/sonarcloud-resumen-despues.png)

Salida de Snyk Container después: `evidencias/snyk-container-despues.txt`.

## 5. Otras medidas de seguridad que ya tenía el proyecto

- **Contenedor sin root:** `USER node` en el Dockerfile, y `runAsNonRoot: true` / `runAsUser: 1000` en Kubernetes.
- **Sistema de archivos de solo lectura** (`readOnlyRootFilesystem: true`), `allowPrivilegeEscalation: false`, todas las *capabilities* de Linux quitadas (`drop: ["ALL"]`) y perfil `seccomp` `RuntimeDefault`.
- **Límites de CPU y memoria** en el Deployment, para que un pod no pueda acaparar el nodo.
- **Validación de entradas** en la API: título obligatorio, de máximo 200 caracteres y tipos correctos. Responde 400 si algo no cuadra.
- **Cabecera `X-Powered-By` desactivada**, para no anunciar que es Express.
- **Secretos fuera del código:** `SONAR_TOKEN` y `SNYK_TOKEN` están en GitHub Secrets. Las contraseñas locales de Jenkins y Grafana se generan al azar en `.local-secrets.txt`, que está en `.gitignore`.
- **Puerta de calidad:** si Snyk encuentra algo alto o crítico en las dependencias, el CI falla y Jenkins no despliega esa versión.

## 6. Recomendaciones de mejora

1. **Volver bloqueante a Snyk Container.** Hoy está en `continue-on-error: true` (informativo). Ahora que la imagen está en 0, se puede quitar para que una imagen vulnerable no pase.
2. **Actualizar Jest** cuando salga una versión que corrija `glob`/`minimatch` y quitar las 18 vulnerabilidades moderadas de desarrollo. Mientras tanto no afectan producción.
3. **Dependabot o Snyk PRs automáticos**, para que las actualizaciones de seguridad lleguen como Pull Requests sin tener que revisarlas a mano.
4. **Fijar la imagen base por digest** (`node:22-alpine@sha256:...`) para que los builds sean reproducibles, y reconstruir con frecuencia para recibir parches de Alpine.
5. **Imagen *distroless*** (`gcr.io/distroless/nodejs22`): ni siquiera trae shell, así que reduce aún más la superficie de ataque.
6. **Firmar la imagen** con Cosign y verificarla en el clúster antes de desplegar.
7. **Agregar análisis DAST** (por ejemplo OWASP ZAP) contra la app desplegada, y cabeceras de seguridad HTTP con `helmet`.
8. **Persistencia real y autenticación.** Hoy las tareas están en memoria y la API es abierta. Para producción haría falta una base de datos y login (JWT/OAuth).
9. **NetworkPolicy en Kubernetes**, para que solo Prometheus y el Service puedan hablar con los pods de la app.
