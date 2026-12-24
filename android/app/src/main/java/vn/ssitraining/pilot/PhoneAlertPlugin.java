package vn.ssitraining.pilot;

import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;

@CapacitorPlugin(name="PhoneAlerts", permissions={
    @Permission(alias="alerts",strings={android.Manifest.permission.POST_NOTIFICATIONS})
})
public class PhoneAlertPlugin extends Plugin {
    @Override public void load() { handleOnNewIntent(getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent intent) {
        if (intent!=null && PhoneAlerts.OPEN.equals(intent.getAction())) {
            intent.setAction(Intent.ACTION_MAIN);
            notifyListeners("openInbox",new JSObject(),true);
        }
    }
    @PluginMethod public void sync(PluginCall call) { process(call,"sync"); }
    @PluginMethod public void disable(PluginCall call) { process(call,"disable"); }
    @PluginMethod public void test(PluginCall call) { process(call,"test"); }
    @PluginMethod public void enable(PluginCall call) {
        if(Build.VERSION.SDK_INT>=33 && getPermissionState("alerts")!=PermissionState.GRANTED) {
            requestPermissionForAlias("alerts",call,"afterPermission");
        } else process(call,"enable");
    }
    @PermissionCallback private void afterPermission(PluginCall call) { process(call,"enable"); }
    @PluginMethod public void settings(PluginCall call) {
        try {
            Intent target=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());
            getActivity().startActivity(target);
            call.resolve();
        } catch(Exception e) { call.reject("Notification settings unavailable"); }
    }
    private void process(PluginCall call,String action) {
        SessionTransport.QUEUE.execute(()->{
            try {
                String user=call.getString("userId","");
                java.util.UUID.fromString(user);
                long now=call.getData().optLong("now",System.currentTimeMillis());
                if(now<=0) now=System.currentTimeMillis();
                if("enable".equals(action)||"disable".equals(action)) {
                    PhoneAlerts.configure(getContext(),user,"enable".equals(action),now);
                } else if("sync".equals(action)) {
                    PhoneAlerts.bind(getContext(),user,now);
                    JSONArray items=call.getData().optJSONArray("items");
                    if(items!=null) PhoneAlerts.deliver(getContext(),user,items);
                } else if("test".equals(action)) {
                    if(!user.equals(PhoneAlerts.owner(getContext())) || !PhoneAlerts.allowed(getContext())) {
                        call.reject("Notification permission required"); return;
                    }
                    PhoneAlerts.show(getContext(),PhoneAlerts.TEST,"Thông báo thử","Điện thoại đã nhận được thông báo từ SSI Training. Chạm để mở hộp thông báo.");
                }
                JSObject result=new JSObject();
                result.put("asked",PhoneAlerts.asked(getContext(),user));
                result.put("enabled",PhoneAlerts.wanted(getContext(),user));
                result.put("allowed",PhoneAlerts.allowed(getContext()));
                call.resolve(result);
            } catch(Exception err) { call.reject("Notifications unavailable",err.getClass().getSimpleName()); }
        });
    }
}
