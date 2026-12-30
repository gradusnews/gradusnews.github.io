$news = Join-Path $PSScriptRoot "news"
$files = Get-ChildItem $news -Filter *.html

$clean = @'
<!-- Yandex.Metrika counter -->
<script type="text/javascript">
    (function(m,e,t,r,i,k,a){
        m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
        m[i].l=1*new Date();
        for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
        k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
    })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=116380407', 'ym');

    ym(116380407, 'init', {ssr:true, webvisor:true, clickmap:true, ecommerce:"dataLayer", referrer: document.referrer, url: location.href, accurateTrackBounce:true, trackLinks:true});
</script>
<noscript><div><img src="https://mc.yandex.ru/watch/116380407" style="position:absolute; left:-9999px;" alt="" /></div></noscript>
<!-- /Yandex.Metrika counter -->
'@

foreach ($f in $files) {
    $lines = [System.IO.File]::ReadAllLines($f.FullName)
    $out = New-Object System.Collections.Generic.List[string]
    $inOld = $false
    $removed = 0
    foreach ($line in $lines) {
        if ($line -match "^\s*\+\s*'<\!-- Yandex\.Metrika counter -->\\n'\s*$") {
            $inOld = $true; $removed++; continue
        }
        if ($inOld) {
            $removed++
            if ($line -match "^\s*\+\s*'<\!-- /Yandex\.Metrika counter -->\\n'\s*$") { $inOld = $false }
            continue
        }
        if ($line -match "^\s*\+\s*'.*\\n'\s*$") {
            $removed++
            Write-Host ("  removed: " + $line.Trim())
            continue
        }
        $out.Add($line)
    }
    $s = [string]::Join("`r`n", $out)
    if (-not $s.Contains("tag.js?id=116380407")) {
        $s = $s.Replace("</head>", $clean + "`r`n</head>")
        Write-Host ($f.Name + "  ->  clean block inserted")
    }
    if ($removed -gt 0) { Write-Host ($f.Name + "  ->  old lines removed: " + $removed) }
    if ($inOld) { Write-Host ("WARNING! " + $f.Name + ": old block not closed - check manually") }
    [System.IO.File]::WriteAllText($f.FullName, $s + "`r`n", (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host ""
Write-Host "=== FINAL CHECK ==="
$left = Get-ChildItem $news -Filter *.html | Select-String -Pattern "^\s*\+\s*'"
if ($left) {
    $left | ForEach-Object { Write-Host ("LEFTOVER: " + $_.Filename + ", line " + $_.LineNumber + ": " + $_.Line.Trim()) }
} else {
    Write-Host "Clean - no leftovers found."
}
