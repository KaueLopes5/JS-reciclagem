# Usado pelos outros arquivos desta pasta.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$NomeApp = 'JS Reciclagem'
$Porta = 4780
$UrlDoCodigo = 'https://github.com/KaueLopes5/js-reciclagem/archive/refs/heads/main.zip'

function Write-Passo([string]$Texto) { Write-Host ''; Write-Host "  $Texto" -ForegroundColor Green }
function Write-Detalhe([string]$Texto) { Write-Host "  $Texto" }

# Baixa com barra de progresso. O curl já vem no Windows 10 e 11.
function Get-Arquivo([string]$Url, [string]$Destino) {
  $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
  if (Test-Path $curl) {
    & $curl --fail --location --retry 3 --progress-bar --output $Destino $Url
    if ($LASTEXITCODE -ne 0) { throw "Não consegui baixar $Url. Confira a internet e tente de novo." }
  } else {
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $Url -OutFile $Destino -UseBasicParsing
  }
}

function Test-Sistema {
  try { return (Invoke-WebRequest "http://127.0.0.1:$Porta/api/estado" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { return $false }
}
function Test-Ollama {
  try { return (Invoke-WebRequest 'http://127.0.0.1:11434/api/version' -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { return $false }
}
function Get-Ollama {
  $padrao = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
  if (Test-Path $padrao) { return $padrao }
  $achado = Get-Command ollama.exe -ErrorAction SilentlyContinue
  if ($achado) { return $achado.Source }
  return $null
}

# Fecha só o nosso servidor: confere se o programa é mesmo o node desta pasta.
function Stop-Sistema([string]$Base) {
  $arquivoPid = Join-Path $Base 'dados\servidor.pid'
  if (-not (Test-Path $arquivoPid)) { return }
  $numero = "$(Get-Content $arquivoPid -Raw)".Trim()
  if ($numero -match '^\d+$') {
    $p = Get-Process -Id ([int]$numero) -ErrorAction SilentlyContinue
    if ($p -and $p.Path -eq (Join-Path $Base 'runtime\node.exe')) {
      Stop-Process -Id $p.Id -Force -Confirm:$false
      $p.WaitForExit(10000) | Out-Null
    }
  }
  Remove-Item $arquivoPid -Force -ErrorAction SilentlyContinue
}

function New-Atalho([string]$Caminho, [string]$Arquivo, [string]$Icone, [switch]$Escondido) {
  $shell = New-Object -ComObject WScript.Shell
  $a = $shell.CreateShortcut($Caminho)
  $a.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $janela = ''
  if ($Escondido) { $janela = '-WindowStyle Hidden '; $a.WindowStyle = 7 }
  $a.Arguments = "-NoProfile -ExecutionPolicy Bypass $janela-File `"$Arquivo`""
  $a.WorkingDirectory = Split-Path $Arquivo
  $a.IconLocation = $Icone
  $a.Save()
}
