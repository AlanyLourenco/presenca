# Projeto Presença - Marco 4
# ZERAR TUDO: o sistema começa vazio (antes de uma demonstração) e os dados aparecem ao vivo.
#
#   .\zerar.ps1
#
# 1. desliga servidor, âncora, simulados e o banco portátil (para a porta 55432 ficar livre)
# 2. guarda uma cópia do banco do Docker em C:\presenca-pg\copias\ e recria o banco do Docker VAZIO
#    (docker compose down -v + up: o schema.sql cria as tabelas de novo)
# 3. apaga do broker todas as mensagens retidas do projeto (turmas, cadastros, estados, relatórios)
# 4. apaga o log local do servidor e a lista de simulados
#
# O banco PORTÁTIL (C:\presenca-pg) não é tocado: o histórico dos testes continua lá.
# Os celulares guardam perfil e turma no app: limpe à mão (o script lembra no fim).

$ErrorActionPreference = "Stop"
$AQUI = $PSScriptRoot
Set-Location -LiteralPath $AQUI

Write-Host "1/4 Desligando o que estiver rodando..." -ForegroundColor Cyan
& (Join-Path $AQUI "desligar.ps1")

docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "O Docker Desktop não está ligado. Abra o Docker Desktop, espere 'Engine running' e rode de novo."
}

Write-Host "2/4 Banco do Docker: cópia de segurança e recriação vazia..." -ForegroundColor Cyan
$copias = "C:\presenca-pg\copias"
New-Item -ItemType Directory -Force $copias | Out-Null
$rodando = docker ps --filter "name=presenca-banco" --format "{{.Names}}"
if ($rodando) {
    $arquivo = Join-Path $copias ("docker-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".sql")
    cmd /c "docker exec presenca-banco pg_dump -U presenca presenca > `"$arquivo`" 2>nul"
    Write-Host "  cópia: $arquivo" -ForegroundColor DarkGray
}
cmd /c "docker compose down -v 2>&1" | Out-Null
cmd /c "docker compose up -d banco 2>&1" | Out-Null
$inicio = Get-Date
do {
    Start-Sleep 2
    $saude = docker inspect -f "{{.State.Health.Status}}" presenca-banco
} until ($saude -eq "healthy" -or ((Get-Date) - $inicio).TotalSeconds -gt 120)
Start-Sleep 4   # o schema.sql roda logo depois do primeiro "healthy"
$tabelas = docker exec presenca-banco psql -U presenca -d presenca -Atc "select count(*) from information_schema.tables where table_schema='public'"
Write-Host "  banco do Docker vazio, $tabelas tabelas criadas" -ForegroundColor Green
# desliga de novo (sem -v: o volume vazio fica): na demonstração, ligue com  docker compose up -d banco
cmd /c "docker compose stop banco 2>&1" | Out-Null
Write-Host "  banco do Docker parado e vazio, pronto para ligar" -ForegroundColor Green

Write-Host "3/4 Broker: apagando mensagens retidas..." -ForegroundColor Cyan
Push-Location (Join-Path $AQUI "ataques")
python limpar_broker.py --ws
Pop-Location

Write-Host "4/4 Arquivos locais..." -ForegroundColor Cyan
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $AQUI "servidor\recebidos.log"), (Join-Path $AQUI "ataques\simulados.txt")

Write-Host ""
Write-Host "Pronto. Falta só nos DOIS celulares:" -ForegroundColor Green
Write-Host "  Configurações → Apps → Presença M4 → Armazenamento → Limpar dados" -ForegroundColor Yellow
Write-Host "  (depois abra o app uma vez e dê as permissões)" -ForegroundColor Yellow
Write-Host "Para ligar:  docker compose up -d banco   ·   no fim:  docker compose stop banco" -ForegroundColor DarkGray
