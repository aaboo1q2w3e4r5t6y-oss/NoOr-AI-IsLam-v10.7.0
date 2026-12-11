const { app, BrowserWindow, session, Menu, shell, Tray, ipcMain, powerSaveBlocker, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const sched = require('./scheduler');
// تشغيل بأمر من مُجدوِل النظام في موعد الأذان/التذكير والتطبيق مقفول
const fireArg = (process.argv.find(a => a.startsWith('--fire=')) || '').slice(7);
let fireOnly = !!fireArg;
app.setAppUserModelId('com.noor.islam');
let win, tray, quitting = false;
const isMac = process.platform === 'darwin';
const startHidden = process.argv.includes('--hidden') || (isMac && app.getLoginItemSettings().wasOpenedAtLogin);

// نسخة واحدة فقط: لو التطبيق مفتوح بالفعل نُظهر نافذته ونخرج من النسخة الجديدة
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (e, argv) => {
    // التطبيق شغّال بالفعل: الصفحة نفسها تؤذن وتذكّر، فقط نجدول الموعد التالي
    if ((argv || []).some(a => a.startsWith('--fire='))) { try { sched.refresh(); } catch (err) {} return; }
    fireOnly = false; showWin();
  });
}

function showWin() {
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, title: 'نور الإسلام', show: !startHidden,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, preload: path.join(__dirname, 'preload.js'), autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }
  });
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // يبقى التطبيق شغالاً للأذان
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function buildMenu() {
  if (!isMac) { Menu.setApplicationMenu(null); return; }
  // على الماك: بدون قائمة لا يعمل النسخ واللصق ولا Cmd+Q، فنضع قائمة بسيطة
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'نور الإسلام', submenu: [
      { role: 'about', label: 'حول نور الإسلام' }, { type: 'separator' },
      { role: 'hide', label: 'إخفاء' }, { role: 'hideOthers', label: 'إخفاء الآخرين' }, { type: 'separator' },
      { label: 'خروج', accelerator: 'Cmd+Q', click: () => { quitting = true; app.quit(); } }
    ] },
    { label: 'تحرير', submenu: [
      { role: 'undo', label: 'تراجع' }, { role: 'redo', label: 'إعادة' }, { type: 'separator' },
      { role: 'cut', label: 'قص' }, { role: 'copy', label: 'نسخ' }, { role: 'paste', label: 'لصق' }, { role: 'selectAll', label: 'تحديد الكل' }
    ] },
    { label: 'عرض', submenu: [
      { role: 'reload', label: 'إعادة التحميل' }, { role: 'togglefullscreen', label: 'ملء الشاشة' },
      { role: 'zoomIn', label: 'تكبير' }, { role: 'zoomOut', label: 'تصغير' }, { role: 'resetZoom', label: 'الحجم الأصلي' }
    ] },
    { label: 'نافذة', submenu: [{ role: 'minimize', label: 'تصغير' }, { role: 'close', label: 'إغلاق' }] }
  ]));
}

function trayIcon() {
  // أيقونة 1024 بكسل تظهر ضخمة/مشوهة في شريط المهام، فنصغّرها لمقاس الشريط
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
  const size = isMac ? 18 : process.platform === 'win32' ? 16 : 24;
  return img.isEmpty() ? img : img.resize({ width: size, height: size, quality: 'best' });
}

if (gotLock && fireArg) app.whenReady().then(() => {
  // وضع «الموعد فقط»: بدون نافذة ولا أيقونة؛ يشغّل الصوت ثم يقفل
  app.on('window-all-closed', () => {});
  try { if (isMac && app.dock) app.dock.hide(); } catch (e) {}
  sched.fire(fireArg, () => { if (fireOnly) app.quit(); });
});
if (gotLock && !fireArg) app.whenReady().then(() => {
  app.setAboutPanelOptions({ applicationName: 'نور الإسلام', applicationVersion: app.getVersion(), version: app.getVersion() });
  buildMenu();
  // allow mic, camera, location, notifications, media, fullscreen, etc.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(true));
  session.defaultSession.setPermissionCheckHandler(() => true);
  // السماح بتحميل الصوت من خوادم أخرى (للتحميل بدون إنترنت)
  session.defaultSession.webRequest.onHeadersReceived((d, cb) => {
    const h = d.responseHeaders || {};
    // نحذف أي رأس CORS موجود (بأي حالة أحرف) حتى لا يتكرر فيرفضه المتصفح
    for (const k of Object.keys(h)) if (k.toLowerCase() === 'access-control-allow-origin') delete h[k];
    h['Access-Control-Allow-Origin'] = ['*'];
    cb({ responseHeaders: h });
  });
  createWindow();
  try {
    tray = new Tray(trayIcon());
    tray.setToolTip('نور الإسلام ' + app.getVersion());
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'فتح', click: () => showWin() },
      { label: 'خروج', click: () => { quitting = true; app.quit(); } }
    ]));
    tray.on('click', () => showWin());
  } catch (e) {}
  // لا يدخل النظام في سبات التطبيق: يبقى الأذان والتذكير يعملان
  try { powerSaveBlocker.start('prevent-app-suspension'); } catch (e) {}
  const loginArgs = { openAtLogin: true, openAsHidden: true, args: ['--hidden'] };
  const offFlag = path.join(app.getPath('userData'), '.autostart-off');
  try {
    if (app.getLoginItemSettings().openAtLogin === false && !fs.existsSync(offFlag)) app.setLoginItemSettings(loginArgs);
  } catch (e) {}
  ipcMain.handle('noor:getAutoStart', () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle('noor:setAutoStart', (e, on) => {
    try { if (on) fs.rmSync(offFlag, { force: true }); else fs.writeFileSync(offFlag, '1'); } catch (err) {}
    try { app.setLoginItemSettings(on ? loginArgs : { openAtLogin: false }); } catch (err) {}
    return app.getLoginItemSettings().openAtLogin;
  });
  ipcMain.handle('noor:getVersion', () => app.getVersion());
  ipcMain.handle('noor:schedule', (e, data) => { try { return sched.setSchedule(data); } catch (err) { return false; } });
  ipcMain.handle('noor:setSalawat', (e, mins) => { try { return sched.setSalawat(mins); } catch (err) { return false; } });
  try { sched.refresh(); } catch (e) {}
  // الماك: الضغط على أيقونة التطبيق في الـ Dock يُظهر النافذة المخفية
  app.on('activate', () => showWin());
});
app.on('before-quit', () => { quitting = true; });
