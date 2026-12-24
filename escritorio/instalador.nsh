; Textos y páginas del instalador de Windows. Los colores y dibujos salen de scripts/build-icons.mjs.

; Sin este ajuste, Windows agranda el instalador y se ve borroso en pantallas al 125 % o 150 %.
ManifestDPIAware true
SetFont "Segoe UI" 9 ; la letra de Windows 10 y 11

!define MUI_ABORTWARNING
!define MUI_ABORTWARNING_TEXT "¿Quieres salir? Comisiones Roma no quedará instalada."

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Instalar Comisiones Roma"
  !define MUI_WELCOMEPAGE_TEXT "Carga las ventas de SIEERP, revisa las que tienen observaciones y obtén la liquidación de cada vendedor.$\r$\n$\r$\nTodo funciona en esta computadora, sin internet. Los datos no salen de ella.$\r$\n$\r$\nSi ya tenías una versión instalada, se actualiza y tus datos se conservan."
  !insertmacro MUI_PAGE_WELCOME
!macroend

; Una sola persona en su propia sesión: no se pregunta para quién ni pide permisos de administrador.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customFinishPage
  Function StartApp
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
  FunctionEnd
  !define MUI_FINISHPAGE_TITLE "Comisiones Roma está lista"
  !define MUI_FINISHPAGE_TEXT "La encuentras en el escritorio y en el menú Inicio."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Abrir Comisiones Roma"
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Desinstalar Comisiones Roma"
  !define MUI_WELCOMEPAGE_TEXT "Se quita el programa de esta computadora.$\r$\n$\r$\nTus datos se conservan: si la vuelves a instalar, aparecen como los dejaste."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
