const fs = require('fs');
const mf = 'android/app/src/main/AndroidManifest.xml';
let x = fs.readFileSync(mf, 'utf8');
const perms = ['INTERNET','ACCESS_NETWORK_STATE','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','CAMERA','POST_NOTIFICATIONS','ACCESS_FINE_LOCATION','ACCESS_COARSE_LOCATION','VIBRATE','WAKE_LOCK','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK','SCHEDULE_EXACT_ALARM','USE_EXACT_ALARM','RECEIVE_BOOT_COMPLETED','READ_EXTERNAL_STORAGE','WRITE_EXTERNAL_STORAGE'];
const add = perms.filter(p => !x.includes('android.permission.' + p + '"'))
  .map(p => p === 'READ_EXTERNAL_STORAGE' ? `    <uses-permission android:name="android.permission.${p}" android:maxSdkVersion="32" />` : p === 'WRITE_EXTERNAL_STORAGE' ? `    <uses-permission android:name="android.permission.${p}" android:maxSdkVersion="28" />` : `    <uses-permission android:name="android.permission.${p}" />`).join('\n');
x = x.replace('</manifest>', add + '\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n    <uses-feature android:name="android.hardware.sensor.compass" android:required="false" />\n</manifest>');
x = x.replace('<application', '<application android:usesCleartextTraffic="true" android:largeHeap="true"');
fs.writeFileSync(mf, x);
const vg = 'android/variables.gradle';
let v = fs.readFileSync(vg, 'utf8').replace(/minSdkVersion = \d+/, 'minSdkVersion = 29');
fs.writeFileSync(vg, v);
// ===== رقم الإصدار المعتمد (يظهر في معلومات التطبيق) =====
{
  const bg = 'android/app/build.gradle';
  let g = fs.readFileSync(bg, 'utf8');
  g = g.replace(/versionCode\s+\d+/, 'versionCode 100802').replace(/versionName\s+"[^"]*"/, 'versionName "10.8.2"');
  fs.writeFileSync(bg, g);
  if (!/versionName "10\.8\.2"/.test(g)) throw new Error('تعذّر ضبط رقم الإصدار في build.gradle');
  console.log('android version -> 10.8.2 (100802)');
}
console.log('android patched');

// ===== الطبقة الأصلية: الأذان والتذكيرات في الخلفية =====
{
  const path = require('path');
  const src = 'native/android', dst = 'android/app/src/main/java/com/noor/islam';
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  let m = fs.readFileSync(mf, 'utf8');
  if (!m.includes('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'))
    m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />\n</manifest>');
  if (!m.includes('.AlarmReceiver'))
    m = m.replace('</application>',
      '    <receiver android:name=".AlarmReceiver" android:exported="false" />\n' +
      '    <receiver android:name=".BootReceiver" android:exported="true"><intent-filter>' +
      '<action android:name="android.intent.action.BOOT_COMPLETED" />' +
      '<action android:name="android.intent.action.MY_PACKAGE_REPLACED" /></intent-filter></receiver>\n' +
      '    <service android:name=".AudioService" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n' +
      '</application>');
  fs.writeFileSync(mf, m);
  require('child_process').execSync('node scripts/extract-audio.js', { stdio: 'inherit' });
  if (fs.existsSync('native/raw/pre_reminder.mp3')) {
    fs.mkdirSync('android/app/src/main/res/raw', { recursive: true });
    fs.copyFileSync('native/raw/pre_reminder.mp3', 'android/app/src/main/res/raw/pre_reminder.mp3');
  }
  console.log('native adhan layer installed');
}
