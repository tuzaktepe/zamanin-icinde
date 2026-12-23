param(
  [string]$Source = (Join-Path $PSScriptRoot "..\assets\app-icon-master.png")
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$sourcePath = (Resolve-Path $Source).Path
$sourceImage = [System.Drawing.Image]::FromFile($sourcePath)

function Save-Icon {
  param(
    [int]$Size,
    [string]$Destination,
    [ValidateSet("square", "round", "foreground")][string]$Mode = "square"
  )

  $absoluteDestination = Join-Path $projectRoot $Destination
  $directory = Split-Path -Parent $absoluteDestination
  [System.IO.Directory]::CreateDirectory($directory) | Out-Null
  $bitmap = New-Object System.Drawing.Bitmap $Size, $Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality

    if ($Mode -eq "round") {
      $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
      try {
        $clip.AddEllipse(0, 0, $Size, $Size)
        $graphics.SetClip($clip)
        $graphics.DrawImage($sourceImage, 0, 0, $Size, $Size)
      } finally {
        $clip.Dispose()
      }
    } elseif ($Mode -eq "foreground") {
      # Adaptive-icon canvas is 108 units; keep the branded clock inside its safe zone.
      $contentSize = [int][Math]::Round($Size * 0.82)
      $offset = [int][Math]::Round(($Size - $contentSize) / 2)
      $graphics.DrawImage($sourceImage, $offset, $offset, $contentSize, $contentSize)
    } else {
      $graphics.DrawImage($sourceImage, 0, 0, $Size, $Size)
    }
    $bitmap.Save($absoluteDestination, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

try {
  $densities = @(
    @{ Name = "mdpi"; Legacy = 48; Foreground = 108 },
    @{ Name = "hdpi"; Legacy = 72; Foreground = 162 },
    @{ Name = "xhdpi"; Legacy = 96; Foreground = 216 },
    @{ Name = "xxhdpi"; Legacy = 144; Foreground = 324 },
    @{ Name = "xxxhdpi"; Legacy = 192; Foreground = 432 }
  )
  foreach ($density in $densities) {
    $folder = "android\app\src\main\res\mipmap-$($density.Name)"
    Save-Icon -Size $density.Legacy -Destination "$folder\ic_launcher.png"
    Save-Icon -Size $density.Legacy -Destination "$folder\ic_launcher_round.png" -Mode round
    Save-Icon -Size $density.Foreground -Destination "$folder\ic_launcher_foreground.png" -Mode foreground
  }

  Save-Icon -Size 64 -Destination "public\favicon.png"
  Save-Icon -Size 180 -Destination "public\apple-touch-icon.png"
  Save-Icon -Size 192 -Destination "public\icon-192.png"
  Save-Icon -Size 512 -Destination "public\icon-512.png"
} finally {
  $sourceImage.Dispose()
}

