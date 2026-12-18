// Anchored to a server response plus monotonic elapsed time. A user changing the
// wall clock cannot extend or prematurely finish the displayed attempt.
let anchor: {serverMs:number;monotonicMs:number}|null=null;
export function observeServerTime(iso:string|null,start:number,end=performance.now()) {
  const parsed=Date.parse(iso||'');
  if(Number.isFinite(parsed))anchor={serverMs:parsed+Math.max(0,end-start)/2,monotonicMs:end};
}
export function serverNow(monotonicMs=performance.now()) {
  return anchor?anchor.serverMs+Math.max(0,monotonicMs-anchor.monotonicMs):Date.now();
}
export function remainingSeconds(expiresAt:string,monotonicMs=performance.now()) {
  return Math.max(0,Math.ceil((Date.parse(expiresAt)-serverNow(monotonicMs))/1000));
}
