package com.noor.islam;

import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView wv = getBridge().getWebView();
        NoorBridge b = new NoorBridge(this);
        wv.addJavascriptInterface(new NoorBridge.Adhan(b), "AndroidAdhan");
        wv.addJavascriptInterface(new NoorBridge.Nat(b), "AndroidNative");
        // الجسور لا تظهر للصفحة إلا بعد تحميل جديد؛ بدون هذا تظن الصفحة أنها في متصفح
        // ولا تُسلّم الأذان والتذكيرات للنظام، فلا تعمل والتطبيق مغلق.
        wv.post(wv::reload);
        Channels.ensure(this);
        b.askPermissions();
        Scheduler.rescheduleAll(this);
    }
}
