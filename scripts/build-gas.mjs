// បង្កើត apps-script/Code.gs ពី scripts/auto.mjs (កូដតែមួយ ប្រើទាំង GitHub, browser និង Google Apps Script)
import { readFileSync, writeFileSync } from 'node:fs';
const core = readFileSync(new URL('./auto.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');
const header = `/****************************************************************
 * វត្តមាន ស្កេនចូល/ចេញអូតូ — Google Apps Script (រត់រៀងរាល់ ១ នាទី)
 * ១) script.google.com → New project → បិទភ្ជាប់កូដទាំងអស់នេះ → Save
 * ២) ជ្រើស function «installTrigger» → Run → Allow (អនុញ្ញាត)
 * រួចរាល់! វានឹងដំណើរការសញ្ញាពី Shortcut និងស្កេនចេញអូតូ រៀងរាល់ ១ នាទី
 * (កូដនេះបង្កើតដោយស្វ័យប្រវត្តិពី scripts/auto.mjs — កុំកែដោយដៃ)
 ****************************************************************/

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'processAttendance') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('processAttendance').timeBased().everyMinutes(1).create();
  processAttendance();
  Logger.log('✅ បានដំឡើងរួច — រត់រៀងរាល់ ១ នាទី');
}
function processAttendance() { QUICK = true; NOW = Date.now(); return main(); }

/* ---- polyfills: fetch / crypto / TextEncoder សម្រាប់ Apps Script ---- */
function fetch(url, opt) {
  opt = opt || {};
  const headers = Object.assign({}, opt.headers || {}); const ct = headers['Content-Type']; delete headers['Content-Type'];
  const p = { method: String(opt.method || 'get').toLowerCase(), headers, muteHttpExceptions: true };
  if (opt.body !== undefined) { p.payload = opt.body; p.contentType = ct || 'application/json'; }
  const r = UrlFetchApp.fetch(url, p), code = r.getResponseCode(), txt = r.getContentText();
  return Promise.resolve({ ok: code >= 200 && code < 300, status: code, text: () => Promise.resolve(txt), json: () => Promise.resolve(JSON.parse(txt)) });
}
var TextEncoder = function () {}; TextEncoder.prototype.encode = function (s) { return s; };
var crypto = { subtle: { digest: function (alg, s) { return Promise.resolve(new Uint8Array(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8))); } },
  getRandomValues: function (a) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; } };
globalThis.crypto = crypto;

/* ======================= ម៉ាស៊ីន (ពី auto.mjs) ======================= */
`;
writeFileSync(new URL('../apps-script/Code.gs', import.meta.url), header + core);
console.log('apps-script/Code.gs written');
