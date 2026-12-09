<# : E-Stock to DataSolu Portable Read-Only SQL Bridge (Batch launcher - ASCII only)
@echo off
title E-Stock DataSolu SQL Bridge (Ports 8080 / 8081)
cd /d "%~dp0"
set "ES_SELF=%~f0"
set "ES_LAUNCH_DIR=%~dp0"
set "ES_ARG=%~1"
powershell -NoProfile -ExecutionPolicy Bypass -Sta -Command "$s=[System.IO.File]::ReadAllText($env:ES_SELF,[System.Text.Encoding]::UTF8); Invoke-Expression $s"
exit /b
#>

# ===================== PowerShell E-Stock SQL Bridge =====================
$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

Add-Type -AssemblyName System.Data
Add-Type -AssemblyName System.Web.Extensions
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$bridgeId = "estock-datasolu-bridge"
$bridgeVersion = "1.0.0"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$cfgDir = Join-Path $env:APPDATA "EStock_DataSolu_Bridge"
if (-not (Test-Path $cfgDir)) { New-Item -ItemType Directory -Path $cfgDir -Force | Out-Null }
$configFile = Join-Path $cfgDir "estock_config.json"
$schemaMapFile = Join-Path $cfgDir "estock_schema_map.json"
$servicePs1 = Join-Path $cfgDir "EStock_DataSolu_Service.ps1"
$launcherVbs = Join-Path $cfgDir "EStock_DataSolu_Start.vbs"
$stopBat = Join-Path $cfgDir "Stop_EStock_Bridge.bat"

function New-JsonSerializer {
    $js = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $js.MaxJsonLength = [int]::MaxValue
    $js.RecursionLimit = 64
    return $js
}

function ConvertTo-DeepJson($obj) {
    $js = New-JsonSerializer
    return $js.Serialize($obj)
}

function ConvertFrom-DeepJson([string]$jsonText) {
    if ([string]::IsNullOrWhiteSpace($jsonText)) { return $null }
    $js = New-JsonSerializer
    return $js.DeserializeObject($jsonText)
}

function Get-StartupVbsPath {
    $startupDir = [Environment]::GetFolderPath("Startup")
    if ($startupDir) { return (Join-Path $startupDir "EStock_DataSolu_Bridge.vbs") }
    return $null
}

function Test-BridgeAutoStartEnabled {
    $startupVbs = Get-StartupVbsPath
    if ($startupVbs -and (Test-Path $startupVbs)) { return $true }
    try {
        $p = Get-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "EStock_DataSolu_Bridge" -ErrorAction SilentlyContinue
        if ($p) { return $true }
    } catch {}
    return $false
}

