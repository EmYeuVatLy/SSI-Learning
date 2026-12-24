package vn.ssitraining.pilot;

import android.util.Base64;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import androidx.activity.result.ActivityResult;
import java.net.URI;
import java.nio.charset.StandardCharsets;

/** Fixed-origin API transport. Cookies never enter the WebView or JS response. */
@CapacitorPlugin(name="SsiSession")
public class SsiSessionPlugin extends Plugin {
    private static final String ORIGIN=SessionTransport.ORIGIN;
    static boolean validReportName(String name) {
        return name != null && (name.equals("SSI-Bang-diem.csv")
            || name.matches("SSI_Training_BaoCaoTongHop_\\d{4}-\\d{2}-\\d{2}(?:_\\d{4}-\\d{2}-\\d{2})?\\.csv")
            || name.matches("SSI-hieu-suat-[0-9a-zA-Z-]{1,100}\\.csv"));
    }
    static URI apiUri(String path) {
        if(path==null||!path.startsWith("/api/")||path.contains("..")||path.contains("\\")||path.toLowerCase().contains("%2f")||path.toLowerCase().contains("%5c"))throw new IllegalArgumentException("Invalid API path");
        URI uri=URI.create(ORIGIN+path);if(!"https".equals(uri.getScheme())||!"ssi-training.vercel.app".equals(uri.getHost())||!uri.getPath().startsWith("/api/"))throw new IllegalArgumentException("Invalid API origin");return uri;
    }
    @PluginMethod public void shareReport(PluginCall call) {
        String name=call.getString("filename"),content=call.getString("content");
        if(!validReportName(name)||content==null||content.length()>2*1024*1024){call.reject("Invalid report");return;}
        SessionTransport.QUEUE.execute(()->{try{
            new SessionTransport(getContext()).cleanupReports(false);java.io.File dir=new java.io.File(getContext().getCacheDir(),"private-previews");if(!dir.exists()&&!dir.mkdirs())throw new Exception();
            java.io.File file=new java.io.File(dir,name);if(!file.getCanonicalFile().getParentFile().equals(dir.getCanonicalFile()))throw new Exception();
            try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){out.write(content.getBytes(StandardCharsets.UTF_8));}
            android.net.Uri uri=androidx.core.content.FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
            android.content.Intent intent=new android.content.Intent(android.content.Intent.ACTION_SEND);intent.setType("text/csv");intent.putExtra(android.content.Intent.EXTRA_STREAM,uri);intent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.setClipData(android.content.ClipData.newRawUri("SSI Training report",uri));
            getActivity().runOnUiThread(()->{try{startActivityForResult(call,android.content.Intent.createChooser(intent,"Lưu / chia sẻ báo cáo SSI Training"),"reportShared");}catch(Exception e){call.reject("Report share unavailable");}});
        }catch(Exception e){call.reject("Report file unavailable");}});
    }
    @ActivityCallback private void reportShared(PluginCall call, ActivityResult result){if(call!=null)call.resolve();}
    @PluginMethod public void printReport(PluginCall call) {
        getActivity().runOnUiThread(()->{try{
            android.print.PrintManager manager=(android.print.PrintManager)getActivity().getSystemService(android.content.Context.PRINT_SERVICE);
            if(manager==null)throw new Exception();
            android.print.PrintDocumentAdapter delegate=getBridge().getWebView().createPrintDocumentAdapter("SSI Training");
            manager.print("SSI Training - Báo cáo",new android.print.PrintDocumentAdapter(){
                @Override public void onStart(){delegate.onStart();}
                @Override public void onLayout(android.print.PrintAttributes oldAttributes,android.print.PrintAttributes newAttributes,android.os.CancellationSignal signal,LayoutResultCallback callback,android.os.Bundle extras){delegate.onLayout(oldAttributes,newAttributes,signal,callback,extras);}
                @Override public void onWrite(android.print.PageRange[] pages,android.os.ParcelFileDescriptor destination,android.os.CancellationSignal signal,WriteResultCallback callback){delegate.onWrite(pages,destination,signal,callback);}
                @Override public void onFinish(){delegate.onFinish();call.resolve();}
            },new android.print.PrintAttributes.Builder().build());
        }catch(Exception e){call.reject("Printing unavailable");}});
    }
    static boolean validMultipartImport(String path,String method,String type,String encoded) {
        return path!=null&&path.matches("/api/courses/[a-fA-F0-9-]{36}/quizzes/import-preview")&&"POST".equals(method)
            &&type!=null&&type.matches("multipart/form-data; boundary=[a-zA-Z0-9-]{1,100}")
            &&encoded!=null&&encoded.length()>0&&encoded.length()<=2796204&&encoded.length()%4==0
            &&encoded.matches("[A-Za-z0-9+/]*={0,2}");
    }
    @PluginMethod
    public void request(PluginCall call) {
        String path=call.getString("path"),method=call.getString("method","GET"),body=call.getString("body"),encoded=call.getString("bodyBase64"),contentType=call.getString("contentType");
        final byte[] payload;
        try{apiUri(path);if(!java.util.Arrays.asList("GET","HEAD","POST","PUT","PATCH","DELETE").contains(method)||body!=null&&body.length()>2*1024*1024)throw new IllegalArgumentException();
            if(encoded!=null){if(body!=null||!validMultipartImport(path,method,contentType,encoded))throw new IllegalArgumentException();
                payload=Base64.decode(encoded,Base64.NO_WRAP);if(payload.length>2*1024*1024)throw new IllegalArgumentException();
            }else{if(contentType!=null)throw new IllegalArgumentException();payload=body==null?null:body.getBytes(StandardCharsets.UTF_8);}
        }
        catch(Exception invalid){call.reject("Invalid native request");return;}
        SessionTransport.QUEUE.execute(()->{
            try {
                call.resolve(new SessionTransport(getContext()).exchange(path,method,payload,encoded==null?null:contentType));
            }catch(Exception unavailable){
                String code=unavailable instanceof javax.net.ssl.SSLException?"TLS_TRUST":unavailable instanceof java.net.UnknownHostException?"NETWORK_DNS":unavailable instanceof java.net.SocketTimeoutException?"NETWORK_TIMEOUT":"NATIVE_"+unavailable.getClass().getSimpleName();
                call.reject("Native connection unavailable; check the saved operation on the server before retrying.",code);
            }
        });
    }
}
