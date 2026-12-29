# Instala ou atualiza o JS Reciclagem para o usuário atual. Não precisa ser administrador.
param(
  [string]$Base = (Join-Path $env:LOCALAPPDATA 'JS Reciclagem'),
  [string]$UrlNode = 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip',
  [string]$HashNode = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
  [switch]$Atualizacao, [switch]$SemAtalhos, [switch]$SemOllama, [switch]$NaoAbrir
)
. (Join-Path $PSScriptRoot 'comum.ps1')

$Origem = Split-Path $PSScriptRoot
$App = Join-Path $Base 'app'
$Runtime = Join-Path $Base 'runtime'
$Node = Join-Path $Runtime 'node.exe'
$Temporario = Join-Path ([IO.Path]::GetTempPath()) ("js-reciclagem-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))

try {
  Write-Host ''
  Write-Host '  JS RECICLAGEM' -ForegroundColor Green
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Este computador é de 32 bits. O sistema precisa do Windows 10 ou 11 de 64 bits.' }
  New-Item -ItemType Directory -Force -Path $Base, $Runtime, $Temporario | Out-Null

  # 1. Node: o motor do sistema. Fica só nesta pasta, não mexe no resto do computador.
  $versaoCerta = [regex]::Match($UrlNode, 'v\d+\.\d+\.\d+').Value
  $versaoAtual = ''
  if (Test-Path $Node) { $versaoAtual = (& $Node --version) }
  if ($versaoAtual -ne $versaoCerta) {
    Write-Passo 'Baixando o motor do sistema (cerca de 38 MB)...'
    $zip = Join-Path $Temporario 'node.zip'
    Get-Arquivo $UrlNode $zip
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $HashNode) { throw 'O arquivo baixado veio diferente do original. Por segurança, parei. Tente de novo.' }
    Stop-Sistema $Base
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $aberto = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
      foreach ($nome in 'node.exe', 'LICENSE') {
        $item = $aberto.Entries | Where-Object { $_.FullName -match "^[^/]+/$([regex]::Escape($nome))$" } | Select-Object -First 1
        if (-not $item) { throw "Faltou $nome no arquivo baixado." }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($item, (Join-Path $Runtime $nome), $true)
      }
    } finally { $aberto.Dispose() }
  }

  # 2. Programa. Os dados ficam em outra pasta e nunca são tocados aqui.
  Write-Passo 'Instalando o sistema...'
  $novo = Join-Path $Base 'app.novo'
  if (Test-Path $novo) { Remove-Item $novo -Recurse -Force -Confirm:$false }
  New-Item -ItemType Directory -Path $novo | Out-Null
  foreach ($parte in 'servidor', 'publico', 'instalador', 'ferramentas', 'package.json') { Copy-Item (Join-Path $Origem $parte) $novo -Recurse }
  Get-ChildItem $novo -Recurse -File | Unblock-File
  Stop-Sistema $Base
  if (Test-Path $App) { Remove-Item $App -Recurse -Force -Confirm:$false }
  Move-Item $novo $App

  # 3. Atalhos
  if (-not $SemAtalhos) {
    $icone = Join-Path $App 'instalador\js.ico'
    $menu = Join-Path ([Environment]::GetFolderPath('Programs')) $NomeApp
    New-Item -ItemType Directory -Force -Path $menu | Out-Null
    $abrir = Join-Path $App 'instalador\abrir.ps1'
    New-Atalho (Join-Path ([Environment]::GetFolderPath('Desktop')) "$NomeApp.lnk") $abrir $icone -Escondido
    New-Atalho (Join-Path $menu "$NomeApp.lnk") $abrir $icone -Escondido
    New-Atalho (Join-Path $menu "Atualizar $NomeApp.lnk") (Join-Path $App 'instalador\atualizar.ps1') $icone
    New-Atalho (Join-Path $menu "Trocar senha do $NomeApp.lnk") (Join-Path $App 'instalador\trocar-senha.ps1') $icone
    New-Atalho (Join-Path $menu "Desinstalar $NomeApp.lnk") (Join-Path $App 'instalador\desinstalar.ps1') $icone
    Write-Detalhe 'Criei o ícone na área de trabalho e no menu Iniciar.'
  }

  # 4. Assistente (opcional). O sistema funciona inteiro sem ele.
  if (-not $SemOllama -and -not $Atualizacao) {
    try { & (Join-Path $App 'instalador\instalar-ollama.ps1') } catch {
      Write-Host "  O assistente não foi instalado: $($_.Exception.Message)" -ForegroundColor Yellow
      Write-Detalhe 'O resto do sistema funciona normalmente. Dá para instalar depois em Configurações > Assistente.'
    }
  }

  if ($Atualizacao) { Write-Passo 'Atualizado. Os seus dados continuam iguais.' } else { Write-Passo 'Pronto! O JS Reciclagem está instalado.' }
  if (-not $NaoAbrir) { & (Join-Path $App 'instalador\abrir.ps1') }
} catch {
  Write-Host ''
  Write-Host "  Não deu certo: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if (Test-Path $Temporario) { Remove-Item $Temporario -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
}
