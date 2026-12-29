# Tira o programa. Os dados da empresa ficam guardados.
. (Join-Path $PSScriptRoot 'comum.ps1')
$Base = Split-Path (Split-Path $PSScriptRoot)
if ((Read-Host '  Desinstalar o JS Reciclagem? Os dados da empresa ficam guardados. (S/N)') -notmatch '^\s*s') { return }
Stop-Sistema $Base
Set-Location ([IO.Path]::GetTempPath())
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) "$NomeApp.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Programs')) $NomeApp) -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
foreach ($parte in 'app', 'runtime') { Remove-Item (Join-Path $Base $parte) -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
Write-Passo 'Desinstalado.'
Write-Detalhe "Os dados continuam em: $(Join-Path $Base 'dados')"
Write-Detalhe 'Se instalar de novo, tudo volta como estava.'
Read-Host '  Aperte Enter para fechar'
