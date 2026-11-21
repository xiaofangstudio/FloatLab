# FloatLab launcher: starts the local production build (if needed), then opens it as an Edge app window.
# No installer, no Electron. Closing the window leaves the tiny local server running for instant reopening.
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$build = Join-Path $root 'app\build'
$port = 8610
$url = "http://127.0.0.1:$port/editor.html"

function Test-FloatLabReady {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

if (-not (Test-FloatLabReady)) {
    $python = 'C:\Users\ASUS\AppData\Local\Programs\Python\Python312\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        $python = (Get-Command python -ErrorAction SilentlyContinue).Source
    }
    if (-not $python) {
        $python = 'python.exe'
    }
    Start-Process -FilePath $python `
        -ArgumentList @('-m', 'http.server', "$port", '--bind', '127.0.0.1', '--directory', $build) `
        -WorkingDirectory $build -WindowStyle Hidden
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 350
        if (Test-FloatLabReady) { break }
    }
}

$edgeCandidates = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if ($edge) {
    Start-Process -FilePath $edge -ArgumentList @("--app=$url", '--window-size=1500,940')
} else {
    Start-Process $url
}
