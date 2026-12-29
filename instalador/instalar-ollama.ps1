# Instala o Ollama (IA que roda no próprio computador) e baixa o modelo.
. (Join-Path $PSScriptRoot 'comum.ps1')
$Modelo = 'llama3.2:3b'

$memoria = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$disco = [math]::Round((Get-PSDrive ($env:LOCALAPPDATA.Substring(0, 1))).Free / 1GB)
$ollama = Get-Ollama

if (-not $ollama) {
  Write-Passo 'Assistente com inteligência artificial (opcional)'
  Write-Detalhe 'Conversa com você sobre a empresa e roda só neste computador, de graça.'
  Write-Detalhe 'Precisa baixar uns 4 GB. Pode demorar bastante, dependendo da internet.'
  Write-Detalhe "Este computador tem $memoria GB de memória e $disco GB livres."
  if ($disco -lt 10) { Write-Host '  Tem pouco espaço livre. Libere pelo menos 10 GB antes de instalar.' -ForegroundColor Yellow; return }
  if ($memoria -lt 8) { Write-Host '  Com menos de 8 GB de memória ele fica muito lento. Recomendo deixar sem.' -ForegroundColor Yellow }
  if ((Read-Host '  Instalar agora? (S/N)') -notmatch '^\s*s') { Write-Detalhe 'Tudo bem. Dá para instalar depois em Configurações > Assistente.'; return }

  $instalador = Join-Path ([IO.Path]::GetTempPath()) 'OllamaSetup.exe'
  try {
    Write-Passo 'Baixando o Ollama do site oficial (cerca de 2 GB)...'
    Get-Arquivo 'https://ollama.com/download/OllamaSetup.exe' $instalador
    $assinatura = Get-AuthenticodeSignature $instalador
    if ($assinatura.Status -ne 'Valid' -or $assinatura.SignerCertificate.Subject -notmatch 'Ollama') { throw 'O instalador baixado não tem a assinatura da Ollama. Por segurança, parei.' }
    Write-Passo 'Instalando o Ollama...'
    Start-Process $instalador -ArgumentList '/SILENT', '/NORESTART' -Wait
  } finally { Remove-Item $instalador -Force -ErrorAction SilentlyContinue }
  $ollama = Get-Ollama
  if (-not $ollama) { throw 'o Ollama não terminou de instalar.' }
}

if (-not (Test-Ollama)) {
  Start-Process $ollama -ArgumentList 'serve' -WindowStyle Hidden
  for ($i = 0; $i -lt 30 -and -not (Test-Ollama); $i++) { Start-Sleep -Seconds 1 }
}
if ((& $ollama list | Out-String) -notmatch [regex]::Escape($Modelo)) {
  Write-Passo "Baixando a inteligência artificial $Modelo (cerca de 2 GB)..."
  & $ollama pull $Modelo
  if ($LASTEXITCODE -ne 0) { throw 'não consegui baixar o modelo.' }
}
Write-Detalhe 'Assistente pronto.'
