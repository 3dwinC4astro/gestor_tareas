# Levanta todo el entorno local del laboratorio:
#   1. Clúster Kubernetes con kind
#   2. Prometheus + Grafana (kube-prometheus-stack con Helm) + dashboard
#   3. Jenkins en Docker conectado al clúster
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz

# Contraseñas locales (se guardan en .local-secrets.txt, que no se sube a GitHub)
$secretos = Join-Path $raiz '.local-secrets.txt'
if (-not (Test-Path $secretos)) {
  function New-Clave { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 16 | ForEach-Object { [char]$_ }) }
  "GRAFANA_ADMIN_PASSWORD=$(New-Clave)`nJENKINS_ADMIN_PASSWORD=$(New-Clave)" | Set-Content $secretos
}
$cfg = @{}
Get-Content $secretos | ForEach-Object { $k, $v = $_ -split '=', 2; $cfg[$k] = $v }

Write-Host '== 1. Clúster kind ==' -ForegroundColor Cyan
if (-not (kind get clusters | Select-String -SimpleMatch 'devops')) {
  kind create cluster --config k8s/kind-config.yaml --wait 120s
}
kubectl config use-context kind-devops

Write-Host '== 2. Prometheus + Grafana ==' -ForegroundColor Cyan
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts 2>$null
helm repo update
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack `
  --namespace monitoring --create-namespace `
  -f monitoring/values-kube-prometheus-stack.yaml `
  --set grafana.adminPassword=$($cfg.GRAFANA_ADMIN_PASSWORD) `
  --wait --timeout 10m

kubectl -n monitoring create configmap dashboard-gestor-tareas `
  --from-file=monitoring/grafana/dashboard-gestor-tareas.json `
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n monitoring label configmap dashboard-gestor-tareas grafana_dashboard=1 --overwrite

Write-Host '== 3. Jenkins ==' -ForegroundColor Cyan
kind get kubeconfig --internal --name devops | Set-Content -NoNewline jenkins/kubeconfig
$env:JENKINS_ADMIN_PASSWORD = $cfg.JENKINS_ADMIN_PASSWORD
docker compose -f jenkins/docker-compose.yml up -d --build

Write-Host ''
Write-Host 'Listo:' -ForegroundColor Green
Write-Host '  Jenkins     http://localhost:8081  (usuario admin)'
Write-Host '  Grafana     http://localhost:3000  (usuario admin)'
Write-Host '  Prometheus  http://localhost:9090'
Write-Host '  App         http://localhost:8088  (después del primer build de Jenkins)'
Write-Host "  Contraseñas en $secretos"
