// ម៉ាស៊ីនវត្តមានស្វ័យប្រវត្តិ (រត់ដោយ GitHub Actions រៀងរាល់ ៥ នាទី)
// 1) អានព្រឹត្តិការណ៍ពី Shortcut (collection "clock", field type = join | leave)
//    join  : ភ្ជាប់ WiFi + នៅក្នុងទីតាំង → ស្កេនចូល (ឬ «ត្រឡប់មកវិញ» បើកំពុងចេញពីទីតាំង)
//    leave : ដាច់ WiFi + ចេញពីទីតាំង     → កត់ leftAt (ម៉ោងចេញពីទីតាំងដំបូង)
// 2) វេនដែល leftAt ហួស ៣០ នាទី → ស្កេនចេញអូតូ ដោយម៉ោងចេញ = leftAt
// ប្រើបានទាំងក្នុង Node (GitHub Actions) និងក្នុង browser (ទំព័រវត្តមាន)

const PROJECT = 'scan-in-out-7b5e6';
const IS_NODE = typeof process !== 'undefined' && !!process.versions?.node;
const KEY = (IS_NODE && process.env.FIREBASE_API_KEY) || 'AIzaSyBm5LnQ8QIpYrFdHjI2OM_pEYYi0G3JP1k';
const B = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const ASK_H = 4;   // ត្រឡប់មកវិញលើស ៤ ម៉ោង = វេនថ្មីដោយខ្លួនឯង
const LEAVE_MIN = 30, MAX_SHIFT_H = 168, DRY = IS_NODE && process.argv.includes('--dry');
let NOW = Date.now(), log = console.log;

/* ---------- Firestore REST helpers ---------- */
const enc = v => v === null || v === undefined ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }
  : { stringValue: String(v) };
const dec = x => { const [k, v] = Object.entries(x)[0];
  if (k === 'integerValue') return Number(v); if (k === 'doubleValue') return Number(v);
  if (k === 'nullValue') return null; if (k === 'mapValue') return decF(v.fields || {});
  if (k === 'arrayValue') return (v.values || []).map(dec); if (k === 'timestampValue') return Date.parse(v);
  return v; };
const decF = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const doc = d => ({ id: d.name.split('/').pop(), created: Date.parse(d.createTime), ...decF(d.fields) });

