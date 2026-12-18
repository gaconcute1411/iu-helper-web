# Luu token Cloudflare Tunnel tu clipboard vao data\cloudflare-tunnel.token (chi tai khoan Windows nay doc duoc).
# Token khong bao gio duoc in ra man hinh, khong vao GitHub (data\ nam trong .gitignore).
param([Parameter(Mandatory = $true)][string]$Out)
$ErrorActionPreference = 'Stop'

$raw = ''
try { $raw = [string](Get-Clipboard -Raw) } catch { }
if (-not $raw) { Write-Host 'Clipboard dang trong. Tren trang Cloudflare, bam nut COPY canh dong "cloudflared.exe service install ..." roi chay lai.'; exit 1 }

$m = [regex]::Match($raw, 'eyJ[A-Za-z0-9_\-+/=]{60,}')
if (-not $m.Success) { Write-Host 'Trong clipboard khong co token tunnel. Hay bam nut COPY tren trang Cloudflare (Networking > Tunnels > iuhelper-web) roi chay lai.'; exit 1 }
$tok = $m.Value

# Kiem tra dung dang token tunnel: base64 cua JSON co a (account), t (tunnel id), s (secret)
try {
  $b = $tok.Replace('-', '+').Replace('_', '/')
  while ($b.Length % 4) { $b += '=' }
  $j = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) | ConvertFrom-Json
} catch { Write-Host 'Chuoi trong clipboard khong phai token tunnel Cloudflare.'; exit 1 }
if (-not ($j.a -and $j.t -and $j.s)) { Write-Host 'Chuoi trong clipboard khong phai token tunnel Cloudflare.'; exit 1 }

$dir = Split-Path -Parent $Out
New-Item -ItemType Directory -Force -Path $dir | Out-Null
if (Test-Path $Out) {
  $bak = "$Out.cu-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
  Move-Item -Force $Out $bak
  icacls $bak /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
  Write-Host "Da cat token cu sang $bak"
}
[IO.File]::WriteAllText($Out, $tok, (New-Object Text.UTF8Encoding $false))
icacls $Out /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null

try { Set-Clipboard -Value ' ' } catch { }
Write-Host ''
Write-Host "DA LUU token cho tunnel $($j.t)"
Write-Host "Noi luu: $Out (chi tai khoan $($env:USERNAME) doc duoc; da xoa token khoi clipboard)"
Write-Host 'Lan sau mo Mo-App-5-Chrome.cmd la duong ham tu chay cung app.'
