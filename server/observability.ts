let failures=0,lastFailureAt:string|null=null;
export function recordApiFailure(){failures++;lastFailureAt=new Date().toISOString();}
export function instanceObservability(){return{scope:'current server instance only; resets on restart or serverless cold start',failures,lastFailureAt};}
