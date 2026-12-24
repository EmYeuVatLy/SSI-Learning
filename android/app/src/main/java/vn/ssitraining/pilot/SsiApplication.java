package vn.ssitraining.pilot;

import android.app.Application;

public final class SsiApplication extends Application {
    @Override public void onCreate() {
        super.onCreate();
        NativePush.restore(this);
    }
}
