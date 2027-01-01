# One-time setup: Python environment, both frontend builds, and (if missing) model training.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Assert-Success($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed (exit code $LASTEXITCODE)." } }

if (-not (Test-Path ".venv\Scripts\python.exe")) {
    Write-Host "Creating Python environment..."
    if (Get-Command py -ErrorAction SilentlyContinue) { py -3 -m venv .venv } else { python -m venv .venv }
    Assert-Success "Creating the virtual environment"
}
Write-Host "Installing Python packages..."
& .venv\Scripts\python.exe -m pip install --disable-pip-version-check -q -r requirements.txt
Assert-Success "Installing Python packages"

if (-not (Test-Path "ml\artifacts\classifier.joblib")) {
    Write-Host "Training the classifier..."
    & .venv\Scripts\python.exe -m ml.train
    Assert-Success "Training"
    & .venv\Scripts\python.exe -m ml.external_eval
    Assert-Success "External evaluation"
}

if (Test-Path ".tools\node\node.exe") { $env:Path = "$PSScriptRoot\.tools\node;$env:Path" }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "Node.js 22 or newer is required: https://nodejs.org" }
foreach ($portal in "customer-portal", "admin-portal") {
    Push-Location $portal
    try {
        if (-not (Test-Path "node_modules")) { Write-Host "Installing packages for $portal..."; npm ci --no-audit --no-fund; Assert-Success "npm ci in $portal" }
        Write-Host "Building $portal..."
        npm run build
        Assert-Success "Building $portal"
    } finally { Pop-Location }
}
Write-Host "Setup complete. Run .\start.ps1"
