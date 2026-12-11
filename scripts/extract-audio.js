// يستخرج أصوات الأذان والتذكير المدمجة في www/index.html إلى android res/raw
const fs = require('fs'), path = require('path');
const html = fs.readFileSync('www/index.html', 'utf8');
function grab(name) {
  const key = 'window.' + name + '=';
  const i = html.indexOf(key);
  if (i < 0) return {};
  const s = i + key.length, e = html.indexOf('};', s) + 1;
  return JSON.parse(html.slice(s, e));
}
const dir = 'android/app/src/main/res/raw';
fs.mkdirSync(dir, { recursive: true });
let n = 0;
const adhan = grab('ADHAN_AUDIO');
for (const k in adhan) { fs.writeFileSync(path.join(dir, k.toLowerCase() + '.mp3'), Buffer.from(adhan[k], 'base64')); n++; }
const snd = grab('NOOR_SND');
if (snd.n) { fs.writeFileSync(path.join(dir, 'salawat_n.mp3'), Buffer.from(snd.n, 'base64')); n++; }   // نغمة واحدة
console.log('extracted', n, 'audio files');
