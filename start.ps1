# Starts both portals. Use -Dev for hot reload (backend :8000, customer portal :5173, admin portal :5174).
# -Open opens both portals in the browser once the app is ready. start.bat uses it.
param([switch]$Dev, [switch]$Open, [int]$Port = 8000)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path ".venv\Scripts\python.exe")) { throw "Run .\setup.ps1 first." }

$portals = "customer-portal", "admin-portal"

if ($Open -and -not $Dev) {
    try {
        $running = (Invoke-RestMethod -TimeoutSec 5 "http://127.0.0.1:$Port/api/health").classifier
        if ($running) { Write-Host "SupportFlow AI is already running."; Start-Process "http://127.0.0.1:$Port/"; Start-Process "http://127.0.0.1:$Port/admin/"; return }
    } catch { }  # Not running yet, so start it below.
}

if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) {
    throw "Port $Port is already in use, possibly by an older SupportFlow backend. Close it, or choose another port with -Port."
}

if ($Dev) {
    if (Test-Path ".tools\node\node.exe") { $env:Path = "$PSScriptRoot\.tools\node;$env:Path" }
    $env:API_URL = "http://127.0.0.1:$Port"
    $admin = $null
    $api = Start-Process -PassThru -NoNewWindow .venv\Scripts\python.exe "-m uvicorn backend.app.main:app --port $Port"
    try {
        # The backend loads its models first. Opening the page earlier shows connection errors.
        Write-Host "Waiting for the backend (usually 10 to 60 seconds)..."
        $deadline = (Get-Date).AddMinutes(3)
        while ($true) {
            if ($api.HasExited) { throw "The backend stopped while starting. See the error above. Is port $Port already in use?" }
            try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "http://127.0.0.1:$Port/api/health" | Out-Null; break }
            catch { if ((Get-Date) -gt $deadline) { throw "The backend did not become ready within 3 minutes." }; Start-Sleep -Milliseconds 500 }
        }
        Write-Host "Customer portal: http://localhost:5173/   Admin portal: http://localhost:5174/admin/"
        $admin = Start-Process -PassThru -NoNewWindow -WorkingDirectory "$PSScriptRoot\admin-portal" cmd.exe "/c npm run dev"
        Push-Location customer-portal
        try { npm run dev } finally { Pop-Location }
    } finally { foreach ($p in $admin, $api) { if ($p -and -not $p.HasExited) { taskkill /PID $p.Id /T /F | Out-Null } } }
} else {
    foreach ($portal in $portals) {
        if (-not (Test-Path "$portal\dist\index.html")) { throw "Run .\setup.ps1 first." }
        $built = (Get-Item "$portal\dist\index.html").LastWriteTime
        if (Get-ChildItem "$portal\src" -Recurse -File | Where-Object { $_.LastWriteTime -gt $built } | Select-Object -First 1) {
            Write-Warning "$portal changed since it was last built. Run .\setup.ps1 to rebuild it."
        }
    }
    Write-Host "Customer portal: http://127.0.0.1:$Port/"
    Write-Host "Admin portal:    http://127.0.0.1:$Port/admin/   (Ctrl+C to stop)"
    if ($Open) {
        Write-Host "Both portals open in the browser when the app is ready. Keep this window open while you use it."
        Start-Job -ArgumentList $Port {
            param($Port)
            foreach ($i in 1..180) {
                try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "http://127.0.0.1:$Port/api/health" | Out-Null; Start-Process "http://127.0.0.1:$Port/"; Start-Process "http://127.0.0.1:$Port/admin/"; break }
                catch { Start-Sleep 1 }
            }
        } | Out-Null
    }
    & .venv\Scripts\python.exe -m uvicorn backend.app.main:app --port $Port
}
