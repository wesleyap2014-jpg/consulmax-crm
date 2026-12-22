import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const calls = [], sends = [];
const bsuid = 'BR.00000000000000000001', phone = '5500000000000';
let webhookContact, matchedPhone, visible = true, currentNote;
function table(name) {
  const q = {
    actions: [],
    then(resolve) {
      const action = q.actions.find(([key]) => ['insert', 'upsert', 'update', 'delete'].includes(key));
      if (action) calls.push([name, ...action]);
      const idByTable = {
        whatsapp_accounts: { id: 'account', phone_number_id: '111' },
        whatsapp_conversations: { id: 'conv', contact_id: 'contact', account_id: 'account', unread_count: 0 },
      };
      if (name === 'whatsapp_conversations' && q.actions.some(([k, v]) => k === 'select' && v === 'id') && !visible)
        return resolve({ data: null, error: null });
      if (name === 'whatsapp_contacts') {
        const forPhone = q.actions.some(([k]) => k === 'in');
        const forScope = q.actions.some(([k,v]) => k === 'eq' && v === 'meta_waba_id');
        if (forScope) return resolve({ data: webhookContact, error: null });
        if (forPhone) return resolve({ data: matchedPhone || null, error: null });
        if (action?.[0] === 'upsert' || action?.[0] === 'update') {
          currentNote = action[1];
          return resolve({ data: { id: 'contact' }, error: null });
        }
        return resolve({ data: { meta_waba_id: '222', meta_bsuid: bsuid, telefone: null }, error: null });
      }
      if (name === 'whatsapp_messages' && q.actions.some(([k]) => k === 'maybeSingle'))
        return resolve({data: { id: 'internal', raw_payload: {} }, error: null});
      return resolve({ data: idByTable[name] || null, error: null });
    }
  };
  for (const key of ['select','update','insert','upsert','delete','eq','in','not','or','order','limit','single','maybeSingle'])
    q[key] = (...args) => { q.actions.push([key, ...args]); return q; };
  return q;
}
const db = { from: table, auth: { getUser: async () => ({ data: { user: { id: 'agent' } } }) } };
const env = { SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'fake', SUPABASE_ANON_KEY:'fake', META_WHATSAPP_TOKEN:'fake', META_WHATSAPP_PHONE_NUMBER_ID:'111' };
const localFetch = async (url, req) => {
  const body = JSON.parse(req.body);
  sends.push({ url, body });
  return { ok: true, json: async () => ({ messages: [{ id: 'meta-out' }] }), text: async () => '{"messages":[{"id":"meta-out"}]}' };
};
function load(path) {
  const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(js, {exports, process: { env }, console: { log(){}, warn(){}, error(){} }, fetch: localFetch,
    require: (name) => ({
      '@supabase/supabase-js': {createClient: () => db},
      '@vercel/functions': {waitUntil(){}},
      '../../server/maxPilot.js': {inboundPilot: async () => false},
      './_identity.js': name === './_identity.js' ? load('../api/whatsapp/_identity.ts') : null
    })[name],
  }, {filename:path});
  return exports;
}
const webhook = load('../api/whatsapp/webhook.ts').default;
const send = load('../api/whatsapp/send.ts').default;
async function post(handler, body, headers = {}) {
  const res = { status(code) { this.code = code; return this; }, json(payload) { this.payload = payload; return this; } };
  await handler({ method: 'POST', body, headers }, res);
  return res;
}
const inbound = (fields, contact, content = 'Oi') => ({entry:[{id:'222',changes:[{value:{metadata:{phone_number_id:'111'},contacts:[contact],messages:[{id:'meta-in',type:'text',text:{body:content},...fields}]}}]}]});
assert.equal((await post(webhook, inbound({from_user_id:bsuid}, {user_id:bsuid}))).code, 200);
assert.equal(currentNote.wa_id, null);
assert.equal(currentNote.meta_waba_id, '222');
assert.equal(currentNote.meta_bsuid, bsuid);
assert.equal(calls.findLast(([t,a]) => t === 'whatsapp_messages' && a === 'upsert')[2].meta_message_id, 'meta-in');
assert.equal((await post(webhook, inbound({from:phone}, {wa_id:phone}))).code, 200);
assert.equal(currentNote.wa_id, phone);
assert.equal(currentNote.meta_bsuid, undefined);
matchedPhone = { id: 'contact', wa_id: phone };
assert.equal((await post(webhook, inbound({from:phone,from_user_id:bsuid}, {wa_id:phone,user_id:bsuid}))).code, 200);
assert.equal(currentNote.meta_bsuid, bsuid);
assert.equal((await post(webhook, inbound({from_user_id:bsuid}, {user_id:bsuid}, 'SAIR'))).code, 200);
assert.ok(calls.some(([t,a,v]) => t === 'whatsapp_contacts' && a === 'update' && v.meta_bsuid_opted_out));
assert.equal(sends.at(-1).body.recipient, bsuid);
const prior = sends.length;
assert.equal((await post(send, {conversation_id:'conv',body:'Oi'})).code, 403);
assert.equal(sends.length, prior);
assert.equal((await post(send, {conversation_id:'conv',body:'Oi'}, {authorization:'Bearer fake'})).code, 200);
assert.equal(sends.at(-1).body.recipient, bsuid);
assert.equal(sends.at(-1).body.to, undefined);
assert.ok(sends.at(-1).url.endsWith('/111/messages'));
visible = false;
assert.equal((await post(send, {conversation_id:'conv',body:'Oi'}, {authorization:'Bearer fake'})).code, 403);
assert.equal((await post(send, {conversation_id:'conv',body:'Oi',to:phone})).code, 200);
assert.equal(sends.at(-1).body.to, phone);
assert.equal(sends.at(-1).body.recipient, undefined);
console.log('WhatsApp: synthetic webhook and send handler cases passed.');
