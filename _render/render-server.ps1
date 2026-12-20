# Renders the recursion animation to an MP4.
# Serves the site at http://127.0.0.1:8091, open /_render/render.html there; each frame the page
# POSTs as a PNG is piped straight into ffmpeg (no frames are written to disk).
param(
  [string]$Out = (Join-Path ([Environment]::GetFolderPath('MyVideos')) 'Graphics Recursion Project 4K.mp4'),
  [string]$Ffmpeg = 'ffmpeg'
)
$root = Split-Path $PSScriptRoot -Parent
$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add('http://127.0.0.1:8091/')
$listener.Start()
Write-Host "Render server on http://127.0.0.1:8091/_render/render.html"
$types = @{ '.html' = 'text/html'; '.js' = 'text/javascript'; '.css' = 'text/css' }
$proc = $null
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request; $res = $ctx.Response
  $path = $req.Url.AbsolutePath
  try {
    if ($req.HttpMethod -eq 'POST' -and $path -eq '/__begin') {
      $fps = [int]$req.QueryString['fps']
      $psi = [System.Diagnostics.ProcessStartInfo]::new($Ffmpeg)
      # Lossless PNG frames in; H.264 High profile, near-lossless quality, 4:2:0 for YouTube.
      $psi.Arguments = "-y -hide_banner -loglevel error -f image2pipe -framerate $fps -c:v png -i - " +
        "-c:v libx264 -preset slow -crf 12 -pix_fmt yuv420p -profile:v high -movflags +faststart `"$Out`""
      $psi.UseShellExecute = $false
      $psi.RedirectStandardInput = $true
      $proc = [System.Diagnostics.Process]::Start($psi)
      Write-Host "Encoding to $Out at $fps fps"
    }
    elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/__frame') {
      $req.InputStream.CopyTo($proc.StandardInput.BaseStream)
      $proc.StandardInput.BaseStream.Flush()
    }
    elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/__still') {
      # Save one still image (from still.html) into images/recursion/
      $name = [IO.Path]::GetFileName($req.QueryString['name'])
      $dir = Join-Path $root 'images\recursion'
      New-Item -ItemType Directory -Force $dir | Out-Null
      $fs = [IO.File]::Create((Join-Path $dir $name)); $req.InputStream.CopyTo($fs); $fs.Close()
      Write-Host "Saved images/recursion/$name"
    }
    elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/__end') {
      $proc.StandardInput.Close()
      $proc.WaitForExit()
      $msg = "exit $($proc.ExitCode): $Out ($([math]::Round((Get-Item $Out).Length / 1MB, 1)) MB)"
      Write-Host $msg
      $b = [Text.Encoding]::UTF8.GetBytes($msg); $res.OutputStream.Write($b, 0, $b.Length)
    }
    else {
      $file = Join-Path $root ([Uri]::UnescapeDataString($path).TrimStart('/'))
      $full = [IO.Path]::GetFullPath($file)
      if ($full.StartsWith($root) -and (Test-Path $full -PathType Leaf)) {
        $res.ContentType = $types[[IO.Path]::GetExtension($full)]
        $b = [IO.File]::ReadAllBytes($full); $res.OutputStream.Write($b, 0, $b.Length)
      } else { $res.StatusCode = 404 }
    }
  } catch {
    Write-Host "Error: $_"
    $res.StatusCode = 500
  }
  $res.Close()
}
