# loopidea text editor: a local-only server for editing the site's text in the browser.
# Start it with "Edit site.cmd" (double-click). It serves the site at http://127.0.0.1:8090/,
# adds the edit toolbar (_editor/edit.js) to every page, saves edited pages back to their
# .html files, and can publish (git commit + push) the saved changes.
# The folder starts with "_", so GitHub Pages never publishes it.
param([int]$Port = 8090, [switch]$NoBrowser)

$root   = Split-Path -Parent $PSScriptRoot
$origin = "http://127.0.0.1:$Port"
$utf8   = New-Object Text.UTF8Encoding $false
$git    = 'C:\Program Files\Git\cmd\git.exe'
if (-not (Test-Path $git)) { $git = 'git' }
$types = @{ '.html'='text/html; charset=utf-8'; '.css'='text/css'; '.js'='text/javascript';
  '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.gif'='image/gif';
  '.svg'='image/svg+xml'; '.pdf'='application/pdf'; '.ico'='image/x-icon'; '.webp'='image/webp' }

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("$origin/")
try { $listener.Start() } catch {
  Write-Host "The editor is already running. Opening it in your browser."
  if (-not $NoBrowser) { Start-Process "$origin/" }
  exit
}
Write-Host ""
Write-Host "  loopidea editor is running at $origin/"
Write-Host "  Click 'Edit text' at the bottom-left of any page."
Write-Host "  Close this window when you're done (save first)."
Write-Host ""
if (-not $NoBrowser) { Start-Process "$origin/" }

function Send-Reply($ctx, [int]$code, [string]$text, [string]$type = 'text/plain; charset=utf-8') {
  $b = $utf8.GetBytes($text)
  $ctx.Response.StatusCode = $code
  $ctx.Response.ContentType = $type
  $ctx.Response.OutputStream.Write($b, 0, $b.Length)
}

function Resolve-Page([string]$urlPath) {
  $rel = $urlPath.TrimStart('/')
  if ($rel -eq '' -or $rel.EndsWith('/')) { $rel += 'index.html' }
  $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
  if ($file.StartsWith($root + '\') -and $file.EndsWith('.html') -and
      $file -notlike "*\_editor\*" -and (Test-Path $file -PathType Leaf)) { return $file }
  return $null
}

function Invoke-Git([string[]]$gitArgs) {
  $out = & $git -C $root @gitArgs 2>&1 | ForEach-Object { "$_" }
  [pscustomobject]@{ ok = ($LASTEXITCODE -eq 0); text = ($out -join "`n") }
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)

    if ($req.HttpMethod -eq 'POST') {
      # Only this editor's own pages may save or publish.
      if ($req.Headers['Origin'] -ne $origin -or $req.ContentType -notlike 'application/json*') {
        Send-Reply $ctx 403 'Forbidden'; continue
      }
      $body = (New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)).ReadToEnd() | ConvertFrom-Json

      if ($path -eq '/__save') {
        $file = Resolve-Page ([string]$body.path)
        if (-not $file -or -not $body.html) { Send-Reply $ctx 400 'That page could not be saved.'; continue }
        [IO.File]::WriteAllText($file, [string]$body.html, $utf8)
        Write-Host "  Saved $($file.Substring($root.Length + 1))"
        Send-Reply $ctx 200 'Saved'
      }
      elseif ($path -eq '/__publish') {
        $status = Invoke-Git @('status', '--porcelain', '--', '*.html')
        if (-not $status.text.Trim()) { Send-Reply $ctx 200 'Nothing new to publish. Save your edits first.'; continue }
        $null  = Invoke-Git @('add', '-u', '--', '*.html')
        $names = (Invoke-Git @('diff', '--cached', '--name-only')).text -split "`n" | Where-Object { $_ }
        $c = Invoke-Git @('commit', '-q', '-m', "Edit text: $($names -join ', ')")
        if (-not $c.ok) { Send-Reply $ctx 500 "Commit failed:`n$($c.text)"; continue }
        $p = Invoke-Git @('pull', '-q', '--rebase')
        if (-not $p.ok) { $null = Invoke-Git @('rebase', '--abort'); Send-Reply $ctx 500 "Couldn't sync with GitHub. Your edits are saved and committed on this computer; ask Claude to publish them.`n$($p.text)"; continue }
        $u = Invoke-Git @('push', '-q')
        if (-not $u.ok) { Send-Reply $ctx 500 "Push failed. Your edits are saved and committed on this computer; ask Claude to publish them.`n$($u.text)"; continue }
        Write-Host "  Published: $($names -join ', ')"
        Send-Reply $ctx 200 "Published $($names.Count) page(s). The live site updates in about a minute."
      }
      else { Send-Reply $ctx 404 'Not found' }
      continue
    }

    # GET: serve files; add the edit toolbar to pages (except ?raw=1, which the editor reads to save).
    $rel = $path.TrimStart('/')
    if ($rel -eq '' -or $rel.EndsWith('/')) { $rel += 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      if ($ext -eq '.html' -and -not $req.QueryString['raw']) {
        $t = $utf8.GetString($bytes).Replace('</body>', "<script src=""/_editor/edit.js""></script>`n</body>")
        $bytes = $utf8.GetBytes($t)
      }
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $ctx.Response.Headers['Cache-Control'] = 'no-store'
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      Send-Reply $ctx 404 'Not found'
    }
  } catch {
    try { Send-Reply $ctx 500 $_.Exception.Message } catch {}
  } finally {
    $ctx.Response.Close()
  }
}
