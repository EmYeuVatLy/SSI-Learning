package vn.ssitraining.pilot;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SsiSessionPlugin.class);
        registerPlugin(PhoneAlertPlugin.class);
        super.onCreate(savedInstanceState);
        android.webkit.WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        EdgeToEdge.enable(this);
    }
}
