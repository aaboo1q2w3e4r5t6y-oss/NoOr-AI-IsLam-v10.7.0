package com.noor.islam;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlarmManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/** الجسور التي تتوقعها صفحة التطبيق: window.AndroidAdhan و window.AndroidNative */
public class NoorBridge {
    private final Activity act;
    private final Context ctx;

    NoorBridge(Activity a) { act = a; ctx = a.getApplicationContext(); }

    /* ---------- AndroidAdhan ---------- */
    public static class Adhan {
        private final NoorBridge b;
        Adhan(NoorBridge b) { this.b = b; }

        @JavascriptInterface public void schedule(String json) { Scheduler.scheduleAdhan(b.ctx, json); }

        @JavascriptInterface public void stop() {
            Intent s = new Intent(b.ctx, AudioService.class).setAction("noor.STOP");
            try { b.ctx.startService(s); } catch (Exception ignored) {}
        }

        @JavascriptInterface public void test(String voice) { Scheduler.testAdhan(b.ctx, voice); }

        @JavascriptInterface public boolean saveVoice(String id, String base64) {
            if (id == null || !id.matches("custom_[0-9]+|say_(pre|now)_(fajr|dhuhr|asr|maghrib|isha)")) return false;
                if (base64 == null || base64.isEmpty()) { new File(b.ctx.getFilesDir(), id + ".mp3").delete(); return true; }
            try (FileOutputStream out = new FileOutputStream(new File(b.ctx.getFilesDir(), id + ".mp3"))) {
                out.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface public void download(String id, String name) {
            try {
                int res = b.ctx.getResources().getIdentifier(id, "raw", b.ctx.getPackageName());
                if (res == 0) return;
                InputStream in = b.ctx.getResources().openRawResource(res);
                OutputStream out;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(MediaStore.Downloads.MIME_TYPE, "audio/mpeg");
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri u = b.ctx.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    out = b.ctx.getContentResolver().openOutputStream(u);
                } else {
                    File dir = b.ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    out = new FileOutputStream(new File(dir, name));
                }
                byte[] buf = new byte[16384]; int r;
                while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
                out.close(); in.close();
                final String msg = "تم الحفظ في التنزيلات";
                b.act.runOnUiThread(() -> Toast.makeText(b.ctx, msg, Toast.LENGTH_SHORT).show());
            } catch (Exception e) {
                b.act.runOnUiThread(() -> Toast.makeText(b.ctx, "تعذّر الحفظ", Toast.LENGTH_SHORT).show());
            }
        }
    }

    /* ---------- AndroidNative ---------- */
    public static class Nat {
        private final NoorBridge b;
        Nat(NoorBridge b) { this.b = b; }

        @JavascriptInterface public void setReminderMinutes(int mins) { Scheduler.setSalawatMinutes(b.ctx, mins); }

        @JavascriptInterface public void setPreReminder(boolean on) {
            b.ctx.getSharedPreferences(Scheduler.PREFS, Context.MODE_PRIVATE).edit().putBoolean("pre_on", on).apply();
        }

        @JavascriptInterface public void setPreMinutes(int mins) {
            b.ctx.getSharedPreferences(Scheduler.PREFS, Context.MODE_PRIVATE).edit().putInt("pre_min", Math.max(1, Math.min(60, mins))).apply();
        }

        @JavascriptInterface public void updateWidget(String json) { /* لا يوجد ودجت */ }

        @JavascriptInterface public void requestAllPerms() { b.act.getSharedPreferences(Scheduler.PREFS, Context.MODE_PRIVATE).edit().putBoolean("asked_settings", false).apply(); b.act.runOnUiThread(b::askPermissions); }

