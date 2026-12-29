# Liga o sistema (se estiver desligado) e abre a tela.
. (Join-Path $PSScriptRoot 'comum.ps1')
$App = Split-Path $PSScriptRoot
$Base = Split-Path $App
$Dados = Join-Path $Base 'dados'
$Registro = Join-Path $Dados 'erros.log'

try {
  if (-not (Test-Sistema)) {
    New-Item -ItemType Directory -Force -Path $Dados | Out-Null
    # Instalado fora da pasta padrão: os dados ficam junto do programa.
    if ($Base -ne (Join-Path $env:LOCALAPPDATA 'JS Reciclagem')) { $env:JS_DADOS = $Dados }
    Start-Process (Join-Path $Base 'runtime\node.exe') -ArgumentList '--disable-warning=ExperimentalWarning', "`"$(Join-Path $App 'servidor\index.js')`"" `
      -WorkingDirectory $App -WindowStyle Hidden -RedirectStandardError $Registro -RedirectStandardOutput (Join-Path $Dados 'sistema.log')
    for ($i = 0; $i -lt 40 -and -not (Test-Sistema); $i++) { Start-Sleep -Milliseconds 500 }
    if (-not (Test-Sistema)) {
      $motivo = ''
      if (Test-Path $Registro) { $motivo = (Get-Content $Registro -Encoding UTF8 -Tail 5) -join "`n" }
      throw "O sistema não ligou. $motivo"
    }
  }

  # O Ollama costuma ligar sozinho com o Windows. Se não ligou, liga aqui.
  $ollama = Get-Ollama
  if ($ollama -and -not (Test-Ollama)) { Start-Process $ollama -ArgumentList 'serve' -WindowStyle Hidden }

  if ($env:JS_SEM_JANELA) { return }
  $endereco = "http://localhost:$Porta"
  $navegador = $null
  foreach ($exe in 'msedge.exe', 'chrome.exe') {
    foreach ($raiz in 'HKCU:', 'HKLM:') {
      $chave = "$raiz\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exe"
      if (-not $navegador -and (Test-Path $chave)) { $navegador = "$((Get-ItemProperty $chave).'(default)')".Trim('"') }
    }
  }
  # Em modo aplicativo abre em janela própria, sem barra de endereço.
  if ($navegador -and (Test-Path $navegador)) { Start-Process $navegador -ArgumentList "--app=$endereco" } else { Start-Process $endereco }
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  [Windows.Forms.MessageBox]::Show($_.Exception.Message, 'JS Reciclagem', 'OK', 'Error') | Out-Null
  exit 1
}
