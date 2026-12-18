# Prefer the active runtime and fall back to an installed NVM for Windows version.
$runtime = $env:COMMIT_FIT_NODE
if (-not $runtime) { $runtime = (Get-Command node.exe -ErrorAction SilentlyContinue).Source }
if ($runtime) {
    & $runtime -e 'process.exit(Number(process.versions.node.split(".")[0]) > 22 || (Number(process.versions.node.split(".")[0]) === 22 && Number(process.versions.node.split(".")[1]) >= 13) ? 0 : 1)' 2>$null
}
if (-not $runtime -or $LASTEXITCODE -ne 0) {
    $nvm = Get-Command nvm.exe -ErrorAction SilentlyContinue
    if (-not $nvm) { throw 'Install Node.js 22.13+ or set COMMIT_FIT_NODE.' }
    $root = (& $nvm.Source env --json 2>$null | ConvertFrom-Json).operations.version_root
    if (-not $root) { throw 'Set COMMIT_FIT_NODE to the path of a Node.js 22.13+ executable.' }
    $install = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^v\d+\.\d+\.\d+$' -and [version]$_.Name.Substring(1) -ge [version]'22.13.0' } |
        Sort-Object { [version]$_.Name.Substring(1) } -Descending |
        Select-Object -First 1
    if (-not $install) { throw 'Install Node.js 22.13 or later.' }
    $runtime = Join-Path $install.FullName 'node.exe'
}
& $runtime "$PSScriptRoot\apps\cli\dist\index.js" @args
exit $LASTEXITCODE

