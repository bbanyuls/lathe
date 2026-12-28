; Keep the original per-user install location and skip the account picker.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !define MUI_WELCOMEPAGE_TITLE "Install Lathe"
  !define MUI_WELCOMEPAGE_TEXT "Ask questions about your data and check each step in R, SQL or Python.$\r$\n$\r$\nLathe will be installed for your Windows account. You can set up Python when you first open the app."
  ; The next page installs immediately because the account picker is skipped.
  Function LatheWelcomeShow
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW LatheWelcomeShow
  !insertmacro MUI_PAGE_WELCOME
!macroend
