// បង្កើត worker/worker.js សម្រាប់ Cloudflare Workers ពី scripts/auto.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const core = readFileSync(new URL('./auto.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');
writeFileSync(new URL('../worker/worker.js', import.meta.url), `/****************************************************************
 * វត្តមាន ស្កេនចូល/ចេញអូតូ — Cloudflare Worker
 * Cron Trigger: * * * * *  (រៀងរាល់ ១ នាទី)
 * បើក URL របស់ Worker ក្នុង browser = រត់ភ្លាម ហើយបង្ហាញលទ្ធផល
 * (បង្កើតដោយស្វ័យប្រវត្តិពី scripts/auto.mjs)
 ****************************************************************/
${core}
export default {
  async scheduled(event, env, ctx) {
    QUICK = true; NOW = Date.now(); log = console.log;
    ctx.waitUntil(main());
  },
  async fetch(req) {
    const lines = []; QUICK = false; NOW = Date.now(); log = (...a) => lines.push(a.join(' '));
    try { await main(); } catch (e) { lines.push('ERROR ' + e.message); }
    return new Response('✅ Worker ដំណើរការ\\n' + new Date(NOW + 7 * 36e5).toISOString().slice(0, 19).replace('T', ' ') + '\\n\\n' + lines.join('\\n'),
      { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};
`);
console.log('worker/worker.js written');
