param([ValidateSet('data', 'images', 'monsters')][string]$Stage = 'data', [ValidateSet('skills', 'items', 'maps', 'all')][string]$Selection = 'all')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$snapshotRoot = Join-Path $projectRoot '.reference/booklet/api'
New-Item -ItemType Directory -Path $snapshotRoot -Force | Out-Null
$origin = 'https://mxdc.dvg.cn'

# Build-time public-data snapshot. Deployment does not call the upstream service.
$kinds = [ordered]@{
    skills = @{ path = '/api/skill-list.php'; query = 'pageSize=40&sortKey=skillID&sortDir=asc'; rows = 'items'; id = 'skillID'; prefix = 'skills' }
    items = @{ path = '/api/item_list.php'; query = 'catalog=all&page_size=100&sort=itemid&dir=asc'; rows = 'rows'; id = 'itemid'; prefix = 'items-100' }
    maps = @{ path = '/api/map-list.php'; query = 'availability=all&pageSize=100&sortKey=mapid&sortDir=asc'; rows = 'items'; id = 'mapid'; prefix = 'maps-100' }
}
if ($Stage -eq 'data') {
    foreach ($kind in $kinds.Keys) {
        if ($Selection -ne 'all' -and $kind -ne $Selection) { continue }
        $sources = [System.Collections.Generic.List[object]]::new()
        $definition = $kinds[$kind]
        $rows = [System.Collections.Generic.List[object]]::new()
        $pages = 1
        $total = 0
        for ($page = 1; $page -le $pages; $page++) {
            $url = $origin + $definition.path + '?' + $definition.query + '&page=' + $page
            $file = Join-Path $snapshotRoot "$($definition.prefix)-$page.json"
            if (-not (Test-Path -LiteralPath $file)) {
                Invoke-WebRequest -Uri $url -OutFile $file -TimeoutSec 30
                Start-Sleep -Seconds 2
            }
            $data = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
            $meta = if ($kind -eq 'items') { @{ page = $data.page; total = $data.total; totalPages = $data.pages } } else { $data.meta }
            if ($meta.page -ne $page -or $null -eq $data.($definition.rows)) { throw "Invalid $kind page $page" }
            if ($page -eq 1) { $pages = $meta.totalPages; $total = $meta.total; Write-Output "${kind}: $total entries / $pages pages" }
            if ($meta.total -ne $total) { throw "$kind changed during snapshot; refresh its cached pages" }
            $rows.AddRange([object[]]$data.($definition.rows))
            $sources.Add(@{ url = $url; sha256 = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() })
            if ($page % 25 -eq 0 -or $page -eq $pages) { Write-Output "${kind}: page $page/$pages" }
        }
        $unique = [System.Collections.Generic.HashSet[string]]::new()
        foreach ($row in $rows) {
            $key = if ($kind -eq 'skills') { "$($row.jobID):$($row.skillID)" } else { [string]$row.($definition.id) }
            if (-not $unique.Add($key)) { throw "Duplicate $kind key: $key" }
        }
        if ($rows.Count -ne $total) { throw "Incomplete $kind snapshot" }
        ConvertTo-Json -InputObject $rows.ToArray() -Depth 16 -Compress | Set-Content -LiteralPath (Join-Path $snapshotRoot "$kind-source.json") -Encoding utf8NoBOM
        @{ origin = $origin; acquiredAt = [DateTime]::UtcNow.ToString('o'); count = $total; pages = $sources.ToArray() } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $snapshotRoot "$kind-source-pages.json") -Encoding utf8NoBOM
    }
} elseif ($Stage -eq 'monsters') {
    $maps = Get-Content (Join-Path $snapshotRoot 'maps-source.json') -Raw | ConvertFrom-Json
    $ids = @($maps.mobs.id | Sort-Object -Unique)
    $folder = Join-Path $snapshotRoot 'monsters'
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    $count = 0
    foreach ($id in $ids) {
        $file = Join-Path $folder "$id.html"
        if (-not (Test-Path -LiteralPath $file)) {
            Invoke-WebRequest -Uri ($origin + '/mob_info.php?id=' + $id) -OutFile ($file + '.part') -TimeoutSec 30
            Move-Item -LiteralPath ($file + '.part') -Destination $file
            Start-Sleep -Seconds 2
        }
        $count++
        if ($count % 25 -eq 0 -or $count -eq $ids.Count) { Write-Output "monsters: page $count/$($ids.Count)" }
    }
} else {
    if ($Selection -eq 'all') { throw 'Select the image manifest with -Selection.' }
    $manifest = Get-Content (Join-Path $snapshotRoot "$Selection-images.json") -Raw | ConvertFrom-Json
    $count = 0
    $manifest | ForEach-Object -Parallel {
        $ErrorActionPreference = 'Stop'
        $image = $_
        $file = Join-Path $using:projectRoot ('public' + $image.target)
        if (-not (Test-Path -LiteralPath $file)) {
            New-Item -ItemType Directory -Path (Split-Path $file -Parent) -Force | Out-Null
            $partial = $file + '.part'
            Invoke-WebRequest -Uri $image.url -OutFile $partial -TimeoutSec 30
            Move-Item -LiteralPath $partial -Destination $file
            Start-Sleep -Milliseconds 250
        }
        $image.target
    } -ThrottleLimit 4 | ForEach-Object {
        $count++
        if ($count % 500 -eq 0 -or $count -eq $manifest.Count) { Write-Output "${Selection}: image $count/$($manifest.Count)" }
    }
}