async function api(method, path, body) {
  const url = `${B}${path}${path.includes('?') ? '&' : '?'}key=${KEY}`;
  if (DRY && method !== 'GET' && !path.startsWith(':runQuery')) { console.log('[dry]', method, path, JSON.stringify(body || '')); return {}; }
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok && r.status !== 404) throw new Error(`${method} ${path} → ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : {};
}
const getDoc = async p => { const j = await api('GET', p); return j.name ? doc(j) : null; };
const list = async col => { let out = [], tok = ''; do { const j = await api('GET', `/${col}?pageSize=300${tok ? '&pageToken=' + tok : ''}`); out.push(...(j.documents || []).map(doc)); tok = j.nextPageToken || ''; } while (tok); return out; };
const query = async sq => (await api('POST', ':runQuery', { structuredQuery: sq })).filter?.(x => x.document).map(x => doc(x.document)) || [];
const patch = (p, obj, del = []) => {
  const mask = [...Object.keys(obj), ...del].map(f => 'updateMask.fieldPaths=' + encodeURIComponent(f)).join('&');
  return api('PATCH', `${p}?${mask}`, { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)])) });
};
const create = (col, obj) => api('POST', `/${col}`, { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)])) });

/* ---------- helpers ---------- */
const sha = async t => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('scan-in-out:' + t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const en = s => String(s ?? '').replace(/[០-៩]/g, d => '០១២៣៤៥៦៧៨៩'.indexOf(d)).trim();
const num = s => { const t = en(s).replace(/\s/g, '').replace(/[٫,]/g, '.').replace(/[^0-9.\-]/g, ''); const n = parseFloat(t); return Number.isFinite(n) && n !== 0 ? n : null; };   // ទទួលលេខខ្មែរ, comma, °
const ymd = ts => new Date(ts + 7 * 36e5).toISOString().slice(0, 10);
const hm = ts => new Date(ts + 7 * 36e5).toISOString().slice(11, 16);
function distM(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const TOL = 50;   // ម៉ែត្របន្ថែម សម្រាប់ភាពមិនត្រឹមត្រូវ GPS

/* យក event មកដំណើរការ ដោយលុបវាមុន (មានតែម្នាក់ទេដែលលុបបានជោគជ័យ → ការពារការកត់ស្ទួន) */
async function claim(id) {
  if (DRY) return true;
  const r = await fetch(`${B}/clock/${id}?currentDocument.exists=true&key=${KEY}`, { method: 'DELETE' });
  return r.ok;
}
let running = null;
let LIGHT = false, QUICK = false;   // QUICK: Apps Script រៀងរាល់ ១ នាទី — គ្មាន event ពិនិត្យវេនតែ ៥ នាទីម្តង (សន្សំ quota)
export function run(logger, opts = {}) {
  if (running) return running;
  if (logger) log = logger;
  LIGHT = !!opts.light;
  NOW = Date.now();
  running = main().finally(() => { running = null; });
  return running;
}
async function main() {
  // browser: ពិនិត្យ event មុន — បើគ្មាន ឈប់ភ្លាម (លឿន)
  // អានតែ event join/leave (មិនអាន doc clock-sync របស់ទូរសព្ទ) — សន្សំ quota Firestore (50k reads/ថ្ងៃ)
  const evs0 = await query({ from: [{ collectionId: 'clock' }],
    where: { fieldFilter: { field: { fieldPath: 'type' }, op: 'IN', value: { arrayValue: { values: [{ stringValue: 'join' }, { stringValue: 'leave' }] } } } } });
  if (!evs0.length && (LIGHT || (QUICK && new Date(NOW).getMinutes() % 5))) return 0;
  const S = (await getDoc('/settings/main')) || {};
  const branches = (S.branches && S.branches.length) ? S.branches : (S.allowedIps?.length ? [{ id: 'b1', name: 'សាខាទី១', ips: S.allowedIps }] : []);
  const branchOfIp = ip => branches.find(b => (b.ips || []).includes(ip)) || null;
  const branchAtPos = p => p ? branches.filter(b => b.loc && distM(p, b.loc) <= Number(b.loc.r || 150) + TOL).sort((a, b) => distM(p, a.loc) - distM(p, b.loc))[0] || null : null;
  const staff = Object.fromEntries((await list('staff')).map(s => [s.id, s]));
  const pinOk = async (st, pin) => (st.scKey && pin === st.scKey) || (st.token && pin === st.token) || (st.pinHash ? st.pinHash === await sha(pin) : en(st.pin ?? st.PIN) === pin);

  // វេនថ្មីៗ (បើកអាចមានតែក្នុង ៧ ថ្ងៃចុងក្រោយ)
  const shifts = await query({ from: [{ collectionId: 'shifts' }],
    where: { fieldFilter: { field: { fieldPath: 'inTs' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(NOW - (MAX_SHIFT_H + 24) * 36e5) } } } });
  const lastOf = id => shifts.filter(v => v.staffId === id && !v.deleted).sort((a, b) => b.inTs - a.inTs)[0] || null;
  const openOf = id => shifts.filter(v => v.staffId === id && !v.deleted && !v.outTs && !v.forgot).sort((a, b) => b.inTs - a.inTs)[0] || null;
  const setState = (id, o) => patch(`/state/${id}`, o);

  /* ===== 1) ព្រឹត្តិការណ៍ពី Shortcut ===== */
  const events = evs0.sort((a, b) => a.created - b.created);
  for (const e of events) {
    const t = e.created, id = String(e.staffId || '').trim(), st = staff[id], pin = en(e.pin);
    const mode = String(e.mode || '').trim().toLowerCase();   // continue | new | ''
    const fk = re => { const k = Object.keys(e).find(k => re.test(k)); return k ? e[k] : undefined; };   // អត់ធ្មត់ឈ្មោះ field ខុសបន្តិច (ឧ. ylat)
    const ip = String(e.ip ?? fk(/ip$/i) ?? '').trim(), lat = num(e.lat ?? fk(/lat/i)), lng = num(e.lng ?? fk(/(lng|lon)/i)), pos = lat !== null && lng !== null ? { lat, lng } : null;
    let msg = '';
    try {
      if (!(await claim(e.id))) { msg = 'SKIP (កំពុងដំណើរការដោយកន្លែងផ្សេង)'; continue; }
      if (!st || st.active === false || !(await pinOk(st, pin))) { msg = 'staff/PIN មិនត្រឹមត្រូវ'; continue; }
      if (st.autoScan === false) { msg = '⏸ បានបិទស្កេនអូតូ'; continue; }
      const open = openOf(id);
      if (e.type === 'join') {
        // ស្កេនចូល៖ ភ្ជាប់ WiFi សាខា «ឬ» នៅក្នុងទីតាំងសាខា (មួយណាក៏បាន)
        const ipBr = branchOfIp(ip), locBr = branchAtPos(pos);
        const br = ipBr || locBr;
        if (!br) { msg = pos ? `មិនមែន WiFi សាខា និងក្រៅទីតាំង` : `IP ${ip} មិនមែន WiFi សាខា (គ្មាន GPS)`; continue; }
        const dist = br.loc && pos ? Math.round(distM(pos, br.loc)) : null;
        if (open && open.wifiOffAt && !open.leftAt) { await patch(`/shifts/${open.id}`, {}, ['wifiOffAt']); open.wifiOffAt = null; msg = '📶 ភ្ជាប់ WiFi វិញ · វេនបន្ត'; continue; }
        if (open && open.leftAt) {
          const away = t - open.leftAt;
          if (mode === 'new' || (mode !== 'continue' && away >= ASK_H * 36e5)) {   // លើស ៤ ម៉ោង ឬ «ចូលថ្មី» → វេនថ្មី   // «ចូលថ្មី» ឬ ហួស ៣០ នាទី មិនបានជ្រើស → បិទវេនចាស់នៅម៉ោងចេញពីទីតាំង
            const hours = ((open.leftAt - open.inTs) / 36e5).toFixed(2);
            await patch(`/shifts/${open.id}`, { outTs: open.leftAt, hours, autoOut: true, offsite: true });
            Object.assign(open, { outTs: open.leftAt, hours, autoOut: true });
          } else {                                       // ត្រឡប់មកវិញ / «បន្តវេនចាស់» → វេនបន្ត
            await patch(`/shifts/${open.id}`, {}, ['leftAt']); open.leftAt = null; msg = '↩️ ត្រឡប់មកវិញ · វេនបន្ត'; continue;
          }
        } else if (open) { msg = 'កំពុងក្នុងវេនរួចហើយ'; continue; }
        if (!openOf(id) && mode !== 'new') {      // ត្រឡប់មកវិញក្នុង ៤ ម៉ោង → បន្តវេនចាស់អូតូ (លើស ៤ ម៉ោង → វេនថ្មី)
          const last = lastOf(id);
          if (last && last.autoOut && last.outTs && t - last.outTs < ASK_H * 36e5) {
            await patch(`/shifts/${last.id}`, {}, ['outTs', 'hours', 'autoOut', 'offsite', 'leftAt']);
            Object.assign(last, { outTs: null, hours: null, autoOut: false, leftAt: null });
            await setState(id, { open: last.id, last: last.id });
            msg = `↩️ បន្តវេនចាស់ (ចូល ${hm(last.inTs)})`; continue;
          }
        }
        const fields = { staffId: id, name: st.name, inTs: t, inDate: ymd(t), ipIn: ip, branchId: br.id, branch: br.name, inDist: dist, device: 'Shortcut (auto)' };
        const r = await create('shifts', fields);
        const key = r.name ? r.name.split('/').pop() : 'dry';
        shifts.push({ id: key, ...fields });
        await setState(id, { open: key, last: key });
        msg = `✅ ស្កេនចូល ${hm(t)} · ${br.name}`;
      } else {
        if (!open) { msg = 'គ្មានវេនបើក'; continue; }
        // ស្កេនចេញ៖ «ដាច់ WiFi» ឬ «ចេញពីទីតាំង» មួយណាក៏បាន
        //  · នៅតែភ្ជាប់ WiFi សាខា ហើយមិនឃើញ GPS នៅក្រៅ → នៅកន្លែងធ្វើការ (មិនកត់)
        //  · ត្រឡប់មកភ្ជាប់ WiFi / មកដល់ទីតាំងវិញក្នុង ៣០ នាទី → បន្តវេន (leftAt ត្រូវលុប)
        const br = branches.find(b => b.id === (open.branchId || 'b1'));
        const onWifi = !!branchOfIp(ip), dist = br?.loc && pos ? distM(pos, br.loc) : null;
        const outside = br?.loc ? (dist !== null && dist > Number(br.loc.r || 150) + TOL) : !onWifi;   // សាខាគ្មានទីតាំង → ប្រើ WiFi
        if (open.leftAt) { msg = 'បានកត់ចេញពីទីតាំងរួច'; continue; }
        if (!outside) {   // ដាច់ WiFi តែនៅក្នុងទីតាំង (ឬគ្មាន GPS) → ចាំម៉ោងដាច់ WiFi ដំបូង រង់ចាំបញ្ជាក់ថាចេញពីទីតាំង
          if (onWifi) { msg = 'នៅតែភ្ជាប់ WiFi សាខា — មិនកត់ចេញ'; continue; }
          if (!open.wifiOffAt) { await patch(`/shifts/${open.id}`, { wifiOffAt: t }); open.wifiOffAt = t; }
          msg = `📴 ដាច់ WiFi ${hm(open.wifiOffAt)} · ${pos ? 'នៅក្នុងទីតាំង' : 'គ្មាន GPS'} — រង់ចាំចេញពីទីតាំង`; continue;
        }
        const t0 = open.wifiOffAt && open.wifiOffAt < t && t - open.wifiOffAt < ASK_H * 36e5 ? open.wifiOffAt : t;   // ម៉ោងចេញដំបូង
        await patch(`/shifts/${open.id}`, { leftAt: t0, ipOut: ip }, open.wifiOffAt ? ['wifiOffAt'] : []);
        open.leftAt = t0;
        msg = `🚶 ចេញពីទីតាំង ${hm(open.leftAt)}`;
      }
    } catch (err) { msg = 'ERROR ' + err.message; }
    finally {
      log(new Date(t).toISOString(), e.type, st ? st.name : id, '→', msg);
      if (st && !msg.startsWith('SKIP')) {          // កត់ «សញ្ញាចុងក្រោយ» សម្រាប់បុគ្គលិកនេះ (ពិនិត្យថា Shortcut ដំណើរការ)
        const ok = !/មិនត្រឹមត្រូវ|ERROR|គ្មានទីតាំង|គ្មាន GPS|មិនមែន WiFi/.test(msg);
        const raw = { lat: String(e.lat ?? fk(/lat/i) ?? '').slice(0, 40), lng: String(e.lng ?? fk(/(lng|lon)/i) ?? '').slice(0, 40), keys: Object.keys(e).filter(k => !['id', 'created', 'pin'].includes(k)).join(',') };
        const sig = { type: e.type, at: t, msg, ok, ip: String(ip).slice(0, 40), gps: !!pos };
        st.sigLog = [sig, ...(Array.isArray(st.sigLog) ? st.sigLog : [])].slice(0, 10);   // ប្រវត្តិសញ្ញា ១០ ចុងក្រោយ
        try { await patch(`/staff/${id}`, { lastSig: { ...sig, raw }, sigLog: st.sigLog }); } catch (_) {}
      }
    }
  }

  /* ===== 2) ចេញពីទីតាំងលើស ៣០ នាទី → ស្កេនចេញអូតូ (ម៉ោងចេញ = leftAt) ===== */
  for (const v of shifts) {
    if (v.deleted || v.outTs || v.forgot || !v.leftAt || NOW - v.leftAt < LEAVE_MIN * 60000) continue;
    const hours = ((v.leftAt - v.inTs) / 36e5).toFixed(2);
    await patch(`/shifts/${v.id}`, { outTs: v.leftAt, hours, autoOut: true, offsite: true });
    const s = await getDoc(`/state/${v.staffId}`);
    if (s && s.open === v.id) await setState(v.staffId, { open: null });
    log('👋 ស្កេនចេញអូតូ', v.name, hm(v.inTs), '→', hm(v.leftAt), hours + 'h');
  }
  if (LIGHT) return events.length;
  log(`done · events ${events.length} · shifts checked ${shifts.length}`);
}

/* ---------- Node: GitHub Actions ----------
 * node scripts/auto.mjs          → រត់ម្តង
 * node scripts/auto.mjs --loop   → រត់ជាប់ ពិនិត្យរៀងរាល់ ៣០ វិនាទី រយៈពេល ~៥ម៉ោង៥០នាទី (workflow ចាប់ផ្តើមវគ្គថ្មីបន្តដោយខ្លួនឯង) */
if (IS_NODE && process.argv[1] && process.argv[1].endsWith('auto.mjs')) {
  if (process.argv.includes('--loop')) {
    let lastClean = 0, lastCode = Date.now(); const SELF = (await import('node:fs')).readFileSync(process.argv[1], 'utf8'); const END = Date.now() + (5 * 60 + 50) * 60000, sleep = ms => new Promise(r => setTimeout(r, ms));
    (async () => {
      while (Date.now() < END) {
        const t0 = Date.now(); QUICK = true; NOW = t0;
        if (t0 - lastCode > 12e4) {   // ២ នាទីម្តង៖ បើមានកូដថ្មីលើ GitHub → បញ្ចប់ ដើម្បីឲ្យវគ្គថ្មី (កូដថ្មី) ចាប់ផ្តើម
          lastCode = t0;
          try { const r = await fetch('https://raw.githubusercontent.com/kesor2453-sketch/scan-in-out/main/scripts/auto.mjs?t=' + t0);
            if (r.ok && (await r.text()) !== SELF) { console.log('new code on GitHub → restart'); break; } } catch (_) {}
        }
        if (t0 - lastClean > 36e5) {   // ម៉ោងម្តង៖ លុប doc ម៉ោងទូរសព្ទចាស់ៗក្នុង clock (មិនមែនសញ្ញា)
          try { for (const d of await list('clock')) if (!d.type && t0 - d.created > 6e5) await api('DELETE', `/clock/${d.id}`); lastClean = t0; } catch (_) {}
        }
        try { await main(); } catch (e) { console.error(new Date().toISOString(), 'ERR', String(e.message || e).slice(0, 120)); }
        await sleep(Math.max(1000, 30000 - (Date.now() - t0)));
      }
      console.log('loop finished');
    })();
  } else main().catch(e => { console.error(e); process.exit(1); });
}
