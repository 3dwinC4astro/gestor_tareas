# gestor_tareas

Gestor de tareas en Node.js + Express para el laboratorio de Fundamentos de DevOps (pipeline CI/CD con seguridad y monitoreo).

Edwin Geovany Castro Rosero

## Contenido

- `src/`, `public/`, `tests/`: código de la aplicación y pruebas (Jest)
- `Dockerfile`: imagen de la app
- `.github/workflows/ci.yml`: CI con GitHub Actions (pruebas, SonarCloud, Snyk, build de imagen)
- `Jenkinsfile`: CD con Jenkins (build y despliegue en Kubernetes)
- `jenkins/`: Jenkins en Docker
- `k8s/`: manifiestos de Kubernetes y alertas
- `monitoring/`: configuración de Prometheus/Grafana y dashboard
- `scripts/`: scripts para montar el entorno y generar tráfico
- `docs/`: documento del laboratorio y capturas

## Ejecutar

```
npm install
npm test
npm start
```

La app queda en http://localhost:3000

Para montar todo el entorno (kind, Prometheus, Grafana y Jenkins):

```
powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
```

- Jenkins: http://localhost:8081
- App en Kubernetes: http://localhost:8088
- Grafana: http://localhost:3000
- Prometheus: http://localhost:9090

En GitHub hay que crear los secrets `SONAR_TOKEN` y `SNYK_TOKEN`.
