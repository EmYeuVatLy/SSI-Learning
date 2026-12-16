const active=new Set<string>();const dirtyScopes=new Set<Element>();let writes=0;
export function setActivity(key:string,value:boolean){value?active.add(key):active.delete(key);}
export const isActivityActive=(key:string)=>active.has(key);
export function trackWrite(delta:number){writes=Math.max(0,writes+delta);}
export function markDirtyForm(scope:Element){dirtyScopes.add(scope);}
export function clearDirtyForm(scope?:Element){if(scope)dirtyScopes.delete(scope);else dirtyScopes.clear();}
export function hasDirtyForm(scope?:Element){return [...dirtyScopes].some(el=>el.isConnected&&(!scope||el===scope||scope.contains(el)));}
export function canReload(){return !writes&&!hasDirtyForm()&&!active.size&&!document.querySelector('[role="dialog"]');}
if(typeof document!=='undefined'){
 document.addEventListener('input',event=>{const el=event.target;if(el instanceof HTMLElement&&(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement||el.isContentEditable)){if(el.closest('main')&&!el.closest('[data-quiz-answer]')&&!el.closest('[data-report-filter]')&&el.getAttribute('role')!=='searchbox'&&el.getAttribute('type')!=='search'){const scope=el.closest('[role="dialog"]')||el.closest('main');if(scope)dirtyScopes.add(scope);}}});
 window.addEventListener('beforeunload',event=>{if(hasDirtyForm()){event.preventDefault();event.returnValue='';}});
}
