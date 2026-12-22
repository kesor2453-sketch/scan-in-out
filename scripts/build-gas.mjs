// បង្កើត apps-script/engine.js (ម៉ាស៊ីន ទាញយកដោយ Apps Script រៀងរាល់ការរត់) និង apps-script/Code.gs (loader តូច — បិទភ្ជាប់តែម្តង)
import { readFileSync, writeFileSync } from 'node:fs';
const core = readFileSync(new URL('./auto.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');
const engine = `(function () {
/* ---- polyfills សម្រាប់ Apps Script ---- */
function fetch(url, opt) {
  opt = opt || {};
  const headers = Object.assign({}, opt.headers || {}); const ct = headers['Content-Type']; delete headers['Content-Type'];
  const p = { method: String(opt.method || 'get').toLowerCase(), headers, muteHttpExceptions: true };
  if (opt.body !== undefined) { p.payload = opt.body; p.contentType = ct || 'application/json'; }
  const r = UrlFetchApp.fetch(url, p), code = r.getResponseCode(), txt = r.getContentText();
  return Promise.resolve({ ok: code >= 200 && code < 300, status: code, text: () => Promise.resolve(txt), json: () => Promise.resolve(JSON.parse(txt)) });
}
function TextEncoder() {} TextEncoder.prototype.encode = function (s) { return s; };
globalThis.crypto = { subtle: { digest: function (alg, s) { return Promise.resolve(new Uint8Array(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8))); } } };
/* ======================= ម៉ាស៊ីន (ពី scripts/auto.mjs) ======================= */
${core}
return function () { QUICK = true; NOW = Date.now(); return main(); };
})()
`;
writeFileSync(new URL('../apps-script/engine.js', import.meta.url), engine);
writeFileSync(new URL('../apps-script/Code.gs', import.meta.url), `/****************************************************************
 * វត្តមាន ស្កេនចូល/ចេញអូតូ — Google Apps Script (រត់រៀងរាល់ ១ នាទី)
 * ១) បិទភ្ជាប់កូដនេះ → Save   ២) ជ្រើស installTrigger → Run → Allow
 * កូដនេះទាញយកម៉ាស៊ីនថ្មីបំផុតពី GitHub ដោយខ្លួនឯង — មិនបាច់បិទភ្ជាប់ម្តងទៀតពេលមានការកែប្រែ
 ****************************************************************/
var ENGINE_URL = 'https://kesor2453-sketch.github.io/scan-in-out/apps-script/engine.js';

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('processAttendance').timeBased().everyMinutes(1).create();
  CacheService.getScriptCache().remove('engine');
  processAttendance();
  Logger.log('✅ បានដំឡើងរួច — រត់រៀងរាល់ ១ នាទី');
}

function processAttendance() {
  var cache = CacheService.getScriptCache(), src = cache.get('engine');
  if (!src) {
    var r = UrlFetchApp.fetch(ENGINE_URL + '?t=' + Date.now(), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) { Logger.log('engine fetch ' + r.getResponseCode()); return; }
    src = r.getContentText();
    try { cache.put('engine', src, 600); } catch (e) {}
  }
  var run = eval(src);
  return run();
}
`);
console.log('engine.js + Code.gs written');
