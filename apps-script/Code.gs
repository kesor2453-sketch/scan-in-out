/****************************************************************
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
