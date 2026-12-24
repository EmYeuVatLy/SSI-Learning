package vn.ssitraining.pilot;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class SsiMessagingService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        NativePush.display(this,message.getData());
    }
    @Override public void onNewToken(String token) {
        SessionTransport.QUEUE.execute(()->NativePush.rotate(this,token));
    }
}
