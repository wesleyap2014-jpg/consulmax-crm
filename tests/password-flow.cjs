const { test } = require('node:test')
const assert = require('node:assert/strict')
const { transformSync } = require('esbuild')
const { readFileSync } = require('node:fs')

function load(file, client, search = '', hash = '') {
  const { code } = transformSync(readFileSync(file, 'utf8'), {
    loader: 'ts', format: 'cjs', define: { 'import.meta.env': '{}' },
  })
  const mod = {}
  const mock = name => name === 'node:crypto' ? require(name) : { createClient: () => client, supabase: client }
  const window = { location: { pathname: '/login', search, hash }, history: { replaceState() {} } }
  const env = { SUPABASE_URL: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test' }
  new Function('module', 'require', 'window', 'process', code)(mod, mock, window, { env })
  return mod.exports
}

test('troca valida e remove as duas flags em uma única chamada', async () => {
  const calls = []
  const { savePassword } = load('src/lib/savePassword.ts', {
    auth: { updateUser: async input => { calls.push(input); return {} } },
  })
  assert.ok(await savePassword('abc', 'abc'))
  assert.ok(await savePassword('exemplo123', 'exemplo456'))
  assert.equal(await savePassword('exemplo123', 'exemplo123'), null)
  assert.deepEqual(calls, [{ password: 'exemplo123', data: { must_change_password: false, require_password_change: false } }])
})

test('recuperação reconhece apenas a sessão do link e consome código uma vez', async () => {
  const file = 'src/lib/supabaseClient.ts'
  const hash = '#type=recovery&access_token=abc'
  assert.ok(load(file, {}, '', hash).consumeRecovery('xyz').expired)
  const link = load(file, {}, '', hash)
  assert.ok(link.consumeRecovery('abc').matched)
  assert.ok(!link.consumeRecovery('abc').matched)
  let count = 0
  const flow = load(file, { auth: { exchangeCodeForSession: async () => {
    count++
    return { data: { session: {} } }
  } } }, '?code=abc')
  await Promise.all([flow.resolveLoginCode(), flow.resolveLoginCode()])
  assert.equal(count, 1)
  assert.ok(flow.consumeRecovery().matched)
})

test('reenvio valida administrador, conta e destinatário e informa falha de envio', async () => {
  const email = 'teste@example.com'
  const caller = { role: 'viewer', is_active: true }
  const target = { auth_user_id: 'target', email, is_active: true }
  const changes = []
  let sent = false
  const handler = load('api/users/create.ts', {
    from: () => ({ select: () => ({ eq: field => ({
      maybeSingle: async () => ({ data: field === 'id' ? target : caller }),
    }) }) }),
    auth: {
      getUser: async () => ({ data: { user: { id: 'admin' } } }),
      admin: {
        getUserById: async () => ({ data: { user: { email } } }),
        updateUserById: async (id, input) => { changes.push(input); return {} },
      },
    },
    functions: { invoke: async (_, { body }) => {
      assert.equal(body.email, email)
      assert.equal(body.temp_password, changes.at(-1).password)
      return { data: { ok: sent } }
    } },
  }).default
  const request = { method: 'POST', headers: { authorization: 'Bearer test' },
    body: { action: 'resend', userId: '1', expectedEmail: email } }
  const run = () => handler(request, { setHeader() {}, status: status => ({ json: body => ({ status, body }) }) })
  assert.equal((await run()).status, 403)
  caller.role = 'admin'
  target.is_active = false
  assert.equal((await run()).status, 403)
  target.is_active = true
  request.body.expectedEmail = 'outro@example.com'
  assert.equal((await run()).status, 409)
  assert.equal(changes.length, 0)
  request.body.expectedEmail = email
  assert.match((await run()).body.error, /invalidada/)
  sent = true
  assert.deepEqual(await run(), { status: 200, body: { ok: true } })
  assert.ok(changes[1].user_metadata.must_change_password)
  assert.notEqual(changes[0].password, changes[1].password)
})
