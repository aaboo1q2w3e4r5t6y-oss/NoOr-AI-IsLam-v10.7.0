package com.noor.islam;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;

/** قنوات الإشعارات الثلاث: تظهر مفعّلة في إعدادات التطبيق > الإشعارات. */
final class Channels {
    static final String ADHAN = "noor_adhan";
    static final String PRE = "noor_pre2";   // قناة جديدة صامتة (القديمة كانت تشغّل صوت الإشعار مع صوت التذكير)
    static final String SALAWAT = "noor_salawat";

    private Channels() {}

    static void ensure(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        make(nm, ADHAN, "الأذان", "إشعار وقت الأذان وتشغيل صوته", true);
        try { nm.deleteNotificationChannel("noor_pre"); } catch (Exception ignored) {}
        make(nm, PRE, "التذكير قبل الأذان", "تنبيه قبل موعد الأذان", true);
        make(nm, SALAWAT, "الصلاة على النبي ﷺ", "تذكير الصلاة على النبي في فترات منتظمة", true);
    }

    private static void make(NotificationManager nm, String id, String name, String desc, boolean silent) {
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription(desc);
        if (silent) ch.setSound(null, null); // الصوت يُشغَّل من خدمة الصوت نفسها
        nm.createNotificationChannel(ch);
    }

    static String forKind(String kind) {
        if ("adhan".equals(kind)) return ADHAN;
        if ("pre".equals(kind)) return PRE;
        return SALAWAT;
    }
}
