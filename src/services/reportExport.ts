import{Capacitor,registerPlugin}from'@capacitor/core';import{isNative}from'./native';
const reports=registerPlugin<{shareReport:(options:{filename:string;content:string})=>Promise<void>;printReport:()=>Promise<void>}>('SsiSession');
export async function exportReportCsv(content:string,filename:string){
 if(isNative()){await reports.shareReport({content,filename});return;}
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function printReport(){if(Capacitor.isNativePlatform()&&isNative())await reports.printReport();else window.print();}
