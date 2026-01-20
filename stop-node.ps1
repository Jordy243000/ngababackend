# Script pour arrêter tous les processus Node.js
# Usage: .\stop-node.ps1

Write-Host "🔍 Recherche des processus Node.js..." -ForegroundColor Cyan

$nodeProcesses = Get-Process node -ErrorAction SilentlyContinue

if ($nodeProcesses) {
    Write-Host "📋 Processus Node.js trouvés:" -ForegroundColor Yellow
    $nodeProcesses | ForEach-Object {
        Write-Host "  - PID: $($_.Id) | Démarré: $($_.StartTime)"
    }
    
    Write-Host ""
    Write-Host "⏹️  Arrêt des processus..." -ForegroundColor Yellow
    $nodeProcesses | Stop-Process -Force
    
    Start-Sleep -Seconds 2
    
    Write-Host "✅ Tous les processus Node.js ont été arrêtés" -ForegroundColor Green
} else {
    Write-Host "ℹ️  Aucun processus Node.js trouvé" -ForegroundColor Gray
}

# Vérifier le port 3000
Write-Host ""
Write-Host "🔍 Vérification du port 3000..." -ForegroundColor Cyan

$portCheck = Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue

if ($portCheck) {
    Write-Host "⚠️  Le port 3000 est encore utilisé par le processus $($portCheck.OwningProcess)" -ForegroundColor Yellow
    Write-Host "💡 Essayez d'arrêter manuellement le processus si nécessaire" -ForegroundColor Gray
} else {
    Write-Host "✅ Le port 3000 est libre" -ForegroundColor Green
}
