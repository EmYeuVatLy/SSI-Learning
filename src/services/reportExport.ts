import{Capacitor,registerPlugin}from'@capacitor/core';import{isNative}from'./native';import{setActivity}from'./activity';
const reports=registerPlugin<{shareReport:(options:{filename:string;content:string})=>Promise<void>;printReport:()=>Promise<void>}>('SsiSession');
let nativeExportActive=false;
export const isReportExportActive=()=>nativeExportActive;
function startNativeExport(){nativeExportActive=true;setActivity('report-export',true);return()=>{nativeExportActive=false;setActivity('report-export',false)};}
export async function exportReportCsv(content:string,filename:string){
 if(isNative()){const finish=startNativeExport();try{await reports.shareReport({content,filename})}finally{finish()}return;}
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function printReport(){if(Capacitor.isNativePlatform()&&isNative()){const finish=startNativeExport();try{await reports.printReport()}finally{finish()}}else window.print();}
