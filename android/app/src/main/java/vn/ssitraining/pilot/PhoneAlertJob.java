package vn.ssitraining.pilot;

import android.app.job.JobParameters;
import android.app.job.JobService;
import com.getcapacitor.JSObject;
import org.json.JSONObject;

public final class PhoneAlertJob extends JobService {
    private volatile JobParameters running;
    @Override public boolean onStartJob(JobParameters params) {
        running=params;
        SessionTransport.QUEUE.execute(()->{
            try {
                if(running!=params) return;
                String user=PhoneAlerts.backgroundOwner(this);
                if(user.isEmpty()) return;
                JSObject response=new SessionTransport(this).exchange("/api/auth/phone-notifications","GET",null,null);
                if(running!=params || !user.equals(PhoneAlerts.owner(this))) return;
                int status=response.getInt("status");
                if(status==401 || status==403) { PhoneAlerts.detach(this); return; }
                if(status!=200) return;
                JSONObject feed=new JSONObject(response.getString("body"));
                if(!user.equals(feed.getString("userId"))) { PhoneAlerts.detach(this); return; }
                PhoneAlerts.deliver(this,user,feed.getJSONArray("items"));
            } catch(Exception unavailable) {
                // The next periodic check retries without advancing the delivery cursor.
            } finally {
                if(running==params) jobFinished(params,false);
            }
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) { running=null; return false; }
}
