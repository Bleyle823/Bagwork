# Build Bagwork programs with platform-tools v1.48 and deploy to Solana devnet.
# Windows needs: host cargo 1.100 for metadata, Solana rustc 1.84 for SBF,
# lld-link + xwin CRT/SDK (no Visual Studio), QUIC for program writes.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$solanaBin = Join-Path $env:USERPROFILE ".local\share\solana\v2.2.20\solana-release\bin"
$tools = Join-Path $env:USERPROFILE ".cache\solana\v1.48\platform-tools"
$rustBin = Join-Path $tools "rust\bin"
$llvm = Join-Path $tools "llvm\bin"
$xwin = Join-Path $env:USERPROFILE ".xwin"
$hostCargo = Join-Path $env:USERPROFILE ".cargo\bin\cargo.exe"
$sdkDeps = Join-Path $solanaBin "platform-tools-sdk\sbf\dependencies"
$link = Join-Path $sdkDeps "platform-tools"

if (-not (Test-Path (Join-Path $rustBin "rustc.exe"))) {
  throw "platform-tools rustc missing at $rustBin"
}
if (-not (Test-Path (Join-Path $xwin "sdk\lib\um\x86_64\kernel32.lib"))) {
  throw "xwin splat missing. Install with: cargo +stable-x86_64-pc-windows-gnu install xwin; xwin --accept-license splat --disable-symlinks --output $xwin"
}

New-Item -ItemType Directory -Force -Path $sdkDeps | Out-Null
if (-not (Test-Path $link)) {
  cmd /c "mklink /J `"$link`" `"$tools`""
  if ($LASTEXITCODE -ne 0) { throw "failed to junction platform-tools" }
}

Copy-Item -Force $hostCargo (Join-Path $rustBin "cargo.exe")
Copy-Item -Force (Join-Path $rustBin "rustc.exe") (Join-Path $rustBin "rustc")
Copy-Item -Force (Join-Path $rustBin "cargo.exe") (Join-Path $rustBin "cargo")

$env:PATH = "$rustBin;$llvm;$env:USERPROFILE\.cargo\bin;$solanaBin;" + $env:PATH
$env:RUSTC = Join-Path $rustBin "rustc.exe"
$env:CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS = "fallback"
$env:LIB = "$xwin\crt\lib\x86_64;$xwin\sdk\lib\um\x86_64;$xwin\sdk\lib\ucrt\x86_64"
$env:INCLUDE = "$xwin\crt\include;$xwin\sdk\include\ucrt;$xwin\sdk\include\um;$xwin\sdk\include\shared"
$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = Join-Path $llvm "lld-link.exe"
$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS = "-L native=$xwin\crt\lib\x86_64 -L native=$xwin\sdk\lib\um\x86_64 -L native=$xwin\sdk\lib\ucrt\x86_64"
Remove-Item Env:RUSTC_WRAPPER -ErrorAction SilentlyContinue

cargo-build-sbf --skip-tools-install --no-rustup-override --manifest-path programs/bagwork-vault/Cargo.toml
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
cargo-build-sbf --skip-tools-install --no-rustup-override --manifest-path programs/bagwork-markets/Cargo.toml
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
cargo-build-sbf --skip-tools-install --no-rustup-override --manifest-path programs/bagwork-combo/Cargo.toml
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

solana config set --url https://api.devnet.solana.com
solana config set --keypair "$env:USERPROFILE\.config\solana\id.json"
solana program deploy target/deploy/bagwork_vault.so --program-id target/deploy/bagwork_vault-keypair.json --use-quic --max-sign-attempts 12 --with-compute-unit-price 100000
solana program deploy target/deploy/bagwork_markets.so --program-id target/deploy/bagwork_markets-keypair.json --use-quic --max-sign-attempts 12 --with-compute-unit-price 100000
solana program deploy target/deploy/bagwork_combo.so --program-id target/deploy/bagwork_combo-keypair.json --use-quic --max-sign-attempts 12 --with-compute-unit-price 100000

Set-Location (Join-Path $root "apps\web")
node --experimental-strip-types --experimental-transform-types scripts/bootstrap-devnet.mts
