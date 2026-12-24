package vn.ssitraining.pilot;

import android.app.*;
import android.app.job.*;
import android.content.*;
import org.json.JSONArray;
import org.json.JSONObject;

final class PhoneAlerts {
    static final String OPEN = "vn.ssitraining.pilot.OPEN_INBOX";
    static final String CHANNEL = "ssi-inbox";
    static final int JOB = 32022, MESSAGE = 32023, TEST = 32024;
    private static SharedPreferences store(Context c) {
        return c.getSharedPreferences("ssi-notifications",Context.MODE_PRIVATE);
    }
    static NotificationManager manager(Context c) { return c.getSystemService(NotificationManager.class); }
    static boolean allowed(Context c) {
        NotificationChannel channel = manager(c).getNotificationChannel(CHANNEL);
        return manager(c).areNotificationsEnabled() && (channel==null || channel.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    static String owner(Context c) { return store(c).getString("owner",""); }
    static boolean wanted(Context c,String uid) { return store(c).getBoolean("enabled-"+uid,false); }
    static boolean asked(Context c,String uid) { return store(c).contains("enabled-"+uid); }
    static synchronized void detach(Context c) {
        c.getSystemService(JobScheduler.class).cancel(JOB);
        manager(c).cancel(MESSAGE);
        manager(c).cancel(TEST);
        store(c).edit().remove("owner").remove("since").remove("active").commit();
    }
    static synchronized void configure(Context c,String uid,boolean enabled,long now) {
        detach(c);
        store(c).edit().putBoolean("enabled-"+uid,enabled).commit();
        if (enabled) bind(c,uid,now);
    }
    static synchronized void bind(Context c,String uid,long now) {
        if (!owner(c).isEmpty() && !owner(c).equals(uid)) detach(c);
        if (!wanted(c,uid) || !allowed(c)) {
            if (!owner(c).isEmpty()) detach(c);
            return;
        }
        SharedPreferences.Editor editor=store(c).edit();
        if (!owner(c).equals(uid)) editor.putString("owner",uid).putLong("since",now);
        editor.putLong("active",System.currentTimeMillis()).commit();
        JobScheduler jobs=c.getSystemService(JobScheduler.class);
        if(jobs.getPendingJob(JOB)==null) {
            int result=jobs.schedule(new JobInfo.Builder(JOB,new ComponentName(c,PhoneAlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L).setPersisted(true).build());
            if(result!=JobScheduler.RESULT_SUCCESS) { detach(c); throw new IllegalStateException("Scheduling unavailable"); }
        }
    }
    static synchronized String backgroundOwner(Context c) {
        if (!allowed(c) || System.currentTimeMillis()-store(c).getLong("active",0)>14L*86400000) {
            detach(c);
            return "";
        }
        return owner(c);
    }
    static synchronized void deliver(Context c,String uid,JSONArray items) throws Exception {
        if(uid.isEmpty() || !uid.equals(owner(c)) || !allowed(c)) return;
        long since=store(c).getLong("since",Long.MAX_VALUE), latest=since;
        int count=0;
        JSONObject newest=null;
        for(int i=0;i<items.length();i++) {
            JSONObject item=items.getJSONObject(i);
            long time=item.getLong("time");
            if(time<=since) continue;
            count++;
            if(time>latest){latest=time;newest=item;}
        }
        if(items.length()==0) manager(c).cancel(MESSAGE);
        if(newest==null) return;
        String title=newest.getString("title"), detail=newest.getString("detail");
        if(count>1) { detail=title+" · "+detail; title="Bạn có "+count+" thông báo mới"; }
        // Android may group the sample and the inbox alert behind a launcher-only summary.
        manager(c).cancel(TEST);
        show(c,MESSAGE,title,detail);
        store(c).edit().putLong("since",latest).commit();
    }
    static void show(Context c,int id,String title,String detail) {
        NotificationManager nm=manager(c);
        NotificationChannel channel=new NotificationChannel(CHANNEL,"Thông báo SSI Training",NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Tin mới trong hộp thông báo của bạn");
        nm.createNotificationChannel(channel);
        Intent open=new Intent(c,MainActivity.class).setAction(OPEN)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending=PendingIntent.getActivity(c,JOB,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification hidden=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_ssi_bell)
            .setContentTitle("SSI Training").setContentText("Có thông báo mới").build();
        Notification notification=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_ssi_bell)
            .setColor(0xffc8102e).setContentTitle(title).setContentText(detail)
            .setStyle(new Notification.BigTextStyle().bigText(detail)).setContentIntent(pending)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(hidden).setAutoCancel(true).build();
        nm.notify(id,notification);
    }
}
