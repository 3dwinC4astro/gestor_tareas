# Genera tráfico contra la app para que el dashboard de Grafana muestre datos.
param([int]$Segundos = 120, [string]$Url = 'http://localhost:8088')
$fin = (Get-Date).AddSeconds($Segundos)
$n = 0
while ((Get-Date) -lt $fin) {
  $t = Invoke-RestMethod -Method Post -Uri "$Url/api/tareas" -ContentType 'application/json' -Body (@{ titulo = "Tarea de prueba $n" } | ConvertTo-Json)
  Invoke-RestMethod -Uri "$Url/api/tareas" | Out-Null
  if ($n % 2 -eq 0) { Invoke-RestMethod -Method Put -Uri "$Url/api/tareas/$($t.id)" -ContentType 'application/json' -Body '{"completada":true}' | Out-Null }
  if ($n % 5 -eq 0) { try { Invoke-RestMethod -Uri "$Url/api/tareas/999999" } catch {} }   # algunos 404
  $n++
  Start-Sleep -Milliseconds 200
}
Write-Host "Se hicieron $n ciclos de peticiones"
