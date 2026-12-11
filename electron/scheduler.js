// نور الإسلام — تشغيل الأذان والتذكيرات والتطبيق مقفول تماماً على الكمبيوتر.
// الفكرة: نسجّل الموعد القادم في مُجدوِل نظام التشغيل نفسه
// (ويندوز: Task Scheduler — ماك: launchd — لينكس: systemd)، فيشغّل النظامُ التطبيقَ
// في الموعد بالأمر --fire، فيؤذن/يذكّر ثم يجدول الموعد التالي ويقفل نفسه.
const { app, BrowserWindow, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const IS_WIN = process.platform === 'win32', IS_MAC = process.platform === 'darwin', IS_LINUX = process.platform === 'linux';
const dataDir = () => app.getPath('userData');
const soundsDir = () => path.join(dataDir(), 'sounds');
const statePath = () => path.join(dataDir(), 'schedule.json');
const log = (...a) => { try { fs.appendFileSync(path.join(dataDir(), 'scheduler.log'), new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch (e) {} };

function readState() { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return { adhan: [], pre: { on: false, min: 10 }, salMin: 0, fired: [] }; } }
function writeState(s) { try { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(statePath(), JSON.stringify(s)); } catch (e) { log('state write', e.message); } }

// المسار الذي يشغّله النظام (النسخة المحمولة وAppImage لهما مسار خاص)
function exePath() { return process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE || process.execPath; }
function exeArgs(fire) { const a = []; if (!app.isPackaged) a.push(path.resolve(__dirname, '..')); a.push('--fire=' + fire); return a; }

/* ---------- الأصوات: تُستخرج مرة واحدة من الصفحة إلى ملفات ---------- */
let htmlCache = null;
function grab(name) {
  if (!htmlCache) htmlCache = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
  const key = 'window.' + name + '=';
  const i = htmlCache.indexOf(key); if (i < 0) return {};
  const s = i + key.length, e = htmlCache.indexOf('};', s) + 1;
  try { return JSON.parse(htmlCache.slice(s, e)); } catch (err) { return {}; }
}
function ensureSound(id) {
  const f = path.join(soundsDir(), id + '.mp3');
  if (fs.existsSync(f)) return f;
  try {
    fs.mkdirSync(soundsDir(), { recursive: true });
    const b64 = id === 'salawat' ? grab('NOOR_SND').n : grab('ADHAN_AUDIO')[id];
    if (!b64) return null;
    fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    return f;
  } catch (e) { log('sound', id, e.message); return null; }
}
function soundFor(id) { return ensureSound(id) || ensureSound('refaat'); }

/* ---------- مُجدوِل نظام التشغيل ---------- */
const pad = n => String(n).padStart(2, '0');
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const quoteArg = s => /[\s"]/.test(s) ? '"' + s.replace(/"/g, '\\"') + '"' : s;

function winTask(name, at, everyMin, fire) {
  const tn = 'NoorIslam\\' + name;
  if (!at) { try { execFileSync('schtasks', ['/Delete', '/TN', tn, '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) {} return; }
  const d = new Date(at);
  const start = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const rep = everyMin ? `<Repetition><Interval>PT${everyMin}M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>` : '';
  const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>نور الإسلام — ${xmlEsc(name)}</Description></RegistrationInfo>
  <Triggers><TimeTrigger><StartBoundary>${start}</StartBoundary><Enabled>true</Enabled>${rep}</TimeTrigger></Triggers>
  <Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>PT15M</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>${xmlEsc(exePath())}</Command><Arguments>${xmlEsc(exeArgs(fire).map(quoteArg).join(' '))}</Arguments></Exec></Actions>
</Task>`;
  const f = path.join(os.tmpdir(), 'noor-' + name + '.xml');
  fs.writeFileSync(f, '\ufeff' + xml, 'utf16le');
  execFileSync('schtasks', ['/Create', '/TN', tn, '/XML', f, '/F'], { stdio: 'ignore', windowsHide: true });
  try { fs.unlinkSync(f); } catch (e) {}
}

function macTask(name, at, everyMin, fire) {
  const label = 'com.noor.islam.' + name;
  const dir = path.join(os.homedir(), 'Library', 'LaunchAgents');
  const f = path.join(dir, label + '.plist');
  try { execFileSync('launchctl', ['unload', f], { stdio: 'ignore' }); } catch (e) {}
  if (!at) { try { fs.unlinkSync(f); } catch (e) {} return; }
  const d = new Date(at);
  const when = everyMin
    ? `<key>StartInterval</key><integer>${everyMin * 60}</integer>`
    : `<key>StartCalendarInterval</key><dict><key>Month</key><integer>${d.getMonth() + 1}</integer><key>Day</key><integer>${d.getDate()}</integer><key>Hour</key><integer>${d.getHours()}</integer><key>Minute</key><integer>${d.getMinutes()}</integer></dict>`;
  const args = [exePath(), ...exeArgs(fire)].map(a => `<string>${xmlEsc(a)}</string>`).join('');
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>${args}</array>
${when}
<key>LimitLoadToSessionType</key><string>Aqua</string>
<key>ProcessType</key><string>Interactive</string>
</dict></plist>`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, plist);
  execFileSync('launchctl', ['load', '-w', f], { stdio: 'ignore' });
}

function linuxTask(name, at, everyMin, fire) {
  const unit = 'noor-' + name;
  const dir = path.join(os.homedir(), '.config', 'systemd', 'user');
  const sc = (...a) => { try { execFileSync('systemctl', ['--user', ...a], { stdio: 'ignore' }); } catch (e) {} };
  sc('stop', unit + '.timer'); sc('disable', unit + '.timer');
  if (!at) {
    for (const ext of ['.timer', '.service']) { try { fs.unlinkSync(path.join(dir, unit + ext)); } catch (e) {} }
    sc('daemon-reload'); return;
  }
  // الصوت والإشعار يحتاجان بيئة سطح المكتب داخل خدمة systemd
  sc('import-environment', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'PULSE_SERVER', 'XAUTHORITY');
  const d = new Date(at);
  const cmd = [exePath(), ...exeArgs(fire)].map(a => /[\s"\\]/.test(a) ? '"' + a.replace(/(["\\])/g, '\\$1') + '"' : a).join(' ');
  const timer = everyMin
    ? `OnActiveSec=${everyMin}min\nOnUnitActiveSec=${everyMin}min`
    : `OnCalendar=${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}\nPersistent=true`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, unit + '.service'), `[Unit]\nDescription=Noor Islam ${name}\n\n[Service]\nType=simple\nExecStart=${cmd}\n`);
  fs.writeFileSync(path.join(dir, unit + '.timer'), `[Unit]\nDescription=Noor Islam ${name}\n\n[Timer]\n${timer}\nAccuracySec=1s\n\n[Install]\nWantedBy=timers.target\n`);
  execFileSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'ignore' });
  execFileSync('systemctl', ['--user', 'enable', '--now', unit + '.timer'], { stdio: 'ignore' });
}

function osTask(name, at, everyMin, fire) {
  try {
    if (IS_WIN) winTask(name, at, everyMin, fire);
    else if (IS_MAC) macTask(name, at, everyMin, fire);
    else if (IS_LINUX) linuxTask(name, at, everyMin, fire);
    return true;
  } catch (e) { log('osTask', name, e.message); return false; }
}

/* ---------- الأحداث القادمة ---------- */
function events(s) {
  const out = [];
  for (const x of s.adhan || []) {
    out.push({ kind: 'adhan', at: x.at, sound: x.sound, name: x.name });
    if (s.pre && s.pre.on) out.push({ kind: 'pre', at: x.at - (s.pre.min || 10) * 60000, name: x.name });
  }
  return out.sort((a, b) => a.at - b.at);
}
function scheduleNext(s) {
  const now = Date.now();
  const nx = events(s).find(e => e.at > now + 15000);
  osTask('Next', nx ? nx.at : null, 0, 'next');
  log('next ->', nx ? new Date(nx.at).toString() + ' ' + nx.kind : 'none');
}
function scheduleSalawat(mins) {
  osTask('Salawat', mins > 0 ? Date.now() + mins * 60000 : null, mins > 0 ? mins : 0, 'salawat');
}

/** تستدعيها الصفحة كلما تغيّرت إعدادات الأذان/التذكير */
function setSchedule(data) {
  const s = readState();
  s.adhan = Array.isArray(data && data.adhan) ? data.adhan.filter(x => x && x.at > Date.now() - 600000).slice(0, 200) : [];
  s.pre = { on: !!(data && data.pre && data.pre.on), min: Math.max(1, Math.min(60, +(data && data.pre && data.pre.min) || 10)) };
  writeState(s);
  for (const x of s.adhan) soundFor(x.sound);            // تجهيز الأصوات مسبقاً ليعمل بدون فتح الصفحة
  scheduleNext(s);
  return true;
}
function setSalawat(mins) {
  const s = readState();
  mins = Math.max(0, Math.round(+mins || 0));
  if (s.salMin === mins && mins > 0) return true;          // لا نعيد ضبط العدّاد بلا داعٍ
  s.salMin = mins; writeState(s);
  if (mins > 0) ensureSound('salawat');
  scheduleSalawat(mins);
  return true;
}

/* ---------- التشغيل عند الموعد (التطبيق مقفول) ---------- */
let player = null;
function play(file, title, body, done) {
  try { if (Notification.isSupported()) { const n = new Notification({ title, body, silent: !!file }); n.on('click', () => stopPlayer()); n.show(); } } catch (e) {}
  if (!file) { setTimeout(done, 8000); return; }
  const html = path.join(soundsDir(), 'player.html');
  try { fs.writeFileSync(html, '<!doctype html><meta charset="utf-8"><audio id="a" autoplay></audio><script>const a=document.getElementById("a");a.src=decodeURIComponent(location.hash.slice(1));a.onended=a.onerror=()=>{document.title="done"};</script>'); } catch (e) {}
  player = new BrowserWindow({ show: false, webPreferences: { autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } });
  let ended = false, guard = null;
  const finish = () => { if (ended) return; ended = true; clearTimeout(guard); stopPlayer(); done(); };
  player.on('page-title-updated', (e, t) => { if (t === 'done') finish(); });
  player.on('closed', () => { player = null; finish(); });
  guard = setTimeout(finish, 7 * 60000);                   // حد أقصى للأمان
  player.loadFile(html, { hash: encodeURIComponent(require('url').pathToFileURL(file).href) });
}
function stopPlayer() { if (player && !player.isDestroyed()) player.destroy(); player = null; }

/** يُستدعى عند تشغيل التطبيق بالأمر --fire=... ؛ done() تُستدعى بعد انتهاء الصوت */
function fire(which, done) {
  const s = readState();
  if (which === 'salawat') {
    play(soundFor('salawat'), 'نور الإسلام', 'صلِّ على النبي ﷺ', done);
    return;
  }
  const now = Date.now();
  s.fired = (s.fired || []).filter(k => +k.split(':')[1] > now - 86400000);
  // الأحداث التي حان وقتها (نتجاهل ما فات بأكثر من ٥ دقائق، مثلاً لو كان الجهاز مطفأ)
  const due = events(s).filter(e => e.at <= now + 60000 && e.at >= now - 5 * 60000 && !s.fired.includes(e.kind + ':' + e.at));
  due.forEach(e => s.fired.push(e.kind + ':' + e.at));
  writeState(s);
  scheduleNext(s);
  const e = due.find(x => x.kind === 'adhan') || due[0];
  if (!e) { done(); return; }
  if (e.kind === 'adhan') play(soundFor(e.sound), 'نور الإسلام', 'حان الآن موعد أذان ' + (e.name || ''), done);
  else play(null, 'نور الإسلام', `باقي ${s.pre.min} دقيقة على أذان ${e.name || ''}`, done);
}

/** بعد تشغيل الجهاز: نتأكد أن الموعد القادم ما زال مسجّلاً */
function refresh() { const s = readState(); scheduleNext(s); }

module.exports = { setSchedule, setSalawat, fire, refresh, stopPlayer };
