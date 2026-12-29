# Baixa a versão mais nova do GitHub e instala por cima. Os dados não mudam.
. (Join-Path $PSScriptRoot 'comum.ps1')
$Base = Split-Path (Split-Path $PSScriptRoot)
$pasta = Join-Path ([IO.Path]::GetTempPath()) ("js-atualizar-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
Set-Location ([IO.Path]::GetTempPath())
try {
  New-Item -ItemType Directory -Path $pasta | Out-Null
  Write-Passo 'Procurando a versão mais nova...'
  Get-Arquivo $UrlDoCodigo (Join-Path $pasta 'codigo.zip')
  Expand-Archive (Join-Path $pasta 'codigo.zip') (Join-Path $pasta 'codigo')
  $novo = Get-ChildItem (Join-Path $pasta 'codigo') -Directory | Select-Object -First 1
  & (Join-Path $novo.FullName 'instalador\instalar.ps1') -Base $Base -Atualizacao
} catch {
  Write-Host "  Não consegui atualizar: $($_.Exception.Message)" -ForegroundColor Red
  Write-Detalhe 'O sistema que já estava instalado continua funcionando.'
} finally {
  Remove-Item $pasta -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
}
Read-Host '  Aperte Enter para fechar'
