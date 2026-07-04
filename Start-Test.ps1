$ErrorActionPreference = "Stop"
$port = 1000
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Get-Command python -ErrorAction SilentlyContinue

if (-not $python) {
    $python = Get-Command py -ErrorAction SilentlyContinue
}

if (-not $python) {
    throw "Python is required to run the local test server."
}

Start-Process -FilePath $python.Source -ArgumentList "-m", "http.server", "$port", "--bind", "127.0.0.1" -WorkingDirectory $root -WindowStyle Hidden
Start-Sleep -Milliseconds 700
Start-Process "http://127.0.0.1:$port"
