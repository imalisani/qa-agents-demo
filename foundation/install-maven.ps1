param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$version = '3.9.13'
$archive = "apache-maven-$version-bin.zip"
$base = "https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$version"
$target = Join-Path $Destination "apache-maven-$version"
if (Test-Path -LiteralPath $target) { throw "Maven destination already exists: $target" }
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$zip = Join-Path $Destination $archive
Invoke-WebRequest -Uri "$base/$archive" -OutFile $zip
$expected = (Invoke-WebRequest -Uri "$base/$archive.sha512").Content.Trim().Split(' ')[0]
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA512).Hash -ne $expected) {
    throw 'Maven archive failed SHA-512 verification'
}
Expand-Archive -LiteralPath $zip -DestinationPath $Destination
Join-Path $target 'bin'
