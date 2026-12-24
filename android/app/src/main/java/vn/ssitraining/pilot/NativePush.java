package vn.ssitraining.pilot;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

final class NativePush {
    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("ssi-fcm",Context.MODE_PRIVATE);
    }
    static void restore(Context c) {
        String saved=prefs(c).getString("options",null);
        if(saved!=null)try{initialize(c,new JSONObject(saved));}catch(Exception ignored){}
    }
    private static void initialize(Context c,JSONObject options) throws Exception {
        FirebaseOptions cfg=new FirebaseOptions.Builder()
            .setProjectId(options.getString("projectId")).setGcmSenderId(options.getString("senderId"))
            .setApplicationId(options.getString("appId")).setApiKey(options.getString("apiKey")).build();
        if(FirebaseApp.getApps(c).isEmpty())FirebaseApp.initializeApp(c,cfg);
        if(!cfg.getApplicationId().equals(FirebaseApp.getInstance().getOptions().getApplicationId()))
            throw new IllegalStateException("Firebase application mismatch");
    }
    static synchronized void clear(Context c) {
        if(prefs(c).contains("binding")) {
            prefs(c).edit().remove("binding").remove("user").remove("token").commit();
            PhoneAlerts.manager(c).cancel(PhoneAlerts.MESSAGE);
            PhoneAlerts.manager(c).cancel(PhoneAlerts.TEST);
            try{FirebaseMessaging.getInstance().setAutoInitEnabled(false);}catch(Exception ignored){}
        }
    }
    static boolean active(Context c,String uid) {
        return !uid.isEmpty() && uid.equals(prefs(c).getString("user","")) && prefs(c).contains("binding");
    }
    // All registration changes use SessionTransport.QUEUE, shared with login and logout.
    static void enable(Context c,String uid,JSONObject options) throws Exception {
        if(!PhoneAlerts.allowed(c))throw new IllegalStateException("Permission required");
        initialize(c,options);
        String token=Tasks.await(FirebaseMessaging.getInstance().getToken(),35,TimeUnit.SECONDS);
        String binding=UUID.randomUUID().toString();
        register(c,uid,token,binding);
        prefs(c).edit().putString("options",options.toString()).putString("user",uid)
            .putString("binding",binding).putString("token",token).commit();
        FirebaseMessaging.getInstance().setAutoInitEnabled(true);
        PhoneAlerts.configure(c,uid,false,System.currentTimeMillis());
    }
    private static void register(Context c,String uid,String token,String binding) throws Exception {
        JSONObject payload=new JSONObject().put("userId",uid).put("token",token).put("binding",binding);
        JSObject r=new SessionTransport(c).exchange("/api/push/device/fcm","POST",
            payload.toString().getBytes(StandardCharsets.UTF_8),"application/json");
        if(r.getInt("status")!=200 || !new JSONObject(r.getString("body")).getBoolean("enabled"))
            throw new IllegalStateException("Registration failed");
    }
    static void rotate(Context c,String token) {
        SharedPreferences p=prefs(c);
        String uid=p.getString("user","");
        if(!active(c,uid)||token.equals(p.getString("token","")))return;
        try {
            register(c,uid,token,p.getString("binding",""));
            p.edit().putString("token",token).commit();
        } catch(Exception ignored) { /* Retry when the app returns to the foreground. */ }
    }
    static void refresh(Context c,String uid) {
        if(!active(c,uid))return;
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token->
                SessionTransport.QUEUE.execute(()->rotate(c,token)));
        } catch(Exception ignored){}
    }
    static synchronized void display(Context c,Map<String,String> data) {
        String binding=prefs(c).getString("binding","");
        if(binding.isEmpty()||!binding.equals(data.get("binding"))||!PhoneAlerts.allowed(c))return;
        boolean test="test".equals(data.get("tag"));
        if(!test)PhoneAlerts.manager(c).cancel(PhoneAlerts.TEST);
        PhoneAlerts.show(c,test?PhoneAlerts.TEST:PhoneAlerts.MESSAGE,"SSI Training",
            data.getOrDefault("body","Bạn có thông báo mới."));
    }
}
