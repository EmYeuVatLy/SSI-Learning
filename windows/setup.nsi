Unicode True
ManifestDPIAware true
SetFont "Segoe UI" 9
!define MUI_TEXTCOLOR "192F4B"
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
Name "SSI Training"
OutFile "..\downloads\SSI-Training-1.0.2-win-x64.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\SSI Training"
SetCompressor /SOLID lzma
VIProductVersion "1.0.2.0"
VIAddVersionKey "ProductName" "SSI Training"
VIAddVersionKey "FileDescription" "Cài đặt SSI Training cho Windows"
VIAddVersionKey "FileVersion" "1.0.2"
VIAddVersionKey "LegalCopyright" "SSI Training"
!define MUI_ICON "ssi.ico"
!define MUI_UNICON "ssi.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\SSI Training.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Mở SSI Training"
!define MUI_WELCOMEPAGE_TITLE "Cài đặt SSI Training"
!define MUI_WELCOMEPAGE_TEXT "Dùng tài khoản SSI Learning hiện có để truy cập khóa học và quản trị trên Windows.$\r$\n$\r$\nCần kết nối mạng, .NET Framework 4.8 và Microsoft Edge WebView2 Runtime.$\r$\n$\r$\nĐóng SSI Training trước khi cập nhật."
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckBeforeInstall
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\SSITraining"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Ứng dụng cần Windows 10 hoặc 11 bản 64 bit."
    Abort
  ${EndIf}
FunctionEnd

; Check for locks from a previous version before replacing any files.
; GENERIC_WRITE, share read/write/delete, OPEN_EXISTING. No file is modified.
!macro CheckWritable FileName
  StrCpy $0 "$INSTDIR\${FileName}"
  ${If} ${FileExists} "$0"
    System::Call 'kernel32::CreateFileW(w r0, i 0x40000000, i 7, p 0, i 3, i 0, p 0) p.r1'
    ${If} $1 == -1
      Return
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r1)'
  ${EndIf}
!macroend

Function FindLockedFile
  !insertmacro CheckWritable "SSI Training.exe"
  !insertmacro CheckWritable "Microsoft.Web.WebView2.Core.dll"
  !insertmacro CheckWritable "Microsoft.Web.WebView2.WinForms.dll"
  !insertmacro CheckWritable "WebView2Loader.dll"
  !insertmacro CheckWritable "Uninstall.exe"
  StrCpy $0 ""
FunctionEnd

Function CheckBeforeInstall
  retry:
    Call FindLockedFile
    ${If} $0 != ""
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Chưa thể cập nhật tệp sau:$\r$\n$0$\r$\n$\r$\nHãy lưu công việc, đóng SSI Training rồi chọn Thử lại." IDRETRY retry
      Abort
    ${EndIf}
FunctionEnd

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "..\.cache\windows\app\SSI Training.exe"
  File "..\.cache\windows\app\Microsoft.Web.WebView2.Core.dll"
  File "..\.cache\windows\app\Microsoft.Web.WebView2.WinForms.dll"
  File "..\.cache\windows\app\WebView2Loader.dll"
  File "..\.cache\windows\deps\sdk\LICENSE.txt"
  File "..\.cache\windows\deps\sdk\NOTICE.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\SSI Training.lnk" "$INSTDIR\SSI Training.exe"
  CreateShortcut "$DESKTOP\SSI Training.lnk" "$INSTDIR\SSI Training.exe"
  WriteRegStr HKCU "${ARP}" "DisplayName" "SSI Training"
  WriteRegStr HKCU "${ARP}" "DisplayVersion" "1.0.2"
  WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\SSI Training.exe"
  WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${ARP}" "NoModify" 1
  WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\SSI Training.lnk"
  Delete "$DESKTOP\SSI Training.lnk"
  Delete "$INSTDIR\SSI Training.exe"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\NOTICE.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${ARP}"
SectionEnd
