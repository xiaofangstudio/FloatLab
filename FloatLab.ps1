param(
    [int]$Port = 5199
)

# FloatLab 启动器：直接运行原生 Tauri 桌面壳（不再启动 Vite + Edge 网页套壳）。
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Candidates = @(
    (Join-Path $Root 'release\FloatLab.exe'),
    (Join-Path $Root 'packages\desktop\src-tauri\target\release\FloatLab.exe')
)
foreach ($exe in $Candidates) {
    if (Test-Path -LiteralPath $exe) {
        Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) | Out-Null
        return
    }
}
Write-Error '找不到 FloatLab.exe，请先构建 packages/desktop/src-tauri。'