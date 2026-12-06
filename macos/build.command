#!/bin/bash
# 用系统 swiftc 编一个 WKWebView 应用，临时签名后装到 /Applications。
set -euo pipefail
cd "$(dirname "$0")"
root="$(pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

python3 - "$work/icon-1024.png" <<'PY'
import struct, sys, zlib
path, size = sys.argv[1], 1024
rows = []
for y in range(size):
    row = bytearray([0])
    for x in range(size):
        nx, ny = (x + 0.5) / size, (y + 0.5) / size
        # 圆角方底。颜色是深蓝绿，不沿用别的产品的标志。
        inset = 0.08
        ax, ay = abs(nx - 0.5), abs(ny - 0.5)
        limit = 0.5 - inset
        radius = 0.16
        qx, qy = max(ax - (limit - radius), 0), max(ay - (limit - radius), 0)
        inside = (qx * qx + qy * qy) ** 0.5 <= radius and ax <= limit and ay <= limit
        if not inside:
            row += bytes((0, 0, 0, 0))
            continue
        # 中间一个六边形环，表示分子，不画文字商标。
        cx, cy = nx - 0.5, ny - 0.52
        hexes = [(0, 0), (0.16, 0), (-0.16, 0), (0.08, 0.14), (-0.08, 0.14), (0.08, -0.14), (-0.08, -0.14)]
        mark = False
        for hx, hy in hexes:
            if (cx - hx) ** 2 + (cy - hy) ** 2 < 0.018:
                mark = True
                break
        if mark:
            row += bytes((232, 244, 241, 255))
        else:
            row += bytes((14, 74, 82, 255))
    rows.append(row)
raw = b"".join(rows)

def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
open(path, "wb").write(png)
PY

iconset="$work/AppIcon.iconset"
mkdir -p "$iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$work/icon-1024.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$work/icon-1024.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$work/AppIcon.icns"

# 仓库在哪编进应用：就是这个脚本所在目录的上一级。
board="$(cd "$root/.." && pwd)"
printf 'let boardRoot = "%s"\n' "${board//\"/\\\"}" > "$work/BoardRoot.swift"

swiftc -O -parse-as-library -framework Cocoa -framework WebKit \
  -o "$work/AI4SBoard" "$root/Sources/main.swift" "$work/BoardRoot.swift"

app="/Applications/AI4S 看板.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$work/AI4SBoard" "$app/Contents/MacOS/AI4SBoard"
cp "$work/AppIcon.icns" "$app/Contents/Resources/AppIcon.icns"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh-Hans</string>
  <key>CFBundleExecutable</key>
  <string>AI4SBoard</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>local.ai4s.board</string>
  <key>CFBundleDisplayName</key>
  <string>AI4S 看板</string>
  <key>CFBundleName</key>
  <string>AI4S 看板</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
PLIST
codesign --force --sign - "$app"
echo "已安装 $app"
