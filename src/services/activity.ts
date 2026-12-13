const active=new Set<string>();let writes=0;let dirty=false;
export function setActivity(key:string,value:boolean){value?active.add(key):active.delete(key);}
export function trackWrite(delta:number){writes=Math.max(0,writes+delta);}
export function clearDirtyForm(){dirty=false;}
export function hasDirtyForm(){return dirty;}
export function canReload(){return !writes&&!dirty&&!active.size&&!document.querySelector('[role="dialog"]');}
if(typeof document!=='undefined'){
 document.addEventListener('input',event=>{const el=event.target;if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement){if(el.closest('main')&&!el.closest('[data-quiz-answer]')&&el.getAttribute('role')!=='searchbox'&&el.type!=='search')dirty=true;}});
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
}
