# Launch BeetleBench — Hardware, Firmware & Embedded Android QA Workbench (PowerShell)
$Port = if ($env:BEETLEBENCH_PORT) { $env:BEETLEBENCH_PORT } else { "8765" }
Write-Host "Starting BeetleBench on http://127.0.0.1:$Port ..."
Start-Process "http://127.0.0.1:$Port"
python "$PSScriptRoot\server.py"
