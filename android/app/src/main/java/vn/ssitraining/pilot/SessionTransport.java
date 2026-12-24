package vn.ssitraining.pilot;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import org.json.JSONObject;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.security.KeyStore;
import java.net.HttpURLConnection;
import java.net.HttpCookie;
import java.net.URI;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Foreground calls and background checks share a single ordered cookie rotation queue. */
final class SessionTransport {
    static final ExecutorService QUEUE = Executors.newSingleThreadExecutor();
    private final android.content.Context context;
    SessionTransport(android.content.Context context) { this.context=context.getApplicationContext(); }
    static final String ORIGIN="https://ssi-training.vercel.app";
    private static final String ALIAS="ssi-training-cookie-key-v1";
    private static final Set<String> NAMES=new java.util.HashSet<>(java.util.Arrays.asList("ssi_access","ssi_refresh","ssi_csrf"));
    private static boolean cleaned;
    private JSONObject cookies;

    private SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }
    private SharedPreferences prefs(){return context.getSharedPreferences("ssi-session-v1",0);}
    void cleanupReports(boolean logout) {
        java.io.File dir=new java.io.File(context.getCacheDir(),"private-previews");
        java.io.File[] files=dir.listFiles();if(files==null)return;
        for(java.io.File f:files)if(f.isFile()&&SsiSessionPlugin.validReportName(f.getName())&&(logout||System.currentTimeMillis()-f.lastModified()>86400000L))f.delete();
    }
    private void cleanupCaptures(boolean logout) throws Exception {
        java.io.File directory=context.getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES);
        cleanupReports(logout);if(directory==null)return;java.io.File[] files=directory.listFiles();if(files==null)return;
        for(java.io.File file:files)if(file.isFile()&&file.getCanonicalFile().getParentFile().equals(directory.getCanonicalFile())&&file.getName().startsWith("JPEG_")&&file.getName().endsWith(".jpg")&&(logout||System.currentTimeMillis()-file.lastModified()>86400000L))file.delete();
    }
    private void loadCookies() throws Exception {
        if(cookies!=null)return;if(!cleaned){cleanupCaptures(false);cleaned=true;}String stored=prefs().getString("sealed",null);cookies=new JSONObject();if(stored==null)return;
        try{
            byte[] bytes=Base64.decode(stored,Base64.NO_WRAP);if(bytes.length<29)throw new Exception();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,java.util.Arrays.copyOfRange(bytes,0,12)));
            cookies=new JSONObject(new String(cipher.doFinal(java.util.Arrays.copyOfRange(bytes,12,bytes.length)),StandardCharsets.UTF_8));
        }catch(Exception invalid){prefs().edit().remove("sealed").commit();cookies=new JSONObject();}
    }
    private void persist() throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] ciphertext=cipher.doFinal(cookies.toString().getBytes(StandardCharsets.UTF_8)),iv=cipher.getIV(),sealed=new byte[iv.length+ciphertext.length];
        System.arraycopy(iv,0,sealed,0,iv.length);System.arraycopy(ciphertext,0,sealed,iv.length,ciphertext.length);
        if(!prefs().edit().putString("sealed",Base64.encodeToString(sealed,Base64.NO_WRAP)).commit())throw new Exception("Storage unavailable");
    }
    private String value(String name,String requestPath) throws Exception {
        JSONObject cookie=cookies.optJSONObject(name);if(cookie==null)return "";
        if(cookie.optLong("expires",0)<=System.currentTimeMillis()){cookies.remove(name);return "";}
        String path=cookie.optString("path","/");
        if(!requestPath.equals(path)&&!requestPath.startsWith(path.endsWith("/")?path:path+"/"))return "";
        return cookie.optString("value","");
    }
    JSObject exchange(String path, String method, byte[] payload, String contentType) throws Exception {
        URI uri=SsiSessionPlugin.apiUri(path);
            HttpURLConnection connection=null;
            try{
                loadCookies();connection=(HttpURLConnection)uri.toURL().openConnection();connection.setRequestMethod(method);connection.setConnectTimeout(10000);connection.setReadTimeout(20000);connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Origin",ORIGIN);connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Content-Type",contentType==null?"application/json":contentType);
                StringBuilder cookieHeader=new StringBuilder();for(String name:NAMES){String val=value(name,uri.getPath());if(!val.isEmpty())cookieHeader.append(name).append("=").append(val).append("; ");}
                if(cookieHeader.length()>0)connection.setRequestProperty("Cookie",cookieHeader.toString());
                String csrf=value("ssi_csrf",uri.getPath());if(!csrf.isEmpty()&&!method.equals("GET")&&!method.equals("HEAD"))connection.setRequestProperty("x-csrf-token",csrf);
                if(payload!=null){connection.setDoOutput(true);connection.setFixedLengthStreamingMode(payload.length);try(java.io.OutputStream stream=connection.getOutputStream()){stream.write(payload);}}
                int status=connection.getResponseCode();JSObject headers=new JSObject();
                for(Map.Entry<String,List<String>> header:connection.getHeaderFields().entrySet()){
                    if(header.getKey()==null)continue;
                    if(header.getKey().equalsIgnoreCase("Set-Cookie")){
                        for(String raw:header.getValue())for(HttpCookie cookie:HttpCookie.parse(raw)){
                            if(!NAMES.contains(cookie.getName()))continue;
                            if(cookie.getDomain()!=null&&!cookie.getDomain().equalsIgnoreCase(uri.getHost()))continue;
                            if(cookie.getMaxAge()==0||cookie.getValue().isEmpty()){cookies.remove(cookie.getName());continue;}
                            JSONObject item=new JSONObject();item.put("value",cookie.getValue());item.put("path",cookie.getPath()==null?"/":cookie.getPath());item.put("expires",System.currentTimeMillis()+(cookie.getMaxAge()<0?86400:cookie.getMaxAge())*1000);cookies.put(cookie.getName(),item);
                        }
                    }else if(java.util.Arrays.asList("content-type","cache-control","x-server-time","x-request-id","server-timing").contains(header.getKey().toLowerCase()))headers.put(header.getKey().toLowerCase(),String.join(", ",header.getValue()));
                }
                persist();if(status==200&&uri.getPath().equals("/api/auth/logout"))cleanupCaptures(true);String result="";InputStream stream=status>=400?connection.getErrorStream():connection.getInputStream();
                if(stream!=null)try(InputStream input=stream;ByteArrayOutputStream buffer=new ByteArrayOutputStream()){
                    byte[] block=new byte[8192];int count;while((count=input.read(block))!=-1){if(buffer.size()+count>8*1024*1024)throw new Exception("Response too large");buffer.write(block,0,count);}result=buffer.toString(StandardCharsets.UTF_8.name());
                }
                JSObject response=new JSObject();response.put("status",status);response.put("headers",headers);response.put("body",result);response.put("hasSession",!value("ssi_access","/api/workspace").isEmpty()||!value("ssi_refresh","/api/auth/refresh").isEmpty());
                if ((status==200 && (uri.getPath().equals("/api/auth/logout") || uri.getPath().equals("/api/auth/login")))
                    || ((status==401 || status==403) && !response.getBoolean("hasSession"))) { PhoneAlerts.detach(context); NativePush.clear(context); }
                return response;
            } finally { if(connection!=null) connection.disconnect(); }
    }
}