function Enable-BridgeAutoStart([string]$vbsPath) {
    $startupVbs = Get-StartupVbsPath
    if ($startupVbs) {
        Copy-Item -Path $vbsPath -Destination $startupVbs -Force -ErrorAction SilentlyContinue
    }
    try {
        Set-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "EStock_DataSolu_Bridge" -Value "wscript.exe //B //Nologo `"$vbsPath`"" -Force -ErrorAction SilentlyContinue
    } catch {}
}

function Disable-BridgeAutoStart {
    $startupVbs = Get-StartupVbsPath
    if ($startupVbs -and (Test-Path $startupVbs)) {
        Remove-Item -Path $startupVbs -Force -ErrorAction SilentlyContinue
    }
    try {
        Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "EStock_DataSolu_Bridge" -ErrorAction SilentlyContinue
    } catch {}
}

if ($env:ES_ARG -eq "--disable-autostart") {
    Disable-BridgeAutoStart
    Write-Host "==============================================================" -ForegroundColor Yellow
    Write-Host "  [REMOVED] E-Stock Bridge Auto-Start has been disabled." -ForegroundColor Yellow
    Write-Host "==============================================================" -ForegroundColor Yellow
    Start-Sleep -Seconds 3
    exit
}

# -----------------------------------------------------------
# MODE 1: INSTALLER & BACKGROUND LAUNCHER
# -----------------------------------------------------------
if ($env:ES_DAEMON -ne "1") {
    Write-Host "==============================================================" -ForegroundColor Cyan
    Write-Host "  E-Stock -> DataSolu Read-Only SQL Bridge (v$bridgeVersion)" -ForegroundColor Green
    Write-Host "==============================================================" -ForegroundColor Cyan
    Write-Host "[1/4] Checking any running E-Stock Bridge instances..." -ForegroundColor Cyan

    foreach ($p in @(8081, 8080)) {
        try {
            $ping = Invoke-RestMethod -Uri "http://127.0.0.1:$p/api/ping" -TimeoutSec 1 -ErrorAction Stop
            if ($ping -and $ping.serverId -eq $bridgeId) {
                Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$p/api/estock/shutdown" -TimeoutSec 1 -ErrorAction SilentlyContinue | Out-Null
            }
        } catch {}
    }

    try {
        $ancestorIds = New-Object 'System.Collections.Generic.HashSet[int]'
        $curPid = $PID
        for ($hop = 0; $hop -lt 10; $hop++) {
            [void]$ancestorIds.Add($curPid)
            $pObj = Get-CimInstance Win32_Process -Filter "ProcessId=$curPid" -ErrorAction SilentlyContinue
            if (-not $pObj -or -not $pObj.ParentProcessId -or $pObj.ParentProcessId -le 0) { break }
            $curPid = [int]$pObj.ParentProcessId
        }
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object {
                (-not $ancestorIds.Contains([int]$_.ProcessId)) -and
                (
                    ($_.Name -match "powershell|pwsh" -and $_.CommandLine -match "EStock_DataSolu_Service\.ps1|EStock_DataSolu_Bridge|ES_DAEMON") -or
                    ($_.Name -match "^cmd(\.exe)?$" -and $_.CommandLine -match "EStock_DataSolu_Bridge")
                )
            } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    } catch {}
    Start-Sleep -Milliseconds 300

    $launchDir = if ($env:ES_LAUNCH_DIR) { $env:ES_LAUNCH_DIR.TrimEnd('\') } else { (Get-Location).Path }
    if ($launchDir -match '\\Downloads$') {
        $resolvedDataDir = Join-Path $cfgDir "PharmacyData"
    } else {
        $resolvedDataDir = Join-Path $launchDir "PharmacyData"
    }
    if (-not (Test-Path $resolvedDataDir)) { New-Item -ItemType Directory -Path $resolvedDataDir -Force | Out-Null }

    Write-Host "[2/4] Installing bridge service to $cfgDir ..." -ForegroundColor Cyan
    $sourcePath = $env:ES_SELF
    if (-not $sourcePath -or -not (Test-Path $sourcePath)) { $sourcePath = $MyInvocation.MyCommand.Path }
    if ($sourcePath -and (Test-Path $sourcePath)) {
        $rawScript = [System.IO.File]::ReadAllText($sourcePath, [System.Text.Encoding]::UTF8)
        [System.IO.File]::WriteAllText($servicePs1, $rawScript, (New-Object System.Text.UTF8Encoding($true)))
    }

    $vbsContent = @"
Set sh = CreateObject("WScript.Shell")
Set env = sh.Environment("PROCESS")
env("ES_DAEMON") = "1"
env("ES_SELF") = "$servicePs1"
env("ES_DATA_DIR") = "$resolvedDataDir"
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -Sta -WindowStyle Hidden -File ""$servicePs1""", 0, False
"@
    [System.IO.File]::WriteAllText($launcherVbs, $vbsContent, [System.Text.Encoding]::ASCII)

    $stopContent = "@echo off`r`npowershell -NoProfile -Command `"try { Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8081/api/estock/shutdown -TimeoutSec 2 } catch {}; try { `$p = Invoke-RestMethod -Uri http://127.0.0.1:8080/api/ping -TimeoutSec 2; if (`$p.serverId -eq '$bridgeId') { Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8080/api/estock/shutdown -TimeoutSec 2 } } catch {}`"`r`n"
    [System.IO.File]::WriteAllText($stopBat, $stopContent, [System.Text.Encoding]::ASCII)

    Write-Host "[3/4] Enabling Windows Auto-Start & launching background bridge..." -ForegroundColor Cyan
    Enable-BridgeAutoStart $launcherVbs
    Start-Process -FilePath "wscript.exe" -ArgumentList "//B //Nologo `"$launcherVbs`"" -WindowStyle Hidden

    Write-Host "[4/4] Waiting for bridge readiness..." -ForegroundColor Cyan
    $readyPort = $null
    for ($t = 0; $t -lt 25; $t++) {
        Start-Sleep -Milliseconds 300
        foreach ($p in @(8080, 8081)) {
            try {
                $ping = Invoke-RestMethod -Uri "http://127.0.0.1:$p/api/ping" -TimeoutSec 1 -ErrorAction Stop
                if ($ping -and $ping.serverId -eq $bridgeId) { $readyPort = $p; break }
            } catch {}
        }
        if ($readyPort) { break }
    }

    if ($readyPort) {
        Write-Host ""
        Write-Host "  [OK] E-Stock Bridge is RUNNING on port $readyPort (Read-Only SQL Mode)!" -ForegroundColor Green
        Write-Host "  Data folder : $resolvedDataDir" -ForegroundColor Gray
        Write-Host "  Setup URL   : https://data.ahesolu.com/?mode=guide" -ForegroundColor Cyan
        Write-Host ""
        if (-not (Test-Path $configFile)) {
            Write-Host "  Opening DataSolu E-Stock Setup Guide in your browser..." -ForegroundColor Yellow
            try { Start-Process "https://data.ahesolu.com/?mode=guide" } catch {}
        }
    } else {
        Write-Host "  [WARN] Bridge is still starting or port 8080/8081 is blocked." -ForegroundColor Yellow
    }
    Start-Sleep -Seconds 3
    exit
}

# -----------------------------------------------------------
# MODE 2: BACKGROUND SERVICE DAEMON (HttpListener + Read-Only SQL)
# -----------------------------------------------------------
$DataDir = if ($env:ES_DATA_DIR) { $env:ES_DATA_DIR } else { Join-Path $cfgDir "PharmacyData" }
if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }

$AnalyticsSnapshotFile = Join-Path $DataDir "analytics_snapshot.json"
$AnalyticsSnapshotTmpFile = Join-Path $DataDir "analytics_snapshot.tmp"
$AnalyticsSnapshotBackupFile = Join-Path $DataDir "analytics_snapshot.bak.json"
$AnalyticsMetaFile = Join-Path $DataDir "analytics_snapshot.meta.json"
$AnalyticsMetaTmpFile = Join-Path $DataDir "analytics_snapshot.meta.tmp"
$AnalyticsStateFile = Join-Path $DataDir "analytics_state.json"
$AnalyticsStateTmpFile = Join-Path $DataDir "analytics_state.tmp"

# Determine port: 8080 if free, or 8081 (pushing snapshots to 8080) if Unified Server is on 8080
$listenPort = 8080
$pushToUnified = $false
$unifiedPing = $null
try {
    $unifiedPing = Invoke-RestMethod -Uri "http://127.0.0.1:8080/api/ping" -TimeoutSec 2 -ErrorAction Stop
} catch {}
if ($unifiedPing -and $unifiedPing.ok -and $unifiedPing.serverId -ne $bridgeId) {
    $listenPort = 8081
    $pushToUnified = $true
}

$script:bridgeConfig = $null
$script:schemaMap = $null
$script:lastSyncAt = 0
$script:lastSyncError = $null
$script:lastProductsCount = 0
$script:lastDailySalesCount = 0
$script:lastPriceChangesCount = 0
$script:nextAutoSyncUtc = [DateTime]::UtcNow.AddMinutes(15)
$script:keepRunning = $true

function Load-SavedBridgeState {
    if (Test-Path $configFile) {
        try {
            $txt = [System.IO.File]::ReadAllText($configFile, [System.Text.Encoding]::UTF8)
            $script:bridgeConfig = ConvertFrom-DeepJson $txt
        } catch {}
    }
    if (Test-Path $schemaMapFile) {
        try {
            $txt = [System.IO.File]::ReadAllText($schemaMapFile, [System.Text.Encoding]::UTF8)
            $script:schemaMap = ConvertFrom-DeepJson $txt
        } catch {}
    }
    if (Test-Path $AnalyticsMetaFile) {
        try {
            $mTxt = [System.IO.File]::ReadAllText($AnalyticsMetaFile, [System.Text.Encoding]::UTF8)
            $meta = ConvertFrom-DeepJson $mTxt
            if ($meta -and $meta.updatedAt) { $script:lastSyncAt = [int64]$meta.updatedAt }
            if ($meta -and $meta.productsCount) { $script:lastProductsCount = [int]$meta.productsCount }
            if ($meta -and $meta.dailySalesCount) { $script:lastDailySalesCount = [int]$meta.dailySalesCount }
        } catch {}
    }
}
Load-SavedBridgeState

function Get-LocalSqlInstances {
    $list = New-Object 'System.Collections.Generic.List[string]'
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    $addInst = {
        param([string]$name)
        if (-not [string]::IsNullOrWhiteSpace($name)) {
            $trim = $name.Trim()
            if ($seen.Add($trim)) { [void]$list.Add($trim) }
        }
    }

    try {
        Get-Service -Name "MSSQL*" -ErrorAction SilentlyContinue | ForEach-Object {
            if ($_.Name -eq "MSSQLSERVER") {
                & $addInst "."
                & $addInst "localhost"
            } elseif ($_.Name -like "MSSQL$*") {
                $instName = $_.Name.Substring(6)
                & $addInst ".\$instName"
            }
        }
    } catch {}

    foreach ($cand in @(".\SQLEXPRESS", ".", "localhost", "(local)\SQLEXPRESS", ".\ESTOCK", "(localdb)\MSSQLLocalDB")) {
        & $addInst $cand
    }
    return @($list.ToArray())
}

function Build-ReadOnlyConnString([hashtable]$cfg, [string]$dbOverride = $null) {
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
    $srv = if ($cfg -and $cfg["server"]) { [string]$cfg["server"] } else { ".\SQLEXPRESS" }
    $builder["Data Source"] = $srv
    $dbName = if (-not [string]::IsNullOrWhiteSpace($dbOverride)) { $dbOverride } elseif ($cfg -and $cfg["database"]) { [string]$cfg["database"] } else { "master" }
    $builder["Initial Catalog"] = $dbName
    $authMode = if ($cfg -and $cfg["authMode"]) { [string]$cfg["authMode"] } else { "windows" }
    if ($authMode -eq "sql" -and $cfg["username"]) {
        $builder["Integrated Security"] = $false
        $builder["User ID"] = [string]$cfg["username"]
        $builder["Password"] = if ($cfg["password"]) { [string]$cfg["password"] } else { "" }
    } else {
        $builder["Integrated Security"] = $true
    }
    $builder["ApplicationIntent"] = "ReadOnly"
    $builder["Connect Timeout"] = 10
    $builder["TrustServerCertificate"] = $true
    $builder["Encrypt"] = $false
    return $builder.ConnectionString
}

function Invoke-SqlQuery($connStr, [string]$sql, [hashtable]$params = $null, [int]$timeoutSec = 30) {
    $conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
    $cmd = New-Object System.Data.SqlClient.SqlCommand($sql, $conn)
    $cmd.CommandTimeout = $timeoutSec
    if ($params) {
        foreach ($k in $params.Keys) {
            $val = $params[$k]
            if ($null -eq $val) { $val = [DBNull]::Value }
            [void]$cmd.Parameters.AddWithValue($k, $val)
        }
    }
    $dt = New-Object System.Data.DataTable
    $da = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
    try {
        $conn.Open()
        [void]$da.Fill($dt)
        return $dt
    } finally {
        try { $da.Dispose() } catch {}
        try { $cmd.Dispose() } catch {}
        try { $conn.Close(); $conn.Dispose() } catch {}
    }
}

function Escape-SqlTable([string]$tableName) {
    if ([string]::IsNullOrWhiteSpace($tableName)) { return $null }
    $clean = $tableName.Trim()
    $parts = $clean.Split('.')
    $escaped = @()
    foreach ($p in $parts) {
        $seg = $p.Replace("[", "").Replace("]", "").Replace(";", "").Replace("--", "").Trim()
        if ([string]::IsNullOrWhiteSpace($seg)) { return $null }
        $escaped += "[$seg]"
    }
    return ($escaped -join ".")
}

function Escape-SqlCol([string]$colName) {
    if ([string]::IsNullOrWhiteSpace($colName)) { return $null }
    $seg = $colName.Trim().Replace("[", "").Replace("]", "").Replace(";", "").Replace("--", "").Trim()
    if ([string]::IsNullOrWhiteSpace($seg)) { return $null }
    return "[$seg]"
}

function Convert-DbStr($v) {
    if ($null -eq $v -or $v -is [DBNull]) { return "" }
    return ([string]$v).Trim()
}

function Convert-DbNum($v) {
    if ($null -eq $v -or $v -is [DBNull]) { return 0.0 }
    try { return [double]$v } catch { return 0.0 }
}

function Convert-DbDateStr($v) {
    if ($null -eq $v -or $v -is [DBNull]) { return $null }
    try {
        if ($v -is [DateTime]) { return $v.ToString("yyyy-MM-dd") }
        $parsed = [DateTime]::Parse([string]$v)
        return $parsed.ToString("yyyy-MM-dd")
    } catch {
        $s = Convert-DbStr $v
        if ($s -match '(\d{4}-\d{2}-\d{2})') { return $Matches[1] }
        return $null
    }
}

function Pick-MatchingColumn($cols, [string[]]$patterns, [string[]]$excludePatterns = @()) {
    foreach ($pat in $patterns) {
        foreach ($c in $cols) {
            $lc = $c.ToLowerInvariant()
            $excluded = $false
            foreach ($ex in $excludePatterns) {
                if ($lc -match $ex) { $excluded = $true; break }
            }
            if ($excluded) { continue }
            if ($lc -match $pat) { return $c }
        }
    }
    return $null
}

function Score-TableRole($tableObj, [string[]]$tableNamePatterns, [string[]]$requiredColPatterns) {
    $tFull = ($tableObj.name).ToLowerInvariant()
    $tShort = if ($tFull.Contains(".")) { $tFull.Substring($tFull.IndexOf(".") + 1) } else { $tFull }
    $score = 0
    for ($i = 0; $i -lt $tableNamePatterns.Length; $i++) {
        if ($tShort -match $tableNamePatterns[$i]) {
            $score += (120 - ($i * 10))
            break
        }
    }
    if ($score -le 0) { return 0 }
    foreach ($cPat in $requiredColPatterns) {
        $found = $false
        foreach ($c in $tableObj.columns) {
            if ($c.ToLowerInvariant() -match $cPat) { $found = $true; break }
        }
        if ($found) { $score += 20 }
    }
    return $score
}

function Build-SuggestedSchemaMap($tablesList) {
    $bestItems = $null; $bestItemsScore = 0
    $bestStock = $null; $bestStockScore = 0
    $bestSalesH = $null; $bestSalesHScore = 0
    $bestSalesD = $null; $bestSalesDScore = 0
    $bestPurchH = $null; $bestPurchHScore = 0
    $bestPurchD = $null; $bestPurchDScore = 0
    $bestUsers = $null; $bestUsersScore = 0
    $bestTransfers = $null; $bestTransfersScore = 0

    foreach ($t in $tablesList) {
        $tLower = ($t.name).ToLowerInvariant()
        if ($tLower -match 'log|audit|temp|tmp|backup|bak_|archive') { continue }

        $sItems = Score-TableRole $t @('^(dbo\.)?(tbl_?)?(items?|products?|drugs?|medicines?|articles?|storeitems?|ph_?items?|اصناف|الاصناف|ادوية)$', '(item|product|drug|medicine)') @('name|title|arabic|english|اسم', 'price|sale|سعر', 'id|code|pk')
        if ($tLower -notmatch 'detail|line|trans|move|invoice|sale|purch|order|batch|expir|stock' -and $sItems -gt $bestItemsScore) {
            $bestItemsScore = $sItems; $bestItems = $t
        }

        $sStock = Score-TableRole $t @('item.?bal|item.?stock|store.?stock|stock.?bal|product.?stock|balances?|quantities?|inventory|رصيد|ارصدة') @('qty|quan|bal|hand|stock|كمية|رصيد', 'item|prod|drug')
        if ($sStock -gt $bestStockScore) { $bestStockScore = $sStock; $bestStock = $t }

        $sSalesD = Score-TableRole $t @('sale.?det|sales?.?items?|invoice.?det|invoice.?items?|bill.?det|pos.?det|تفاصيل.?ال?بيع|تفاصيل.?ال?فواتير') @('qty|quan|الكمية', 'price|total|value|سعر|اجمالي', 'item|prod|drug|صنف')
        if ($sSalesD -gt $bestSalesDScore) { $bestSalesDScore = $sSalesD; $bestSalesD = $t }

        $sSalesH = Score-TableRole $t @('^(dbo\.)?(tbl_?)?(sales?_?(head|hdr|inv|master)?|sales_?invoices?|invoices?|pos_?sales?|bills?|فواتير.?ال?بيع|المبيعات)$', '(sale|invoice|pos).*?(head|inv|bill|master)?') @('date|time|تاريخ', 'total|net|amount|اجمالي|صافي')
        if ($tLower -notmatch 'det|item|line|return_?det' -and $sSalesH -gt $bestSalesHScore) {
            $bestSalesHScore = $sSalesH; $bestSalesH = $t
        }

        $sPurchD = Score-TableRole $t @('purch(ase)?s?.?det|buy.?det|receive.?det|supply.?det|تفاصيل.?ال?شراء|تفاصيل.?ال?مشتريات') @('qty|quan|الكمية', 'cost|price|buy|سعر|تكلفة', 'item|prod|drug')
        if ($sPurchD -gt $bestPurchDScore) { $bestPurchDScore = $sPurchD; $bestPurchD = $t }

        $sPurchH = Score-TableRole $t @('^(dbo\.)?(tbl_?)?(purch(ase)?s?_?(head|hdr|inv|master)?|purchase_?invoices?|buys?|receiv(e|ing)|فواتير.?ال?شراء|المشتريات)$') @('date|time|تاريخ', 'total|net|amount|اجمالي')
        if ($tLower -notmatch 'det|item|line' -and $sPurchH -gt $bestPurchHScore) {
            $bestPurchHScore = $sPurchH; $bestPurchH = $t
        }

        $sUsers = Score-TableRole $t @('^(dbo\.)?(tbl_?)?(users?|employees?|cashiers?|staff|pharmacists?|المستخدمين|الكاشير)$') @('name|user|full|اسم')
        if ($sUsers -gt $bestUsersScore) { $bestUsersScore = $sUsers; $bestUsers = $t }

        $sTrans = Score-TableRole $t @('transfer|move|item.?move|stock.?move|تحويل|حركة.?ال?اصناف') @('qty|quan|كمية', 'date|تاريخ', 'item|prod|صنف')
        if ($tLower -notmatch 'det' -or $bestTransfersScore -eq 0) {
            if ($sTrans -gt $bestTransfersScore) { $bestTransfersScore = $sTrans; $bestTransfers = $t }
        }
    }

    $map = @{}

    if ($bestItems) {
        $c = $bestItems.columns
        $idCol = Pick-MatchingColumn $c @('^item_?id$','^prod(uct)?_?id$','^drug_?id$','^id$','_id$','id')
        $nameCol = Pick-MatchingColumn $c @('item_?name(_ar)?$','product_?name','drug_?name','^name_?ar$','^name$','title','اسم.?الصنف','الاسم') @('user','cat','group','comp','supp')
        $codeCol = Pick-MatchingColumn $c @('^item_?code$','^code$','default_?code','sku','رقم.?الصنف','كود')
        $barcodeCol = Pick-MatchingColumn $c @('barcode','bar_?code','intl_?code','ean','gtin','الباركود')
        $catCol = Pick-MatchingColumn $c @('cat(egory)?_?(name)?','group_?(name)?','type_?(name)?','section','القسم','التصنيف','المجموعة')
        $salePriceCol = Pick-MatchingColumn $c @('sale_?price','sell_?price','public_?price','retail_?price','^price$','unit_?price','سعر.?البيع','السعر') @('cost','buy','purch','disc','old')
        $costPriceCol = Pick-MatchingColumn $c @('cost_?price','buy_?price','purch(ase)?_?price','avg_?cost','last_?cost','unit_?cost','^cost$','التكلفة','سعر.?الشراء')
        $stockCol = Pick-MatchingColumn $c @('^qty$','on_?hand','current_?stock','^stock$','^balance$','qty_?bal','الرصيد','الكمية') @('min','max','reord','alert')
        $createdCol = Pick-MatchingColumn $c @('create(d)?_?(at|date)','add_?date','insert_?date','تاريخ.?الاضافة')
        if (-not $idCol -and $c.Count -gt 0) { $idCol = $c[0] }
        $map["items"] = @{
            table = $bestItems.name
            columns = @{
                id = $idCol; name = $nameCol; code = $codeCol; barcode = $barcodeCol; category = $catCol;
                salePrice = $salePriceCol; costPrice = $costPriceCol; stock = $stockCol; createdDate = $createdCol
            }
        }
    } else { $map["items"] = $null }

    if ($bestStock) {
        $c = $bestStock.columns
        $map["stock"] = @{
            table = $bestStock.name
            columns = @{
                itemId = (Pick-MatchingColumn $c @('item_?id','prod(uct)?_?id','drug_?id','fk_?item'))
                qty = (Pick-MatchingColumn $c @('^qty$','on_?hand','stock','balance','quantity','الكمية','الرصيد') @('min','max'))
                storeId = (Pick-MatchingColumn $c @('store_?id','branch_?id','warehouse_?id','location_?id'))
            }
        }
    } else { $map["stock"] = $null }

    if ($bestSalesH) {
        $c = $bestSalesH.columns
        $map["salesHeader"] = @{
            table = $bestSalesH.name
            columns = @{
                id = (Pick-MatchingColumn $c @('^inv(oice)?_?id$','^sale_?id$','^bill_?id$','^id$','id'))
                date = (Pick-MatchingColumn $c @('inv(oice)?_?date','sale_?date','bill_?date','trans_?date','create_?date','^date$','تاريخ'))
                total = (Pick-MatchingColumn $c @('net_?total','grand_?total','final_?total','total_?after','total_?amount','^total$','net_?val','الاجمالي','الصافي'))
                discount = (Pick-MatchingColumn $c @('disc(ount)?(_?(val|amt|total))?$','الخصم'))
                cashierId = (Pick-MatchingColumn $c @('cashier_?id','user_?id','emp(loyee)?_?id','created_?by','seller_?id'))
                cashierName = (Pick-MatchingColumn $c @('cashier_?name','user_?name','emp(loyee)?_?name','seller_?name','الكاشير'))
                paymentType = (Pick-MatchingColumn $c @('pay(ment)?_?(type|method|mode)','cash_?or_?visa','طريقة.?الدفع'))
                isReturn = (Pick-MatchingColumn $c @('is_?ret(urn)?','inv_?type','sale_?type','مرتجع'))
            }
        }
    } else { $map["salesHeader"] = $null }

    if ($bestSalesD) {
        $c = $bestSalesD.columns
        $map["salesDetails"] = @{
            table = $bestSalesD.name
            columns = @{
                invoiceId = (Pick-MatchingColumn $c @('inv(oice)?_?id','sale_?id','bill_?id','head_?id','master_?id','order_?id'))
                itemId = (Pick-MatchingColumn $c @('item_?id','prod(uct)?_?id','drug_?id','article_?id'))
                qty = (Pick-MatchingColumn $c @('^qty$','sold_?qty','quantity','الكمية'))
                unitPrice = (Pick-MatchingColumn $c @('unit_?price','sale_?price','sell_?price','^price$','سعر.?البيع','السعر'))
                unitCost = (Pick-MatchingColumn $c @('unit_?cost','cost_?price','buy_?price','^cost$','التكلفة'))
                lineTotal = (Pick-MatchingColumn $c @('line_?total','net_?total','total_?price','sub_?total','^total$','amount','الاجمالي'))
                discount = (Pick-MatchingColumn $c @('disc(ount)?'))
            }
        }
    } else { $map["salesDetails"] = $null }

    if ($bestPurchH) {
        $c = $bestPurchH.columns
        $map["purchasesHeader"] = @{
            table = $bestPurchH.name
            columns = @{
                id = (Pick-MatchingColumn $c @('^purch(ase)?_?id$','^inv(oice)?_?id$','^id$','id'))
                date = (Pick-MatchingColumn $c @('purch(ase)?_?date','inv(oice)?_?date','bill_?date','rec_?date','^date$','تاريخ'))
                supplierName = (Pick-MatchingColumn $c @('supp(lier)?_?name','vendor_?name','company_?name','المورد'))
                total = (Pick-MatchingColumn $c @('net_?total','grand_?total','total_?amount','^total$','الاجمالي'))
                isReturn = (Pick-MatchingColumn $c @('is_?ret(urn)?','inv_?type','مرتجع'))
            }
        }
    } else { $map["purchasesHeader"] = $null }

    if ($bestPurchD) {
        $c = $bestPurchD.columns
        $map["purchasesDetails"] = @{
            table = $bestPurchD.name
            columns = @{
                invoiceId = (Pick-MatchingColumn $c @('purch(ase)?_?id','inv(oice)?_?id','bill_?id','head_?id','master_?id'))
                itemId = (Pick-MatchingColumn $c @('item_?id','prod(uct)?_?id','drug_?id'))
                qty = (Pick-MatchingColumn $c @('^qty$','quantity','rec_?qty','الكمية'))
                unitCost = (Pick-MatchingColumn $c @('unit_?cost','cost_?price','buy_?price','purch_?price','^cost$','^price$','سعر.?الشراء','التكلفة'))
                unitSalePrice = (Pick-MatchingColumn $c @('sale_?price','sell_?price','public_?price','سعر.?البيع'))
                lineTotal = (Pick-MatchingColumn $c @('line_?total','net_?total','^total$','amount','الاجمالي'))
            }
        }
    } else { $map["purchasesDetails"] = $null }

    if ($bestUsers) {
        $c = $bestUsers.columns
        $map["users"] = @{
            table = $bestUsers.name
            columns = @{
                id = (Pick-MatchingColumn $c @('user_?id','emp_?id','cashier_?id','^id$','id'))
                name = (Pick-MatchingColumn $c @('full_?name','emp_?name','user_?name','^name$','الاسم'))
            }
        }
    } else { $map["users"] = $null }

    if ($bestTransfers) {
        $c = $bestTransfers.columns
        $map["transfers"] = @{
            table = $bestTransfers.name
            columns = @{
                id = (Pick-MatchingColumn $c @('^id$','trans_?id','move_?id','id'))
                date = (Pick-MatchingColumn $c @('trans_?date','move_?date','^date$','تاريخ'))
                itemId = (Pick-MatchingColumn $c @('item_?id','prod(uct)?_?id','drug_?id'))
                qty = (Pick-MatchingColumn $c @('^qty$','quantity','الكمية'))
                direction = (Pick-MatchingColumn $c @('dir(ection)?','move_?type','trans_?type','in_?out','النوع'))
                fromStore = (Pick-MatchingColumn $c @('from_?(store|branch|wh)','source'))
                toStore = (Pick-MatchingColumn $c @('to_?(store|branch|wh)','dest'))
                reference = (Pick-MatchingColumn $c @('ref','doc_?no','code','notes'))
            }
        }
    } else { $map["transfers"] = $null }

    return $map
}

function Invoke-DiscoverDatabase([hashtable]$payload) {
    $srv = if ($payload["server"]) { [string]$payload["server"] } else { ".\SQLEXPRESS" }
    $masterConn = Build-ReadOnlyConnString $payload "master"
    $dbDt = Invoke-SqlQuery $masterConn "SELECT name FROM sys.databases WITH (NOLOCK) WHERE database_id > 4 AND state = 0 ORDER BY name"
    $dbs = @()
    foreach ($r in $dbDt.Rows) { $dbs += (Convert-DbStr $r["name"]) }

    if ($dbs.Count -eq 0) {
        return @{ ok = $false; error = "No user databases found on SQL Server '$srv'"; server = $srv; databases = @() }
    }

    $selectedDb = if ($payload["database"] -and ($dbs -contains [string]$payload["database"])) {
        [string]$payload["database"]
    } else {
        # Score databases to find E-Stock automatically
        $bestDb = $dbs[0]; $bestScore = -1
        foreach ($candDb in $dbs) {
            $score = 0
            if ($candDb -match 'estock|e_stock|pharma|صيدل|pharmacy') { $score += 150 }
            try {
                $dbConnTmp = Build-ReadOnlyConnString $payload $candDb
                $tDt = Invoke-SqlQuery $dbConnTmp "SELECT TOP 80 TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WITH (NOLOCK) WHERE TABLE_TYPE='BASE TABLE'" $null 10
                foreach ($tr in $tDt.Rows) {
                    $tn = (Convert-DbStr $tr["TABLE_NAME"]).ToLowerInvariant()
                    if ($tn -match 'item|product|drug|medicine') { $score += 30 }
                    if ($tn -match 'sale|invoice|pos|bill') { $score += 30 }
                    if ($tn -match 'purch|buy|stock|store|balance') { $score += 20 }
                }
            } catch {}
            if ($score -gt $bestScore) { $bestScore = $score; $bestDb = $candDb }
        }
        $bestDb
    }

    $dbConn = Build-ReadOnlyConnString $payload $selectedDb
    $colDt = Invoke-SqlQuery $dbConn @"
SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE
FROM INFORMATION_SCHEMA.COLUMNS WITH (NOLOCK)
ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION
"@

    $tableDict = New-Object 'System.Collections.Specialized.OrderedDictionary'
    foreach ($row in $colDt.Rows) {
        $sch = Convert-DbStr $row["TABLE_SCHEMA"]
        $tbl = Convert-DbStr $row["TABLE_NAME"]
        $col = Convert-DbStr $row["COLUMN_NAME"]
        $fullKey = if ($sch -eq "dbo") { $tbl } else { "$sch.$tbl" }
        if (-not $tableDict.Contains($fullKey)) {
            $tableDict[$fullKey] = @{
                name = $fullKey
                schema = $sch
                rawName = $tbl
                columnsList = (New-Object 'System.Collections.Generic.List[string]')
            }
        }
        [void]$tableDict[$fullKey].columnsList.Add($col)
    }

    $tablesOut = @()
    foreach ($k in $tableDict.Keys) {
        $entry = $tableDict[$k]
        $tablesOut += @{
            name = $entry.name
            schema = $entry.schema
            columns = @($entry.columnsList.ToArray())
        }
    }

    $suggested = Build-SuggestedSchemaMap $tablesOut

    $counts = @{}
    foreach ($role in @("items", "salesHeader", "salesDetails", "purchasesHeader", "purchasesDetails", "stock", "transfers")) {
        $m = $suggested[$role]
        if ($m -and $m.table) {
            $et = Escape-SqlTable ([string]$m.table)
            if ($et) {
                try {
                    $cntDt = Invoke-SqlQuery $dbConn "SELECT COUNT(*) AS C FROM $et WITH (NOLOCK)" $null 10
                    if ($cntDt.Rows.Count -gt 0) { $counts[$role] = [int]$cntDt.Rows[0]["C"] }
                } catch {}
            }
        }
    }

    return @{
        ok = $true
        server = $srv
        databases = $dbs
        selectedDatabase = $selectedDb
        tables = $tablesOut
        suggestedMap = $suggested
        tableCounts = $counts
    }
}

function Persist-SnapshotFiles([hashtable]$snapshotObj) {
    $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if (-not $snapshotObj.ContainsKey("updatedAt")) { $snapshotObj["updatedAt"] = $nowMs }
    $jsonOut = ConvertTo-DeepJson $snapshotObj

    $metaObj = @{
        updatedAt = $nowMs
        sourceSystem = "estock"
        branchName = $snapshotObj["branchName"]
        periodDays = $snapshotObj["periodDays"]
        productsCount = $snapshotObj["productsCount"]
        dailySalesCount = $snapshotObj["dailySalesCount"]
        priceChangesCount = if ($snapshotObj["priceChanges"]) { $snapshotObj["priceChanges"].Count } else { 0 }
        syncedAtIso = $snapshotObj["syncedAtIso"]
    }
    $metaJson = ConvertTo-DeepJson $metaObj
    [System.IO.File]::WriteAllText($AnalyticsMetaTmpFile, $metaJson, $utf8NoBom)
    Move-Item -Path $AnalyticsMetaTmpFile -Destination $AnalyticsMetaFile -Force

    if (Test-Path $AnalyticsSnapshotFile) {
        Copy-Item -Path $AnalyticsSnapshotFile -Destination $AnalyticsSnapshotBackupFile -Force -ErrorAction SilentlyContinue
    }
    [System.IO.File]::WriteAllText($AnalyticsSnapshotTmpFile, $jsonOut, $utf8NoBom)
    Move-Item -Path $AnalyticsSnapshotTmpFile -Destination $AnalyticsSnapshotFile -Force

    if ($pushToUnified) {
        try {
            $req = [System.Net.WebRequest]::Create("http://127.0.0.1:8080/api/analytics/snapshot")
            $req.Method = "POST"
            $req.ContentType = "application/json; charset=utf-8"
            $req.Timeout = 20000
            $bytes = $utf8NoBom.GetBytes($jsonOut)
            $req.ContentLength = $bytes.Length
            $stream = $req.GetRequestStream()
            $stream.Write($bytes, 0, $bytes.Length)
            $stream.Close()
            $resp = $req.GetResponse()
            $resp.Close()
        } catch {}
    }

    $script:lastSyncAt = $nowMs
    $script:lastSyncError = $null
    $script:lastProductsCount = [int]$snapshotObj["productsCount"]
    $script:lastDailySalesCount = [int]$snapshotObj["dailySalesCount"]
    $script:lastPriceChangesCount = $metaObj.priceChangesCount
    return $nowMs
}

function Invoke-EStockSync([int]$overridePeriodDays = 0) {
    if (-not $script:bridgeConfig -or -not $script:bridgeConfig["database"]) {
        throw "E-Stock database is not configured yet. Open Setup Guide and save SQL connection."
    }
    if (-not $script:schemaMap -or -not $script:schemaMap["items"]) {
        throw "E-Stock table mapping is missing. Run Auto-Discover first."
    }

    $cfg = $script:bridgeConfig
    $map = $script:schemaMap
    $periodDays = if ($overridePeriodDays -gt 0) { $overridePeriodDays } elseif ($cfg["periodDays"]) { [int]$cfg["periodDays"] } else { 90 }
    if ($periodDays -lt 7) { $periodDays = 7 }
    $lookbackReceiptDays = [Math]::Max(730, $periodDays)

    $endDt = [DateTime]::Today
    $startDt = $endDt.AddDays(-($periodDays - 1))
    $receiptStartDt = $endDt.AddDays(-$lookbackReceiptDays)
    $startStr = $startDt.ToString("yyyy-MM-dd")
    $endStr = $endDt.ToString("yyyy-MM-dd")

    $connStr = Build-ReadOnlyConnString $cfg

    # 1. Load Items
    $im = $map["items"]; $itTbl = Escape-SqlTable ([string]$im["table"]); $ic = $im["columns"]
    $cId = Escape-SqlCol $ic["id"]; $cName = Escape-SqlCol $ic["name"]
    $cCode = Escape-SqlCol $ic["code"]; $cBar = Escape-SqlCol $ic["barcode"]
    $cCat = Escape-SqlCol $ic["category"]; $cSaleP = Escape-SqlCol $ic["salePrice"]
    $cCostP = Escape-SqlCol $ic["costPrice"]; $cStock = Escape-SqlCol $ic["stock"]
    $cCreated = Escape-SqlCol $ic["createdDate"]

    if (-not $itTbl -or -not $cId -or -not $cName) {
        throw "Items mapping requires table, id, and name columns."
    }

    $selCols = New-Object 'System.Collections.Generic.List[string]'
    [void]$selCols.Add("$cId AS pid")
    [void]$selCols.Add("$cName AS pname")
    if ($cCode) { [void]$selCols.Add("$cCode AS pcode") } else { [void]$selCols.Add("CAST($cId AS NVARCHAR(64)) AS pcode") }
    if ($cBar) { [void]$selCols.Add("$cBar AS pbarcode") } else { [void]$selCols.Add("'' AS pbarcode") }
    if ($cCat) { [void]$selCols.Add("CAST($cCat AS NVARCHAR(200)) AS pcat") } else { [void]$selCols.Add("N'عام' AS pcat") }
    if ($cSaleP) { [void]$selCols.Add("ISNULL(TRY_CAST($cSaleP AS FLOAT), 0) AS psale") } else { [void]$selCols.Add("0 AS psale") }
    if ($cCostP) { [void]$selCols.Add("ISNULL(TRY_CAST($cCostP AS FLOAT), 0) AS pcost") } else { [void]$selCols.Add("0 AS pcost") }
    if ($cStock) { [void]$selCols.Add("ISNULL(TRY_CAST($cStock AS FLOAT), 0) AS pstock") } else { [void]$selCols.Add("0 AS pstock") }
    if ($cCreated) { [void]$selCols.Add("$cCreated AS pcreated") } else { [void]$selCols.Add("NULL AS pcreated") }

    $itemsDt = Invoke-SqlQuery $connStr ("SELECT " + ($selCols -join ", ") + " FROM $itTbl WITH (NOLOCK)") $null 60

    $prodById = @{}
    $productsList = New-Object 'System.Collections.Generic.List[hashtable]'
    $syntheticPid = 9000000
    foreach ($r in $itemsDt.Rows) {
        $pidKey = Convert-DbStr $r["pid"]
        if ([string]::IsNullOrWhiteSpace($pidKey)) { continue }
        $pidNum = [int64]0
        if (-not [int64]::TryParse($pidKey, [ref]$pidNum)) {
            $syntheticPid++
            $pidNum = [int64]$syntheticPid
        }
        $pname = Convert-DbStr $r["pname"]
        if ([string]::IsNullOrWhiteSpace($pname)) { continue }
        $pcode = Convert-DbStr $r["pcode"]
        $pbar = Convert-DbStr $r["pbarcode"]
        if ([string]::IsNullOrWhiteSpace($pcode) -and [string]::IsNullOrWhiteSpace($pbar)) {
            $pcode = $pidKey
        }
        $pObj = @{
            id = $pidNum
            name = $pname
            code = $pcode
            barcode = $pbar
            category = if (Convert-DbStr $r["pcat"]) { Convert-DbStr $r["pcat"] } else { "عام" }
            salePrice = [Math]::Round((Convert-DbNum $r["psale"]), 2)
            costPrice = [Math]::Round((Convert-DbNum $r["pcost"]), 2)
            onHand = [Math]::Round((Convert-DbNum $r["pstock"]), 3)
            available = [Math]::Round((Convert-DbNum $r["pstock"]), 3)
            createdDate = Convert-DbDateStr $r["pcreated"]
            firstReceiptDate = $null
            lastReceiptDate = $null
            lastSaleDate = $null
            receiptCount = 0
            totalReceivedQty = 0.0
        }
        $prodById[$pidKey] = $pObj
        [void]$productsList.Add($pObj)
    }

    # 1B. Optional separate stock balance table
    $sm = $map["stock"]
    if ($sm -and $sm["table"] -and $sm["columns"]["itemId"] -and $sm["columns"]["qty"]) {
        $stTbl = Escape-SqlTable ([string]$sm["table"])
        $stItem = Escape-SqlCol $sm["columns"]["itemId"]
        $stQty = Escape-SqlCol $sm["columns"]["qty"]
        if ($stTbl -and $stItem -and $stQty) {
            try {
                $stDt = Invoke-SqlQuery $connStr "SELECT $stItem AS pid, SUM(ISNULL(TRY_CAST($stQty AS FLOAT), 0)) AS qty FROM $stTbl WITH (NOLOCK) GROUP BY $stItem" $null 45
                foreach ($sr in $stDt.Rows) {
                    $k = Convert-DbStr $sr["pid"]
                    if ($prodById.ContainsKey($k)) {
                        $qVal = [Math]::Round((Convert-DbNum $sr["qty"]), 3)
                        $prodById[$k]["onHand"] = $qVal
                        $prodById[$k]["available"] = $qVal
                    }
                }
            } catch {}
        }
    }

    # 2. Load Users/Cashiers lookup if configured
    $userNamesById = @{}
    $um = $map["users"]
    if ($um -and $um["table"] -and $um["columns"]["id"] -and $um["columns"]["name"]) {
        $uTbl = Escape-SqlTable ([string]$um["table"])
        $uId = Escape-SqlCol $um["columns"]["id"]
        $uName = Escape-SqlCol $um["columns"]["name"]
        if ($uTbl -and $uId -and $uName) {
            try {
                $uDt = Invoke-SqlQuery $connStr "SELECT $uId AS uid, $uName AS uname FROM $uTbl WITH (NOLOCK)" $null 20
                foreach ($ur in $uDt.Rows) {
                    $uid = Convert-DbStr $ur["uid"]
                    $un = Convert-DbStr $ur["uname"]
                    if ($uid -and $un) { $userNamesById[$uid] = $un }
                }
            } catch {}
        }
    }

    # 3. Sales Header + Details -> dailyItemSales, branch totals, cashiers, payments, price observations
    $dailyItemMap = @{}
    $dailyBranchMap = @{}
    $dailyCashierMap = @{}
    $cashierAggMap = @{}
    $paymentAggMap = @{}
    $salePriceObs = @{}
    $minOrderVal = $null; $maxOrderVal = $null

    $sh = $map["salesHeader"]
    $sd = $map["salesDetails"]

    if ($sh -and $sh["table"] -and $sh["columns"]["id"] -and $sh["columns"]["date"]) {
        $shTbl = Escape-SqlTable ([string]$sh["table"])
        $shId = Escape-SqlCol $sh["columns"]["id"]
        $shDate = Escape-SqlCol $sh["columns"]["date"]
        $shTotal = Escape-SqlCol $sh["columns"]["total"]
        $shCashId = Escape-SqlCol $sh["columns"]["cashierId"]
        $shCashName = Escape-SqlCol $sh["columns"]["cashierName"]
        $shPay = Escape-SqlCol $sh["columns"]["paymentType"]
        $shRet = Escape-SqlCol $sh["columns"]["isReturn"]

        $hCols = @("$shId AS invId", "CONVERT(VARCHAR(10), TRY_CAST($shDate AS DATETIME), 23) AS dstr")
        if ($shTotal) { $hCols += "ISNULL(TRY_CAST($shTotal AS FLOAT), 0) AS totalVal" } else { $hCols += "0 AS totalVal" }
        if ($shCashId) { $hCols += "CAST($shCashId AS NVARCHAR(64)) AS cashId" } else { $hCols += "'' AS cashId" }
        if ($shCashName) { $hCols += "CAST($shCashName AS NVARCHAR(200)) AS cashName" } else { $hCols += "'' AS cashName" }
        if ($shPay) { $hCols += "CAST($shPay AS NVARCHAR(120)) AS payType" } else { $hCols += "N'نقدي / كاش' AS payType" }
        $whereRet = if ($shRet) { "AND (TRY_CAST($shRet AS INT) IS NULL OR TRY_CAST($shRet AS INT) = 0)" } else { "" }

        $hSql = @"
SELECT $($hCols -join ", ")
FROM $shTbl WITH (NOLOCK)
WHERE TRY_CAST($shDate AS DATE) >= @startDate AND TRY_CAST($shDate AS DATE) <= @endDate
$whereRet
"@
        $hDt = Invoke-SqlQuery $connStr $hSql @{ "@startDate" = $startDt.Date; "@endDate" = $endDt.Date.AddDays(1) } 60

        $headerTotalsFromDetails = ($null -eq $shTotal)
        foreach ($hr in $hDt.Rows) {
            $dstr = Convert-DbStr $hr["dstr"]
            if (-not $dstr) { continue }
            $invVal = Convert-DbNum $hr["totalVal"]
            $cName = Convert-DbStr $hr["cashName"]
            if (-not $cName) {
                $cId = Convert-DbStr $hr["cashId"]
                if ($cId -and $userNamesById.ContainsKey($cId)) { $cName = $userNamesById[$cId] }
                elseif ($cId) { $cName = "كاشير #$cId" }
                else { $cName = "الصيدلية الرئيسية" }
            }
            $payName = Convert-DbStr $hr["payType"]
            if (-not $payName) { $payName = "نقدي / كاش" }

            if (-not $dailyBranchMap.ContainsKey($dstr)) {
                $dailyBranchMap[$dstr] = @{ date = $dstr; orders = 0; revenue = 0.0; minOrder = $null; maxOrder = $null }
            }
            $db = $dailyBranchMap[$dstr]
            $db["orders"] = [int]$db["orders"] + 1
            if (-not $headerTotalsFromDetails) {
                $db["revenue"] = [double]$db["revenue"] + $invVal
                if ($invVal -gt 0) {
                    if ($null -eq $db["minOrder"] -or $invVal -lt $db["minOrder"]) { $db["minOrder"] = $invVal }
                    if ($null -eq $db["maxOrder"] -or $invVal -gt $db["maxOrder"]) { $db["maxOrder"] = $invVal }
                    if ($null -eq $minOrderVal -or $invVal -lt $minOrderVal) { $minOrderVal = $invVal }
                    if ($null -eq $maxOrderVal -or $invVal -gt $maxOrderVal) { $maxOrderVal = $invVal }
                }
            }

            $dcKey = "$dstr|$cName"
            if (-not $dailyCashierMap.ContainsKey($dcKey)) {
                $dailyCashierMap[$dcKey] = @{ date = $dstr; cashier = $cName; orders = 0; revenue = 0.0 }
            }
            $dailyCashierMap[$dcKey]["orders"] = [int]$dailyCashierMap[$dcKey]["orders"] + 1
            $dailyCashierMap[$dcKey]["revenue"] = [double]$dailyCashierMap[$dcKey]["revenue"] + $invVal

            $isCash = ($payName -match 'cash|نقد|كاش|1')
            if (-not $paymentAggMap.ContainsKey($payName)) {
                $paymentAggMap[$payName] = @{ method = $payName; isCash = $isCash; count = 0; total = 0.0 }
            }
            $paymentAggMap[$payName]["count"] = [int]$paymentAggMap[$payName]["count"] + 1
            $paymentAggMap[$payName]["total"] = [double]$paymentAggMap[$payName]["total"] + $invVal
        }

        if ($sd -and $sd["table"] -and $sd["columns"]["invoiceId"] -and $sd["columns"]["itemId"] -and $sd["columns"]["qty"]) {
            $sdTbl = Escape-SqlTable ([string]$sd["table"])
            $sdInv = Escape-SqlCol $sd["columns"]["invoiceId"]
            $sdItem = Escape-SqlCol $sd["columns"]["itemId"]
            $sdQty = Escape-SqlCol $sd["columns"]["qty"]
            $sdPrice = Escape-SqlCol $sd["columns"]["unitPrice"]
            $sdCost = Escape-SqlCol $sd["columns"]["unitCost"]
            $sdLine = Escape-SqlCol $sd["columns"]["lineTotal"]

            $revExpr = if ($sdLine) { "ISNULL(TRY_CAST(d.$sdLine AS FLOAT), 0)" } elseif ($sdPrice) { "(ISNULL(TRY_CAST(d.$sdQty AS FLOAT),0) * ISNULL(TRY_CAST(d.$sdPrice AS FLOAT),0))" } else { "0" }
            $priceExpr = if ($sdPrice) { "ISNULL(TRY_CAST(d.$sdPrice AS FLOAT), 0)" } else { "0" }
            $costExpr = if ($sdCost) { "ISNULL(TRY_CAST(d.$sdCost AS FLOAT), 0)" } else { "0" }

            $sdSql = @"
SELECT
    d.$sdItem AS pid,
    CONVERT(VARCHAR(10), TRY_CAST(h.$shDate AS DATETIME), 23) AS dstr,
    SUM(ISNULL(TRY_CAST(d.$sdQty AS FLOAT), 0)) AS qty,
    SUM($revExpr) AS rev,
    SUM(ISNULL(TRY_CAST(d.$sdQty AS FLOAT), 0) * $costExpr) AS costSum,
    COUNT(*) AS txCount,
    AVG(NULLIF($priceExpr, 0)) AS avgUnitPrice
FROM $sdTbl d WITH (NOLOCK)
INNER JOIN $shTbl h WITH (NOLOCK) ON d.$sdInv = h.$shId
WHERE TRY_CAST(h.$shDate AS DATE) >= @startDate AND TRY_CAST(h.$shDate AS DATE) <= @endDate
$whereRet
GROUP BY d.$sdItem, CONVERT(VARCHAR(10), TRY_CAST(h.$shDate AS DATETIME), 23)
"@
            $sdDt = Invoke-SqlQuery $connStr $sdSql @{ "@startDate" = $startDt.Date; "@endDate" = $endDt.Date.AddDays(1) } 90
            foreach ($sr in $sdDt.Rows) {
                $pidKey = Convert-DbStr $sr["pid"]
                $dstr = Convert-DbStr $sr["dstr"]
                if (-not $pidKey -or -not $dstr -or -not $prodById.ContainsKey($pidKey)) { continue }
                $qty = Convert-DbNum $sr["qty"]
                $rev = Convert-DbNum $sr["rev"]
                $pObj = $prodById[$pidKey]
                if ($rev -le 0 -and $qty -gt 0 -and $pObj["salePrice"] -gt 0) {
                    $rev = $qty * [double]$pObj["salePrice"]
                }
                $cSum = Convert-DbNum $sr["costSum"]
                if ($cSum -le 0 -and $qty -gt 0 -and $pObj["costPrice"] -gt 0) {
                    $cSum = $qty * [double]$pObj["costPrice"]
                }
                $tx = [Math]::Max(1, [int](Convert-DbNum $sr["txCount"]))

                $key = "$pidKey|$dstr"
                $dailyItemMap[$key] = @{
                    p = $pObj["id"]
                    d = $dstr
                    q = [Math]::Round($qty, 3)
                    r = [Math]::Round($rev, 2)
                    c = [Math]::Round($cSum, 2)
                    n = $tx
                }
                if ($null -eq $pObj["lastSaleDate"] -or $dstr -gt $pObj["lastSaleDate"]) {
                    $pObj["lastSaleDate"] = $dstr
                }
                if ($headerTotalsFromDetails -and $dailyBranchMap.ContainsKey($dstr)) {
                    $dailyBranchMap[$dstr]["revenue"] = [double]$dailyBranchMap[$dstr]["revenue"] + $rev
                }

                $avgUP = Convert-DbNum $sr["avgUnitPrice"]
                if ($avgUP -le 0 -and $qty -gt 0 -and $rev -gt 0) { $avgUP = $rev / $qty }
                if ($avgUP -gt 0) {
                    if (-not $salePriceObs.ContainsKey($pidKey)) { $salePriceObs[$pidKey] = New-Object 'System.Collections.Generic.List[hashtable]' }
                    [void]$salePriceObs[$pidKey].Add(@{ d = $dstr; p = [Math]::Round($avgUP, 2) })
                }
            }

            # Last Sale Date backfill across full history for stocked unsold items
            try {
                $lsSql = @"
SELECT d.$sdItem AS pid, CONVERT(VARCHAR(10), MAX(TRY_CAST(h.$shDate AS DATETIME)), 23) AS lastSale
FROM $sdTbl d WITH (NOLOCK)
INNER JOIN $shTbl h WITH (NOLOCK) ON d.$sdInv = h.$shId
WHERE ISNULL(TRY_CAST(d.$sdQty AS FLOAT), 0) > 0 $whereRet
GROUP BY d.$sdItem
"@
                $lsDt = Invoke-SqlQuery $connStr $lsSql $null 60
                foreach ($lr in $lsDt.Rows) {
                    $pidKey = Convert-DbStr $lr["pid"]
                    $ls = Convert-DbDateStr $lr["lastSale"]
                    if ($pidKey -and $ls -and $prodById.ContainsKey($pidKey)) {
                        $curLs = $prodById[$pidKey]["lastSaleDate"]
                        if (-not $curLs -or $ls -gt $curLs) { $prodById[$pidKey]["lastSaleDate"] = $ls }
                    }
                }
            } catch {}
        }
    }

    # 4. Purchases Header + Details -> Receipt Dates & Cost/Price History
    $costPriceObs = @{}
    $ph = $map["purchasesHeader"]; $pd = $map["purchasesDetails"]
    if ($ph -and $ph["table"] -and $ph["columns"]["id"] -and $ph["columns"]["date"] -and $pd -and $pd["table"] -and $pd["columns"]["invoiceId"] -and $pd["columns"]["itemId"]) {
        $phTbl = Escape-SqlTable ([string]$ph["table"])
        $phId = Escape-SqlCol $ph["columns"]["id"]
        $phDate = Escape-SqlCol $ph["columns"]["date"]
        $phRet = Escape-SqlCol $ph["columns"]["isReturn"]
        $pdTbl = Escape-SqlTable ([string]$pd["table"])
        $pdInv = Escape-SqlCol $pd["columns"]["invoiceId"]
        $pdItem = Escape-SqlCol $pd["columns"]["itemId"]
        $pdQty = Escape-SqlCol $pd["columns"]["qty"]
        $pdCost = Escape-SqlCol $pd["columns"]["unitCost"]
        $pdSale = Escape-SqlCol $pd["columns"]["unitSalePrice"]

        $wherePRet = if ($phRet) { "AND (TRY_CAST(h.$phRet AS INT) IS NULL OR TRY_CAST(h.$phRet AS INT) = 0)" } else { "" }
        $qtyExpr = if ($pdQty) { "ISNULL(TRY_CAST(d.$pdQty AS FLOAT), 0)" } else { "0" }
        $costExpr = if ($pdCost) { "ISNULL(TRY_CAST(d.$pdCost AS FLOAT), 0)" } else { "0" }
        $saleExpr = if ($pdSale) { "ISNULL(TRY_CAST(d.$pdSale AS FLOAT), 0)" } else { "0" }

        try {
            $recSql = @"
SELECT
    d.$pdItem AS pid,
    CONVERT(VARCHAR(10), TRY_CAST(h.$phDate AS DATETIME), 23) AS dstr,
    $qtyExpr AS qty,
    $costExpr AS ucost,
    $saleExpr AS usale
FROM $pdTbl d WITH (NOLOCK)
INNER JOIN $phTbl h WITH (NOLOCK) ON d.$pdInv = h.$phId
WHERE TRY_CAST(h.$phDate AS DATE) >= @recStart $wherePRet
ORDER BY TRY_CAST(h.$phDate AS DATETIME) ASC
"@
            $recDt = Invoke-SqlQuery $connStr $recSql @{ "@recStart" = $receiptStartDt.Date } 90
            foreach ($rr in $recDt.Rows) {
                $pidKey = Convert-DbStr $rr["pid"]
                $dstr = Convert-DbStr $rr["dstr"]
                if (-not $pidKey -or -not $dstr -or -not $prodById.ContainsKey($pidKey)) { continue }
                $pObj = $prodById[$pidKey]
                $qVal = Convert-DbNum $rr["qty"]
                $ucVal = Convert-DbNum $rr["ucost"]
                $usVal = Convert-DbNum $rr["usale"]

                if ($null -eq $pObj["firstReceiptDate"] -or $dstr -lt $pObj["firstReceiptDate"]) { $pObj["firstReceiptDate"] = $dstr }
                if ($null -eq $pObj["lastReceiptDate"] -or $dstr -gt $pObj["lastReceiptDate"]) { $pObj["lastReceiptDate"] = $dstr }
                $pObj["receiptCount"] = [int]$pObj["receiptCount"] + 1
                if ($qVal -gt 0) { $pObj["totalReceivedQty"] = [Math]::Round(([double]$pObj["totalReceivedQty"] + $qVal), 3) }

                if ($ucVal -gt 0 -or $usVal -gt 0) {
                    if (-not $costPriceObs.ContainsKey($pidKey)) { $costPriceObs[$pidKey] = New-Object 'System.Collections.Generic.List[hashtable]' }
                    [void]$costPriceObs[$pidKey].Add(@{ d = $dstr; c = [Math]::Round($ucVal, 2); s = [Math]::Round($usVal, 2) })
                }
            }
        } catch {}
    }

    # 5. Build Price Changes Log (chronological cost + sale price movements)
    $priceChangesList = New-Object 'System.Collections.Generic.List[hashtable]'
    foreach ($pidKey in $prodById.Keys) {
        $pObj = $prodById[$pidKey]
        $curCost = [double]$pObj["costPrice"]
        $curSale = [double]$pObj["salePrice"]

        # Track cost transitions from purchase history
        if ($costPriceObs.ContainsKey($pidKey)) {
            $obs = $costPriceObs[$pidKey]
            $prevCost = $null
            $prevSale = $null
            foreach ($o in $obs) {
                $cVal = [double]$o["c"]
                $sVal = [double]$o["s"]
                $cChanged = ($prevCost -ne $null -and $cVal -gt 0 -and $prevCost -gt 0 -and [Math]::Abs($cVal - $prevCost) -gt 0.05 -and ([Math]::Abs($cVal - $prevCost) / $prevCost) -ge 0.008)
                $sChanged = ($prevSale -ne $null -and $sVal -gt 0 -and $prevSale -gt 0 -and [Math]::Abs($sVal - $prevSale) -gt 0.05 -and ([Math]::Abs($sVal - $prevSale) / $prevSale) -ge 0.008)

                if ($cChanged -or $sChanged) {
                    $cType = if ($cChanged -and $sChanged) { "both" } elseif ($cChanged) { "cost_price" } else { "sale_price" }
                    [void]$priceChangesList.Add(@{
                        productId = $pObj["id"]
                        productName = $pObj["name"]
                        code = $pObj["code"]
                        barcode = $pObj["barcode"]
                        category = $pObj["category"]
                        changeDate = $o["d"]
                        changeType = $cType
                        oldCostPrice = if ($cChanged) { $prevCost } else { $null }
                        newCostPrice = if ($cChanged) { $cVal } else { $null }
                        costChangePct = if ($cChanged -and $prevCost -gt 0) { [Math]::Round((($cVal - $prevCost) / $prevCost) * 100, 1) } else { $null }
                        oldSalePrice = if ($sChanged) { $prevSale } else { $null }
                        newSalePrice = if ($sChanged) { $sVal } else { $null }
                        saleChangePct = if ($sChanged -and $prevSale -gt 0) { [Math]::Round((($sVal - $prevSale) / $prevSale) * 100, 1) } else { $null }
                        currentSalePrice = $curSale
                        currentCostPrice = $curCost
                        currentStock = $pObj["onHand"]
                        source = "purchase_history"
                    })
                }
                if ($cVal -gt 0) { $prevCost = $cVal }
                if ($sVal -gt 0) { $prevSale = $sVal }
            }
        }

        # Track sale price transitions from daily POS sales averages
        if ($salePriceObs.ContainsKey($pidKey)) {
            $sObs = @($salePriceObs[$pidKey] | Sort-Object { $_["d"] })
            $prevPosSale = $null
            foreach ($so in $sObs) {
                $spVal = [double]$so["p"]
                if ($prevPosSale -ne $null -and $spVal -gt 0 -and $prevPosSale -gt 0 -and [Math]::Abs($spVal - $prevPosSale) -gt 0.25 -and ([Math]::Abs($spVal - $prevPosSale) / $prevPosSale) -ge 0.02) {
                    [void]$priceChangesList.Add(@{
                        productId = $pObj["id"]
                        productName = $pObj["name"]
                        code = $pObj["code"]
                        barcode = $pObj["barcode"]
                        category = $pObj["category"]
                        changeDate = $so["d"]
                        changeType = "sale_price"
                        oldSalePrice = $prevPosSale
                        newSalePrice = $spVal
                        saleChangePct = [Math]::Round((($spVal - $prevPosSale) / $prevPosSale) * 100, 1)
                        oldCostPrice = $null
                        newCostPrice = $null
                        costChangePct = $null
                        currentSalePrice = $curSale
                        currentCostPrice = $curCost
                        currentStock = $pObj["onHand"]
                        source = "sales_history"
                    })
                }
                if ($spVal -gt 0) { $prevPosSale = $spVal }
            }
        }
    }
    $sortedPriceChanges = @($priceChangesList | Sort-Object { $_["changeDate"] } -Descending | Select-Object -First 500)

    # 6. Finalize Summaries (Daily Branch, Cashiers, Payments)
    $dailyBranchOut = @()
    $totalRev = 0.0; $totalOrders = 0; $highestDay = $null; $lowestDay = $null
    foreach ($dKey in ($dailyBranchMap.Keys | Sort-Object)) {
        $db = $dailyBranchMap[$dKey]
        $ord = [int]$db["orders"]
        $rev = [Math]::Round([double]$db["revenue"], 2)
        $avgO = if ($ord -gt 0) { [Math]::Round($rev / $ord, 2) } else { 0.0 }
        $rowOut = @{
            date = $dKey
            orders = $ord
            revenue = $rev
            avgOrderValue = $avgO
            minOrder = if ($null -ne $db["minOrder"]) { [Math]::Round([double]$db["minOrder"], 2) } else { $null }
            maxOrder = if ($null -ne $db["maxOrder"]) { [Math]::Round([double]$db["maxOrder"], 2) } else { $null }
        }
        $dailyBranchOut += $rowOut
        $totalRev += $rev; $totalOrders += $ord
        if ($null -eq $highestDay -or $rev -gt $highestDay["revenue"]) {
            $highestDay = @{ date = $dKey; revenue = $rev; orders = $ord }
        }
        if ($rev -gt 0 -and ($null -eq $lowestDay -or $rev -lt $lowestDay["revenue"])) {
            $lowestDay = @{ date = $dKey; revenue = $rev; orders = $ord }
        }
    }

    $dailyCashierOut = @()
    foreach ($dcKey in ($dailyCashierMap.Keys | Sort-Object)) {
        $dc = $dailyCashierMap[$dcKey]
        $ord = [int]$dc["orders"]
        $rev = [Math]::Round([double]$dc["revenue"], 2)
        $dailyCashierOut += @{
            date = $dc["date"]; cashier = $dc["cashier"]; orders = $ord; revenue = $rev
            avgOrderValue = if ($ord -gt 0) { [Math]::Round($rev / $ord, 2) } else { 0.0 }
        }
        $cn = $dc["cashier"]
        if (-not $cashierAggMap.ContainsKey($cn)) {
            $cashierAggMap[$cn] = @{
                cashier = $cn; orders = 0; revenue = 0.0; activeDays = 0;
                highestDayDate = $null; highestDayRevenue = 0.0; lowestDayDate = $null; lowestDayRevenue = $null
            }
        }
        $ca = $cashierAggMap[$cn]
        $ca["orders"] = [int]$ca["orders"] + $ord
        $ca["revenue"] = [double]$ca["revenue"] + $rev
        $ca["activeDays"] = [int]$ca["activeDays"] + 1
        if ($rev -gt [double]$ca["highestDayRevenue"]) {
            $ca["highestDayRevenue"] = $rev; $ca["highestDayDate"] = $dc["date"]
        }
        if ($rev -gt 0 -and ($null -eq $ca["lowestDayRevenue"] -or $rev -lt [double]$ca["lowestDayRevenue"])) {
            $ca["lowestDayRevenue"] = $rev; $ca["lowestDayDate"] = $dc["date"]
        }
    }

    $cashierSummaryOut = @()
    foreach ($cn in $cashierAggMap.Keys) {
        $ca = $cashierAggMap[$cn]
        $rev = [Math]::Round([double]$ca["revenue"], 2)
        $ord = [int]$ca["orders"]
        $ad = [Math]::Max(1, [int]$ca["activeDays"])
        $cashierSummaryOut += @{
            cashier = $cn
            orders = $ord
            revenue = $rev
            sharePercent = if ($totalRev -gt 0) { [Math]::Round(($rev / $totalRev) * 100, 1) } else { 0.0 }
            avgOrderValue = if ($ord -gt 0) { [Math]::Round($rev / $ord, 2) } else { 0.0 }
            activeDays = $ad
            dailyAvg = [Math]::Round($rev / $ad, 2)
            highestDayDate = $ca["highestDayDate"]
            highestDayRevenue = [Math]::Round([double]$ca["highestDayRevenue"], 2)
            lowestDayDate = $ca["lowestDayDate"]
            lowestDayRevenue = if ($null -ne $ca["lowestDayRevenue"]) { [Math]::Round([double]$ca["lowestDayRevenue"], 2) } else { 0.0 }
        }
    }
    $cashierSummaryOut = @($cashierSummaryOut | Sort-Object { $_["revenue"] } -Descending)

    $cashTotal = 0.0; $nonCashTotal = 0.0
    $payOut = @()
    foreach ($pmKey in $paymentAggMap.Keys) {
        $pm = $paymentAggMap[$pmKey]
        $tot = [Math]::Round([double]$pm["total"], 2)
        if ($pm["isCash"]) { $cashTotal += $tot } else { $nonCashTotal += $tot }
        $payOut += @{
            method = $pm["method"]
            isCash = [bool]$pm["isCash"]
            count = [int]$pm["count"]
            total = $tot
            sharePercent = if ($totalRev -gt 0) { [Math]::Round(($tot / $totalRev) * 100, 1) } else { 0.0 }
        }
    }
    $payOut = @($payOut | Sort-Object { $_["total"] } -Descending)

    $dailyItemsOut = @($dailyItemMap.Values)
    $productsOut = @($productsList.ToArray())
    $branchName = if ($cfg["branchName"]) { [string]$cfg["branchName"] } else { "فرع E-Stock" }
    $currSym = if ($cfg["currencySymbol"]) { [string]$cfg["currencySymbol"] } else { "ر.س" }
    $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $activeSalesDays = [Math]::Max(1, $dailyBranchOut.Count)

    $snapshot = @{
        version = 1
        updatedAt = $nowMs
        syncedAt = $nowMs
        syncedAtIso = [DateTimeOffset]::UtcNow.ToString("o")
        sourceSystem = "estock"
        branchName = $branchName
        periodDays = $periodDays
        lookbackReceiptDays = $lookbackReceiptDays
        startDate = $startStr
        endDate = $endStr
        branch = @{ name = $branchName; configName = [string]$cfg["database"] }
        currencySymbol = $currSym
        productsCount = $productsOut.Count
        dailySalesCount = $dailyItemsOut.Count
        products = $productsOut
        dailyItemSales = $dailyItemsOut
        dailyBranchTotals = $dailyBranchOut
        cashierSales = $cashierSummaryOut
        dailyCashierSales = $dailyCashierOut
        paymentMethodTotals = $payOut
        salesSummary = @{
            totalOrders = $totalOrders
            totalRevenue = [Math]::Round($totalRev, 2)
            cashTotal = [Math]::Round($cashTotal, 2)
            nonCashTotal = [Math]::Round($nonCashTotal, 2)
            cashSharePercent = if (($cashTotal + $nonCashTotal) -gt 0) { [Math]::Round(($cashTotal / ($cashTotal + $nonCashTotal)) * 100, 1) } else { 0.0 }
            avgOrderValue = if ($totalOrders -gt 0) { [Math]::Round($totalRev / $totalOrders, 2) } else { 0.0 }
            activeSalesDays = $dailyBranchOut.Count
            dailyAvgRevenue = [Math]::Round($totalRev / $activeSalesDays, 2)
            highestDay = $highestDay
            lowestDay = $lowestDay
            minOrderValue = if ($null -ne $minOrderVal) { [Math]::Round([double]$minOrderVal, 2) } else { $null }
            maxOrderValue = if ($null -ne $maxOrderVal) { [Math]::Round([double]$maxOrderVal, 2) } else { $null }
            cashierCount = $cashierSummaryOut.Count
        }
        priceChanges = $sortedPriceChanges
    }

    [void](Persist-SnapshotFiles $snapshot)
    return $snapshot
}

function Get-EStockItemCard([int64]$productId, [string]$productName, [string]$barcode, [int]$daysBack = 180) {
    if (-not $script:bridgeConfig -or -not $script:schemaMap -or -not $script:schemaMap["items"]) {
        throw "E-Stock SQL Bridge is not configured yet."
    }
    $cfg = $script:bridgeConfig
    $map = $script:schemaMap
    $connStr = Build-ReadOnlyConnString $cfg

    $im = $map["items"]; $itTbl = Escape-SqlTable ([string]$im["table"]); $ic = $im["columns"]
    $cId = Escape-SqlCol $ic["id"]; $cName = Escape-SqlCol $ic["name"]
    $cCode = Escape-SqlCol $ic["code"]; $cBar = Escape-SqlCol $ic["barcode"]
    $cCat = Escape-SqlCol $ic["category"]; $cSaleP = Escape-SqlCol $ic["salePrice"]
    $cCostP = Escape-SqlCol $ic["costPrice"]; $cStock = Escape-SqlCol $ic["stock"]
    $cCreated = Escape-SqlCol $ic["createdDate"]

    $whereClause = ""
    $findParams = @{}
    if ($productId -gt 0) {
        $whereClause = "$cId = @pid"
        $findParams["@pid"] = $productId
    } elseif ($barcode -and $cBar) {
        $whereClause = "$cBar = @bar"
        $findParams["@bar"] = $barcode
    } elseif ($productName) {
        $whereClause = "$cName LIKE @pname"
        $findParams["@pname"] = "%$productName%"
    } else {
        throw "Provide productId, barcode, or productName."
    }

    $selCols = @("$cId AS pid", "$cName AS pname")
    if ($cCode) { $selCols += "$cCode AS pcode" } else { $selCols += "'' AS pcode" }
    if ($cBar) { $selCols += "$cBar AS pbarcode" } else { $selCols += "'' AS pbarcode" }
    if ($cCat) { $selCols += "CAST($cCat AS NVARCHAR(200)) AS pcat" } else { $selCols += "N'عام' AS pcat" }
    if ($cSaleP) { $selCols += "ISNULL(TRY_CAST($cSaleP AS FLOAT), 0) AS psale" } else { $selCols += "0 AS psale" }
    if ($cCostP) { $selCols += "ISNULL(TRY_CAST($cCostP AS FLOAT), 0) AS pcost" } else { $selCols += "0 AS pcost" }
    if ($cStock) { $selCols += "ISNULL(TRY_CAST($cStock AS FLOAT), 0) AS pstock" } else { $selCols += "0 AS pstock" }
    if ($cCreated) { $selCols += "$cCreated AS pcreated" } else { $selCols += "NULL AS pcreated" }

    $itDt = Invoke-SqlQuery $connStr "SELECT TOP 1 $($selCols -join ', ') FROM $itTbl WITH (NOLOCK) WHERE $whereClause" $findParams 20
    if ($itDt.Rows.Count -eq 0 -and $productId -gt 0 -and ($barcode -or $productName)) {
        $findParams = @{}
        if ($barcode -and $cBar) {
            $whereClause = "$cBar = @bar"
            $findParams["@bar"] = $barcode
        } elseif ($productName) {
            $whereClause = "$cName LIKE @pname"
            $findParams["@pname"] = "%$productName%"
        }
        $itDt = Invoke-SqlQuery $connStr "SELECT TOP 1 $($selCols -join ', ') FROM $itTbl WITH (NOLOCK) WHERE $whereClause" $findParams 20
    }
    if ($itDt.Rows.Count -eq 0) { throw "Item not found in E-Stock database." }
    $ir = $itDt.Rows[0]
    $pidRawVal = $ir["pid"]
    $pidNum = [int64]0
    if (-not [int64]::TryParse((Convert-DbStr $pidRawVal), [ref]$pidNum)) { $pidNum = $productId }
    $curStock = [Math]::Round((Convert-DbNum $ir["pstock"]), 3)

    # Check separate stock table
    $sm = $map["stock"]
    if ($sm -and $sm["table"] -and $sm["columns"]["itemId"] -and $sm["columns"]["qty"]) {
        $stTbl = Escape-SqlTable ([string]$sm["table"]); $stItem = Escape-SqlCol $sm["columns"]["itemId"]; $stQty = Escape-SqlCol $sm["columns"]["qty"]
        if ($stTbl -and $stItem -and $stQty) {
            try {
                $stDt = Invoke-SqlQuery $connStr "SELECT SUM(ISNULL(TRY_CAST($stQty AS FLOAT), 0)) AS qty FROM $stTbl WITH (NOLOCK) WHERE $stItem = @pid" @{ "@pid" = $pidRawVal } 15
                if ($stDt.Rows.Count -gt 0 -and -not ($stDt.Rows[0]["qty"] -is [DBNull])) {
                    $curStock = [Math]::Round((Convert-DbNum $stDt.Rows[0]["qty"]), 3)
                }
            } catch {}
        }
    }

    $cutoffDt = if ($daysBack -gt 0) { [DateTime]::Today.AddDays(-$daysBack) } else { [DateTime]::new(2000, 1, 1) }
    $rawEntries = New-Object 'System.Collections.Generic.List[hashtable]'

    # Sales entries
    $sh = $map["salesHeader"]; $sd = $map["salesDetails"]
    if ($sh -and $sd -and $sh["table"] -and $sd["table"] -and $sh["columns"]["id"] -and $sh["columns"]["date"] -and $sd["columns"]["invoiceId"] -and $sd["columns"]["itemId"] -and $sd["columns"]["qty"]) {
        $shTbl = Escape-SqlTable ([string]$sh["table"]); $shId = Escape-SqlCol $sh["columns"]["id"]; $shDate = Escape-SqlCol $sh["columns"]["date"]
        $shRet = Escape-SqlCol $sh["columns"]["isReturn"]
        $sdTbl = Escape-SqlTable ([string]$sd["table"]); $sdInv = Escape-SqlCol $sd["columns"]["invoiceId"]; $sdItem = Escape-SqlCol $sd["columns"]["itemId"]; $sdQty = Escape-SqlCol $sd["columns"]["qty"]
        $retSel = if ($shRet) { "ISNULL(TRY_CAST(h.$shRet AS INT), 0)" } else { "0" }

        $sSql = @"
SELECT
    h.$shId AS docId,
    CONVERT(VARCHAR(19), TRY_CAST(h.$shDate AS DATETIME), 120) AS dtStr,
    ISNULL(TRY_CAST(d.$sdQty AS FLOAT), 0) AS qty,
    $retSel AS isRet
FROM $sdTbl d WITH (NOLOCK)
INNER JOIN $shTbl h WITH (NOLOCK) ON d.$sdInv = h.$shId
WHERE d.$sdItem = @pid AND TRY_CAST(h.$shDate AS DATETIME) >= @cutoff
"@
        try {
            $sDt = Invoke-SqlQuery $connStr $sSql @{ "@pid" = $pidRawVal; "@cutoff" = $cutoffDt } 30
            foreach ($r in $sDt.Rows) {
                $q = Convert-DbNum $r["qty"]
                $isRet = ([int](Convert-DbNum $r["isRet"]) -ne 0) -or ($q -lt 0)
                $absQ = [Math]::Abs($q)
                if ($absQ -eq 0) { continue }
                $dtFull = Convert-DbStr $r["dtStr"]
                $dOnly = if ($dtFull.Length -ge 10) { $dtFull.Substring(0, 10) } else { "" }
                if (-not $dOnly) { continue }
                [void]$rawEntries.Add(@{
                    id = "sale-$(Convert-DbStr $r['docId'])-$($rawEntries.Count)"
                    date = $dOnly; dateTime = $dtFull
                    kind = if ($isRet) { "customer_return" } else { "sale_out" }
                    kindLabel = if ($isRet) { "مرتجع عميل" } else { "فاتورة مبيعات POS" }
                    reference = "#$(Convert-DbStr $r['docId'])"
                    counterparty = "عملاء الصيدلية"
                    qtyIn = if ($isRet) { [Math]::Round($absQ, 3) } else { 0 }
                    qtyOut = if ($isRet) { 0 } else { [Math]::Round($absQ, 3) }
                    balanceAfter = 0
                })
            }
        } catch {}
    }

    # Purchase entries
    $ph = $map["purchasesHeader"]; $pd = $map["purchasesDetails"]
    if ($ph -and $pd -and $ph["table"] -and $pd["table"] -and $ph["columns"]["id"] -and $ph["columns"]["date"] -and $pd["columns"]["invoiceId"] -and $pd["columns"]["itemId"] -and $pd["columns"]["qty"]) {
        $phTbl = Escape-SqlTable ([string]$ph["table"]); $phId = Escape-SqlCol $ph["columns"]["id"]; $phDate = Escape-SqlCol $ph["columns"]["date"]
        $phSupp = Escape-SqlCol $ph["columns"]["supplierName"]; $phRet = Escape-SqlCol $ph["columns"]["isReturn"]
        $pdTbl = Escape-SqlTable ([string]$pd["table"]); $pdInv = Escape-SqlCol $pd["columns"]["invoiceId"]; $pdItem = Escape-SqlCol $pd["columns"]["itemId"]; $pdQty = Escape-SqlCol $pd["columns"]["qty"]
        $suppSel = if ($phSupp) { "CAST(h.$phSupp AS NVARCHAR(200))" } else { "N'مورد'" }
        $retSel = if ($phRet) { "ISNULL(TRY_CAST(h.$phRet AS INT), 0)" } else { "0" }

        $pSql = @"
SELECT
    h.$phId AS docId,
    CONVERT(VARCHAR(19), TRY_CAST(h.$phDate AS DATETIME), 120) AS dtStr,
    ISNULL(TRY_CAST(d.$pdQty AS FLOAT), 0) AS qty,
    $suppSel AS suppName,
    $retSel AS isRet
FROM $pdTbl d WITH (NOLOCK)
INNER JOIN $phTbl h WITH (NOLOCK) ON d.$pdInv = h.$phId
WHERE d.$pdItem = @pid AND TRY_CAST(h.$phDate AS DATETIME) >= @cutoff
"@
        try {
            $pDt = Invoke-SqlQuery $connStr $pSql @{ "@pid" = $pidRawVal; "@cutoff" = $cutoffDt } 30
            foreach ($r in $pDt.Rows) {
                $q = Convert-DbNum $r["qty"]
                $isRet = ([int](Convert-DbNum $r["isRet"]) -ne 0) -or ($q -lt 0)
                $absQ = [Math]::Abs($q)
                if ($absQ -eq 0) { continue }
                $dtFull = Convert-DbStr $r["dtStr"]
                $dOnly = if ($dtFull.Length -ge 10) { $dtFull.Substring(0, 10) } else { "" }
                if (-not $dOnly) { continue }
                [void]$rawEntries.Add(@{
                    id = "purch-$(Convert-DbStr $r['docId'])-$($rawEntries.Count)"
                    date = $dOnly; dateTime = $dtFull
                    kind = if ($isRet) { "supplier_return" } else { "purchase_in" }
                    kindLabel = if ($isRet) { "مرتجع لمورد" } else { "توريد / فاتورة شراء" }
                    reference = "PO-#$(Convert-DbStr $r['docId'])"
                    counterparty = if (Convert-DbStr $r["suppName"]) { Convert-DbStr $r["suppName"] } else { "مورد" }
                    qtyIn = if ($isRet) { 0 } else { [Math]::Round($absQ, 3) }
                    qtyOut = if ($isRet) { [Math]::Round($absQ, 3) } else { 0 }
                    balanceAfter = 0
                })
            }
        } catch {}
    }

    # Transfer entries (if configured)
    $tm = $map["transfers"]
    if ($tm -and $tm["table"] -and $tm["columns"]["itemId"] -and $tm["columns"]["date"] -and $tm["columns"]["qty"]) {
        $tmTbl = Escape-SqlTable ([string]$tm["table"])
        $tmDate = Escape-SqlCol $tm["columns"]["date"]; $tmItem = Escape-SqlCol $tm["columns"]["itemId"]; $tmQty = Escape-SqlCol $tm["columns"]["qty"]
        $tmDir = Escape-SqlCol $tm["columns"]["direction"]; $tmRef = Escape-SqlCol $tm["columns"]["reference"]
        $dirSel = if ($tmDir) { "CAST($tmDir AS NVARCHAR(80))" } else { "N''" }
        $refSel = if ($tmRef) { "CAST($tmRef AS NVARCHAR(80))" } else { "N''" }
        $tSql = @"
SELECT
    CONVERT(VARCHAR(19), TRY_CAST($tmDate AS DATETIME), 120) AS dtStr,
    ISNULL(TRY_CAST($tmQty AS FLOAT), 0) AS qty,
    $dirSel AS dirText,
    $refSel AS refText
FROM $tmTbl WITH (NOLOCK)
WHERE $tmItem = @pid AND TRY_CAST($tmDate AS DATETIME) >= @cutoff
"@
        try {
            $tDt = Invoke-SqlQuery $connStr $tSql @{ "@pid" = $pidRawVal; "@cutoff" = $cutoffDt } 30
            foreach ($r in $tDt.Rows) {
                $q = Convert-DbNum $r["qty"]
                $dirStr = (Convert-DbStr $r["dirText"]).ToLowerInvariant()
                $isIn = ($q -gt 0 -and $dirStr -match 'in|rec|وارد|استلام') -or ($q -gt 0 -and $dirStr -eq "")
                if ($dirStr -match 'out|send|صادر|منصرف|تحويل لمخزن') { $isIn = $false }
                $absQ = [Math]::Abs($q)
                if ($absQ -eq 0) { continue }
                $dtFull = Convert-DbStr $r["dtStr"]
                $dOnly = if ($dtFull.Length -ge 10) { $dtFull.Substring(0, 10) } else { "" }
                if (-not $dOnly) { continue }
                [void]$rawEntries.Add(@{
                    id = "tr-$($rawEntries.Count)"
                    date = $dOnly; dateTime = $dtFull
                    kind = if ($isIn) { "transfer_in" } else { "transfer_out" }
                    kindLabel = if ($isIn) { "تحويل وارد للمخزن" } else { "تحويل صادر لمخزن آخر" }
                    reference = if (Convert-DbStr $r["refText"]) { Convert-DbStr $r["refText"] } else { "TRF" }
                    counterparty = "تحويل مخزني"
                    qtyIn = if ($isIn) { [Math]::Round($absQ, 3) } else { 0 }
                    qtyOut = if ($isIn) { 0 } else { [Math]::Round($absQ, 3) }
                    balanceAfter = 0
                })
            }
        } catch {}
    }

    $entriesAsc = @($rawEntries | Sort-Object { $_["dateTime"] })
    $running = $curStock
    for ($i = $entriesAsc.Count - 1; $i -ge 0; $i--) {
        $entriesAsc[$i]["balanceAfter"] = [Math]::Round($running, 3)
        $running = $running - [double]$entriesAsc[$i]["qtyIn"] + [double]$entriesAsc[$i]["qtyOut"]
    }
    $entriesDesc = @($entriesAsc | Sort-Object { $_["dateTime"] } -Descending)

    $totalIn = 0.0; $totalOut = 0.0; $tPurchIn = 0.0; $tTrIn = 0.0; $tCustRet = 0.0
    $tSaleOut = 0.0; $tTrOut = 0.0; $tSuppRet = 0.0
    $firstRec = $null; $lastRec = $null; $recCnt = 0
    $dailyMap = @{}

    foreach ($e in $entriesAsc) {
        $d = $e["date"]
        if (-not $dailyMap.ContainsKey($d)) {
            $dailyMap[$d] = @{ date = $d; qtyIn = 0.0; qtyOut = 0.0; purchaseIn = 0.0; transferIn = 0.0; salesOut = 0.0; transferOut = 0.0; otherOut = 0.0 }
        }
        $dp = $dailyMap[$d]
        $qi = [double]$e["qtyIn"]; $qo = [double]$e["qtyOut"]
        $totalIn += $qi; $totalOut += $qo
        $dp["qtyIn"] += $qi; $dp["qtyOut"] += $qo

        if ($e["kind"] -eq "purchase_in") {
            $tPurchIn += $qi; $dp["purchaseIn"] += $qi; $recCnt++
            if (-not $firstRec -or $d -lt $firstRec) { $firstRec = $d }
            if (-not $lastRec -or $d -gt $lastRec) { $lastRec = $d }
        } elseif ($e["kind"] -eq "transfer_in") {
            $tTrIn += $qi; $dp["transferIn"] += $qi
        } elseif ($e["kind"] -eq "customer_return") {
            $tCustRet += $qi
        } elseif ($e["kind"] -eq "sale_out") {
            $tSaleOut += $qo; $dp["salesOut"] += $qo
        } elseif ($e["kind"] -eq "transfer_out") {
            $tTrOut += $qo; $dp["transferOut"] += $qo
        } else {
            $tSuppRet += $qo; $dp["otherOut"] += $qo
        }
    }

    $activeOutDays = 0; $maxDayOut = 0.0; $maxDayDate = $null; $maxSales = 0.0; $maxSalesDate = $null
    $dailySeriesOut = @()
    foreach ($d in ($dailyMap.Keys | Sort-Object)) {
        $dp = $dailyMap[$d]
        if ($dp["qtyOut"] -gt 0) { $activeOutDays++ }
        if ($dp["qtyOut"] -gt $maxDayOut) { $maxDayOut = $dp["qtyOut"]; $maxDayDate = $d }
        if ($dp["salesOut"] -gt $maxSales) { $maxSales = $dp["salesOut"]; $maxSalesDate = $d }
        $dailySeriesOut += $dp
    }

    return @{
        productId = $pidNum
        productName = Convert-DbStr $ir["pname"]
        code = Convert-DbStr $ir["pcode"]
        barcode = Convert-DbStr $ir["pbarcode"]
        category = Convert-DbStr $ir["pcat"]
        branchName = if ($cfg["branchName"]) { [string]$cfg["branchName"] } else { "فرع E-Stock" }
        currentStock = $curStock
        salePrice = [Math]::Round((Convert-DbNum $ir["psale"]), 2)
        costPrice = [Math]::Round((Convert-DbNum $ir["pcost"]), 2)
        createdDate = Convert-DbDateStr $ir["pcreated"]
        daysBack = $daysBack
        totalIn = [Math]::Round($totalIn, 3)
        totalOut = [Math]::Round($totalOut, 3)
        totalPurchaseIn = [Math]::Round($tPurchIn, 3)
        totalTransferIn = [Math]::Round($tTrIn, 3)
        totalCustomerReturn = [Math]::Round($tCustRet, 3)
        totalSalesOut = [Math]::Round($tSaleOut, 3)
        totalTransferOut = [Math]::Round($tTrOut, 3)
        totalSupplierReturn = [Math]::Round($tSuppRet, 3)
        firstReceiptDate = $firstRec
        lastReceiptDate = $lastRec
        receiptCount = $recCnt
        activeOutDays = $activeOutDays
        maxSingleDayOut = [Math]::Round($maxDayOut, 3)
        maxSingleDayDate = $maxDayDate
        maxSingleDaySales = [Math]::Round($maxSales, 3)
        maxSingleDaySalesDate = $maxSalesDate
        entries = $entriesDesc
        dailySeries = $dailySeriesOut
        source = "estock_live"
    }
}

# -----------------------------------------------------------
# HTTP Listener + Helpers
# -----------------------------------------------------------
function Set-CorsHeaders($req, $res) {
    $origin = $req.Headers["Origin"]
    if ($origin) { $res.Headers["Access-Control-Allow-Origin"] = $origin } else { $res.Headers["Access-Control-Allow-Origin"] = "*" }
    $res.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    $res.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Access-Control-Request-Private-Network"
    $res.Headers["Access-Control-Allow-Private-Network"] = "true"
    $res.Headers["Cache-Control"] = "no-store"
}

function Send-RawJson($res, [string]$jsonText, [int]$statusCode = 200) {
    $bytes = $utf8NoBom.GetBytes($jsonText)
    $res.StatusCode = $statusCode
    $res.ContentType = "application/json; charset=utf-8"
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
    $res.Close()
}

function Send-ObjJson($res, $obj, [int]$statusCode = 200) {
    Send-RawJson $res (ConvertTo-DeepJson $obj) $statusCode
}

function Read-BodyText($req) {
    $sr = New-Object System.IO.StreamReader($req.InputStream, $utf8NoBom)
    try { return $sr.ReadToEnd().Trim() } finally { $sr.Close() }
}

$listener = New-Object System.Net.HttpListener
[void]$listener.Prefixes.Add("http://127.0.0.1:$listenPort/")
[void]$listener.Prefixes.Add("http://localhost:$listenPort/")
$listener.Start()

# System Tray Icon
$trayIcon = New-Object System.Windows.Forms.NotifyIcon
$trayIcon.Icon = [System.Drawing.SystemIcons]::Application
$trayIcon.Text = "E-Stock -> DataSolu SQL Bridge (Port $listenPort)"
$trayIcon.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miStatus = New-Object System.Windows.Forms.ToolStripMenuItem("E-Stock SQL Bridge (Port $listenPort - Read-Only)")
$miStatus.Enabled = $false
$miSync = New-Object System.Windows.Forms.ToolStripMenuItem("Sync E-Stock Now")
$miSync.add_Click({
    try {
        $snap = Invoke-EStockSync 0
        $trayIcon.ShowBalloonTip(3500, "E-Stock Synced", "Products: $($snap.productsCount) | Sales rows: $($snap.dailySalesCount)", [System.Windows.Forms.ToolTipIcon]::Info)
    } catch {
        $trayIcon.ShowBalloonTip(4000, "E-Stock Sync Error", $_.Exception.Message, [System.Windows.Forms.ToolTipIcon]::Error)
    }
})
$miGuide = New-Object System.Windows.Forms.ToolStripMenuItem("Open DataSolu Setup Guide")
$miGuide.add_Click({ try { Start-Process "https://data.ahesolu.com/?mode=guide" } catch {} })
$miData = New-Object System.Windows.Forms.ToolStripMenuItem("Open Data Folder")
$miData.add_Click({ try { Start-Process explorer.exe $DataDir } catch {} })
$miAutoStart = New-Object System.Windows.Forms.ToolStripMenuItem("Start with Windows")
$miAutoStart.Checked = (Test-BridgeAutoStartEnabled)
$miAutoStart.add_Click({
    if (Test-BridgeAutoStartEnabled) { Disable-BridgeAutoStart; $miAutoStart.Checked = $false }
    else { Enable-BridgeAutoStart $launcherVbs; $miAutoStart.Checked = $true }
})
$miExit = New-Object System.Windows.Forms.ToolStripMenuItem("Exit E-Stock Bridge")
$miExit.add_Click({
    $script:keepRunning = $false
    try { $listener.Stop() } catch {}
})
[void]$menu.Items.AddRange(@($miStatus, $miSync, $miGuide, $miData, $miAutoStart, (New-Object System.Windows.Forms.ToolStripSeparator), $miExit))
$trayIcon.ContextMenuStrip = $menu

function Handle-Request($ctx) {
    $req = $ctx.Request
    $res = $ctx.Response
    try {
        Set-CorsHeaders $req $res
        $method = $req.HttpMethod
        if ($method -eq "OPTIONS") {
            $res.StatusCode = 204; $res.ContentLength64 = 0; $res.Close(); return
        }
        $path = ([System.Uri]::UnescapeDataString($req.Url.AbsolutePath)).ToLowerInvariant()

        if ($path -eq "/api/ping" -and $method -eq "GET") {
            Send-ObjJson $res @{
                ok = $true
                serverId = $bridgeId
                version = $bridgeVersion
                unified = $true
                analyticsBridge = $true
                estockBridge = $true
                port = $listenPort
                pushToUnifiedServer = $pushToUnified
                dataDir = $DataDir
            }
            return
        }

        if ($path -eq "/api/estock/shutdown" -and $method -eq "POST") {
            Send-ObjJson $res @{ ok = $true }
            $script:keepRunning = $false
            try { $listener.Stop() } catch {}
            return
        }

        if ($path -eq "/api/estock/status" -and $method -eq "GET") {
            $safeCfg = $null
            if ($script:bridgeConfig) {
                $safeCfg = @{
                    server = $script:bridgeConfig["server"]
                    authMode = $script:bridgeConfig["authMode"]
                    username = $script:bridgeConfig["username"]
                    hasPassword = [bool]($script:bridgeConfig["password"])
                    database = $script:bridgeConfig["database"]
                    branchName = $script:bridgeConfig["branchName"]
                    periodDays = if ($script:bridgeConfig["periodDays"]) { [int]$script:bridgeConfig["periodDays"] } else { 90 }
                    autoSyncMinutes = if ($null -ne $script:bridgeConfig["autoSyncMinutes"]) { [int]$script:bridgeConfig["autoSyncMinutes"] } else { 15 }
                    currencySymbol = if ($script:bridgeConfig["currencySymbol"]) { $script:bridgeConfig["currencySymbol"] } else { "ر.س" }
                    schemaMap = $script:schemaMap
                }
            }
            $mappedSummary = @{}
            if ($script:schemaMap) {
                foreach ($rk in $script:schemaMap.Keys) {
                    $mObj = $script:schemaMap[$rk]
                    $mappedSummary[$rk] = if ($mObj -and $mObj["table"]) { [string]$mObj["table"] } else { $null }
                }
            }
            Send-ObjJson $res @{
                ok = $true
                version = $bridgeVersion
                port = $listenPort
                pushToUnifiedServer = $pushToUnified
                detectedInstances = @(Get-LocalSqlInstances)
                configured = [bool]($script:bridgeConfig -and $script:bridgeConfig["database"])
                config = $safeCfg
                mappedSummary = $mappedSummary
                lastSyncAt = $script:lastSyncAt
                lastSyncError = $script:lastSyncError
                lastProductsCount = $script:lastProductsCount
                lastDailySalesCount = $script:lastDailySalesCount
                lastPriceChangesCount = $script:lastPriceChangesCount
                autoSyncMinutes = if ($script:bridgeConfig -and $null -ne $script:bridgeConfig["autoSyncMinutes"]) { [int]$script:bridgeConfig["autoSyncMinutes"] } else { 15 }
            }
            return
        }

        if ($path -eq "/api/estock/discover" -and $method -eq "POST") {
            $body = Read-BodyText $req
            $p = if ($body) { ConvertFrom-DeepJson $body } else { @{} }
            if ($p["password"] -eq "__KEEP__" -and $script:bridgeConfig) { $p["password"] = $script:bridgeConfig["password"] }
            $resObj = Invoke-DiscoverDatabase $p
            Send-ObjJson $res $resObj 200
            return
        }

        if ($path -eq "/api/estock/config" -and $method -eq "POST") {
            $body = Read-BodyText $req
            if ([string]::IsNullOrWhiteSpace($body)) { Send-ObjJson $res @{ ok = $false; error = "Empty body" } 400; return }
            $p = ConvertFrom-DeepJson $body
            $prevPass = if ($script:bridgeConfig -and $script:bridgeConfig["password"]) { $script:bridgeConfig["password"] } else { "" }
            $newPass = if ($p["password"] -eq "__KEEP__" -or ([string]::IsNullOrEmpty($p["password"]) -and $p["authMode"] -eq "sql" -and $script:bridgeConfig -and $script:bridgeConfig["username"] -eq $p["username"])) { $prevPass } else { [string]$p["password"] }

            $cfgToSave = @{
                server = if ($p["server"]) { [string]$p["server"] } else { ".\SQLEXPRESS" }
                authMode = if ($p["authMode"]) { [string]$p["authMode"] } else { "windows" }
                username = [string]$p["username"]
                password = $newPass
                database = [string]$p["database"]
                branchName = if ($p["branchName"]) { [string]$p["branchName"] } else { "فرع E-Stock" }
                periodDays = if ($p["periodDays"]) { [int]$p["periodDays"] } else { 90 }
                autoSyncMinutes = if ($null -ne $p["autoSyncMinutes"]) { [int]$p["autoSyncMinutes"] } else { 15 }
                currencySymbol = if ($p["currencySymbol"]) { [string]$p["currencySymbol"] } else { "ر.س" }
            }
            $script:bridgeConfig = $cfgToSave
            [System.IO.File]::WriteAllText($configFile, (ConvertTo-DeepJson $cfgToSave), $utf8NoBom)

            if ($p["schemaMap"]) {
                $script:schemaMap = $p["schemaMap"]
                [System.IO.File]::WriteAllText($schemaMapFile, (ConvertTo-DeepJson $script:schemaMap), $utf8NoBom)
            }
            $script:nextAutoSyncUtc = [DateTime]::UtcNow.AddMinutes([Math]::Max(1, [int]$cfgToSave["autoSyncMinutes"]))
            Send-ObjJson $res @{ ok = $true } 200
            return
        }

        if ($path -eq "/api/estock/sync" -and $method -eq "POST") {
            $body = Read-BodyText $req
            $p = if ($body) { ConvertFrom-DeepJson $body } else { @{} }
            $pDays = if ($p -and $p["periodDays"]) { [int]$p["periodDays"] } else { 0 }
            $snap = Invoke-EStockSync $pDays
            Send-ObjJson $res @{
                ok = $true
                updatedAt = $snap.updatedAt
                productsCount = $snap.productsCount
                dailySalesCount = $snap.dailySalesCount
                priceChangesCount = $snap.priceChanges.Count
                snapshot = $snap
            } 200
            return
        }

        if ($path -eq "/api/estock/item-card" -and $method -eq "GET") {
            $pidStr = $req.QueryString["productId"]
            $pidVal = 0
            if ($pidStr) { try { $pidVal = [int64]$pidStr } catch {} }
            $pName = $req.QueryString["productName"]
            $bar = $req.QueryString["barcode"]
            $dBackStr = $req.QueryString["daysBack"]
            $dBack = if ($dBackStr) { try { [int]$dBackStr } catch { 180 } } else { 180 }
            $card = Get-EStockItemCard $pidVal $pName $bar $dBack
            Send-ObjJson $res @{ ok = $true; card = $card } 200
            return
        }

        if ($path -eq "/api/estock/schema-export" -and $method -eq "GET") {
            if (-not $script:bridgeConfig -or -not $script:bridgeConfig["database"]) {
                Send-ObjJson $res @{ ok = $false; error = "Not configured" } 400
                return
            }
            $disc = Invoke-DiscoverDatabase @{
                server = $script:bridgeConfig["server"]
                authMode = $script:bridgeConfig["authMode"]
                username = $script:bridgeConfig["username"]
                password = $script:bridgeConfig["password"]
                database = $script:bridgeConfig["database"]
            }
            $exportObj = @{
                exportedAt = [DateTimeOffset]::UtcNow.ToString("o")
                note = "Schema-only metadata export (table & column names only; zero sales, prices, or private rows)."
                serverType = "SQL Server (E-Stock)"
                databaseName = $disc.selectedDatabase
                tables = $disc.tables
                suggestedMap = $disc.suggestedMap
                activeMap = $script:schemaMap
            }
            $res.Headers["Content-Disposition"] = 'attachment; filename="estock_schema_only.json"'
            Send-ObjJson $res $exportObj 200
            return
        }

        if ($path -eq "/api/analytics/snapshot" -and $method -eq "GET") {
            if ($req.QueryString["meta"] -eq "1") {
                if (Test-Path $AnalyticsMetaFile) {
                    $metaRaw = [System.IO.File]::ReadAllText($AnalyticsMetaFile, $utf8NoBom).Trim()
                    if ($metaRaw.StartsWith("{")) {
                        Send-RawJson $res ("{`"ok`":true,`"exists`":true," + $metaRaw.Substring(1)) 200
                        return
                    }
                }
                Send-RawJson $res "{`"ok`":true,`"exists`":false,`"updatedAt`":0}" 200
                return
            }
            foreach ($cand in @($AnalyticsSnapshotFile, $AnalyticsSnapshotBackupFile)) {
                if (Test-Path $cand) {
                    $txt = [System.IO.File]::ReadAllText($cand, $utf8NoBom).Trim()
                    if ($txt.StartsWith("{") -and $txt.EndsWith("}")) {
                        Send-RawJson $res ("{`"ok`":true,`"exists`":true," + $txt.Substring(1)) 200
                        return
                    }
                }
            }
            Send-RawJson $res "{`"ok`":true,`"exists`":false,`"updatedAt`":0,`"snapshot`":null}" 200
            return
        }

        Send-ObjJson $res @{ ok = $false; error = "Not Found" } 404
    } catch {
        $script:lastSyncError = $_.Exception.Message
        try { Send-ObjJson $res @{ ok = $false; error = $_.Exception.Message } 500 } catch { try { $res.Close() } catch {} }
    }
}

$pending = $listener.GetContextAsync()
while ($script:keepRunning) {
    [System.Windows.Forms.Application]::DoEvents()
    $didWork = $false

    if ($pending -and $pending.IsCompleted) {
        $didWork = $true
        try {
            $ctx = $pending.GetAwaiter().GetResult()
            $pending = $listener.GetContextAsync()
            Handle-Request $ctx
        } catch {
            if (-not $listener.IsListening) { $pending = $null }
            else { try { $pending = $listener.GetContextAsync() } catch { $pending = $null } }
        }
    }

    if ($script:bridgeConfig -and $script:bridgeConfig["database"] -and [DateTime]::UtcNow -ge $script:nextAutoSyncUtc) {
        $mins = if ($null -ne $script:bridgeConfig["autoSyncMinutes"]) { [int]$script:bridgeConfig["autoSyncMinutes"] } else { 15 }
        if ($mins -gt 0) {
            $script:nextAutoSyncUtc = [DateTime]::UtcNow.AddMinutes($mins)
            try { [void](Invoke-EStockSync 0) } catch { $script:lastSyncError = $_.Exception.Message }
        } else {
            $script:nextAutoSyncUtc = [DateTime]::UtcNow.AddMinutes(30)
        }
    }

    if (-not $pending) { break }
    if (-not $didWork) { Start-Sleep -Milliseconds 25 }
}

try { $trayIcon.Visible = $false; $trayIcon.Dispose() } catch {}
try { if ($listener) { $listener.Close() } } catch {}
