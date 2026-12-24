#!/bin/bash
# Crea «Comisiones Roma.app»: un ícono que, al hacer doble clic, levanta la app
# (si no está corriendo) y la abre en su propia ventana de Chrome.
# Uso: npm run mac:app            → la deja en el Escritorio
#      npm run mac:app -- <carpeta> → la deja en otra carpeta
set -euo pipefail

PROYECTO="$(cd "$(dirname "$0")/../.." && pwd)"
DESTINO="${1:-$HOME/Desktop}"
APP="$DESTINO/Comisiones Roma.app"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Comisiones Roma</string>
  <key>CFBundleDisplayName</key><string>Comisiones Roma</string>
  <key>CFBundleIdentifier</key><string>local.romaapp.lanzador</string>
  <key>CFBundleVersion</key><string>1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>ComisionesRoma</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/ComisionesRoma" <<LANZADOR
#!/bin/bash
# Las apps abiertas desde Finder no heredan el PATH de la terminal.
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:\$PATH"
PROYECTO="$PROYECTO"
URL="http://localhost:5183"
REGISTRO="\$HOME/Library/Logs/ComisionesRoma.log"

responde() { curl -s -o /dev/null --max-time 1 "\$URL"; }

if ! responde; then
  cd "\$PROYECTO" || exit 1
  nohup npm run dev > "\$REGISTRO" 2>&1 < /dev/null &
  disown
  for _ in \$(seq 1 60); do responde && break; sleep 0.5; done
fi

if ! responde; then
  osascript -e 'display dialog "Comisiones Roma no pudo arrancar. El detalle está en Registros › ComisionesRoma.log." buttons {"Aceptar"} default button 1 with title "Comisiones Roma" with icon caution'
  exit 1
fi

if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="\$URL"
else
  open "\$URL"
fi
LANZADOR
chmod +x "$APP/Contents/MacOS/ComisionesRoma"

cp "$PROYECTO/design/icono/RomaApp.icns" "$APP/Contents/Resources/AppIcon.icns"

codesign --force --deep -s - "$APP" 2>/dev/null || true
touch "$APP"
echo "Listo: $APP"
