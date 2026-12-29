# Para quem esqueceu a senha.
. (Join-Path $PSScriptRoot 'comum.ps1')
$App = Split-Path $PSScriptRoot
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:JS_DADOS = Join-Path (Split-Path $App) 'dados'
& (Join-Path (Split-Path $App) 'runtime\node.exe') --disable-warning=ExperimentalWarning (Join-Path $App 'ferramentas\trocar-senha.js')
Read-Host 'Aperte Enter para fechar'
