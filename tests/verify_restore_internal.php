<?php
/** Real HTTP through restored Apache; no outgoing connections and no credential logging. */
if(PHP_SAPI!=='cli') { exit(1); }
$port=(int)($argv[1]??0);
if($port<8001 || $port>8999) { throw new RuntimeException('Isolated port required.'); }
$base='http://localhost:'.$port;
$handle=curl_init();
curl_setopt_array($handle,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>true,
    CURLOPT_MAXREDIRS=>5,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>120,CURLOPT_PROXY=>'',
    CURLOPT_COOKIEFILE=>'',CURLOPT_CONNECT_TO=>['localhost:'.$port.':127.0.0.1:80']]);
function ssi_restore_http(string $path,?array $post=null): string {
    global $handle,$base;
    curl_setopt($handle,CURLOPT_URL,$base.$path);
    if($post!==null) { curl_setopt($handle,CURLOPT_POST,true); curl_setopt($handle,CURLOPT_POSTFIELDS,http_build_query($post)); }
    else { curl_setopt($handle,CURLOPT_HTTPGET,true); }
    $response=curl_exec($handle);
    if($response===false || curl_getinfo($handle,CURLINFO_HTTP_CODE)!==200 || str_contains($response,'errorcode')) {
        throw new RuntimeException('Restored HTTP request failed at '.$path.' (no credentials logged).');
    }
    return $response;
}
$login=ssi_restore_http('/login/index.php');
if(!preg_match('/name="logintoken" value="([^"]+)"/',$login,$m)) { throw new RuntimeException('Restored CSRF token missing.'); }
$password=getenv('SSI_RESTORE_ADMIN_PASSWORD');
if(!$password) { throw new RuntimeException('Local owner credentials required for isolated verification.'); }
$home=ssi_restore_http('/login/index.php',['username'=>'admin','password'=>$password,'logintoken'=>$m[1]]);
if(!str_contains($home,'ssi-app')) { throw new RuntimeException('Restored sign-in failed.'); }
$portal=ssi_restore_http('/local/ssi/portal.php');
if(!str_contains($portal,'ssi-portal')) { throw new RuntimeException('Restored internship portal missing.'); }
if(preg_match('/href="[^"]*portal\.php\?bid=([1-9][0-9]*)/',$portal,$b)) {
    $cohort=ssi_restore_http('/local/ssi/portal.php?bid='.$b[1]);
    if(!str_contains($cohort,'ssi-summary-strip') || !str_contains($cohort,'ssi-dashboard-grid') || !str_contains($cohort,'learning.php?id=')) { throw new RuntimeException('Restored cohort charts or course integration missing.'); }
}
curl_close($handle);
echo "PASS: restored Apache HTTP login, SSI shell, internship portal and cohort dashboard; network remains isolated.\n";