        /* ===== حالة الصلاحيات (لمركز الصلاحيات) ===== */
        @JavascriptInterface public boolean hasNotificationPermission() {
            try { return NotificationManagerCompat.from(b.ctx).areNotificationsEnabled(); } catch (Exception e) { return true; }
        }
        @JavascriptInterface public boolean hasLocationPermission() {
            return ContextCompat.checkSelfPermission(b.ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(b.ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public boolean canScheduleExactAlarms() {
            if (Build.VERSION.SDK_INT < 31) return true;
            try { return ((AlarmManager) b.ctx.getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms(); } catch (Exception e) { return true; }
        }
        @JavascriptInterface public boolean isIgnoringBatteryOptimizations() {
            try { return ((PowerManager) b.ctx.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(b.ctx.getPackageName()); } catch (Exception e) { return true; }
        }
        @JavascriptInterface public boolean isBackgroundRestricted() {
            if (Build.VERSION.SDK_INT < 28) return false;
            try { return ((ActivityManager) b.ctx.getSystemService(Context.ACTIVITY_SERVICE)).isBackgroundRestricted(); } catch (Exception e) { return false; }
        }

        /* ===== طلب الصلاحيات ===== */
        @JavascriptInterface public void requestNotificationPermission() {
            b.act.runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(b.act, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                        ActivityCompat.requestPermissions(b.act, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 78);
                    else if (!hasNotificationPermission()) b.openSettings(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, b.act.getPackageName()));
                } catch (Exception ignored) {}
            });
        }
        @JavascriptInterface public void requestLocationPermission() {
            b.act.runOnUiThread(() -> { try {
                if (!hasLocationPermission()) ActivityCompat.requestPermissions(b.act, new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 79);
            } catch (Exception ignored) {} });
        }
        @JavascriptInterface public void requestExactAlarmPermission() {
            if (Build.VERSION.SDK_INT >= 31) b.openSettings(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).setData(Uri.parse("package:" + b.act.getPackageName())));
        }
        @JavascriptInterface public void requestIgnoreBatteryOptimizations() {
            b.openSettings(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).setData(Uri.parse("package:" + b.act.getPackageName())));
        }
        @JavascriptInterface public void openAppSettings() {
            b.openSettings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(Uri.parse("package:" + b.act.getPackageName())));
        }
        @JavascriptInterface public void testSalawat() { Scheduler.testSalawat(b.ctx); }
        /** شاشة «التشغيل التلقائي» عند الشركات التي تمنع التطبيقات المغلقة من العمل (شاومي، أوبو، فيفو، هواوي...). */
        @JavascriptInterface public boolean hasAutoStartScreen() { return b.autoStartIntent() != null; }
        @JavascriptInterface public void openAutoStart() {
            Intent i = b.autoStartIntent();
            if (i != null) b.openSettings(i);
            else openAppSettings();
        }
    }

    Intent autoStartIntent() {
        String[][] c = {
            {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"com.letv.android.letvsafe", "com.letv.android.letvsafe.AutobootManageActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
            {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
            {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
            {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
            {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"com.asus.mobilemanager", "com.asus.mobilemanager.entry.FunctionActivity"},
            {"com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"}
        };
        PackageManager pm = ctx.getPackageManager();
        for (String[] x : c) {
            Intent i = new Intent().setComponent(new android.content.ComponentName(x[0], x[1]));
            try { if (pm.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY) != null) return i; } catch (Exception ignored) {}
        }
        return null;
    }

    void openSettings(Intent i) {
        act.runOnUiThread(() -> { try { act.startActivity(i); } catch (Exception e) {
            try { act.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(Uri.parse("package:" + act.getPackageName()))); } catch (Exception ignored) {} } });
    }

    void askPermissions() {
        try {
            java.util.ArrayList<String> need = new java.util.ArrayList<>();
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(act, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                need.add(Manifest.permission.POST_NOTIFICATIONS);
            if (ContextCompat.checkSelfPermission(act, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
                need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            if (!need.isEmpty()) ActivityCompat.requestPermissions(act, need.toArray(new String[0]), 77);
            // شاشات الإعدادات (المنبه الدقيق + البطارية) تُفتح تلقائياً أول تشغيل فقط، وبعدها من مركز الصلاحيات
            android.content.SharedPreferences sp = act.getSharedPreferences(Scheduler.PREFS, Context.MODE_PRIVATE);
            if (sp.getBoolean("asked_settings", false)) return;
            sp.edit().putBoolean("asked_settings", true).apply();
            if (Build.VERSION.SDK_INT >= 31) {
                android.app.AlarmManager am = (android.app.AlarmManager) act.getSystemService(Context.ALARM_SERVICE);
                if (!am.canScheduleExactAlarms()) {
                    try { act.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).setData(Uri.parse("package:" + act.getPackageName()))); } catch (Exception ignored) {}
                }
            }
            PowerManager pm = (PowerManager) act.getSystemService(Context.POWER_SERVICE);
            if (!pm.isIgnoringBatteryOptimizations(act.getPackageName())) {
                try { act.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).setData(Uri.parse("package:" + act.getPackageName()))); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }
}
