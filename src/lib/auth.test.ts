import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AUTH_COOKIE,
  authTokenFor,
  evaluateAuth,
  passwordsMatch,
  readCookie,
  tokensMatch,
} from './auth'

test('evaluateAuth：生产环境没配口令时拒绝服务（fail closed）', () => {
  assert.equal(evaluateAuth('', true, undefined), 'unconfigured')
  assert.equal(evaluateAuth('', true, authTokenFor('anything')), 'unconfigured')
})

test('evaluateAuth：开发环境没配口令时直接放行', () => {
  assert.equal(evaluateAuth('', false, undefined), 'ok')
})

test('evaluateAuth：令牌匹配才放行，缺令牌/错令牌都是未授权', () => {
  const token = authTokenFor('correct horse')
  assert.equal(evaluateAuth('correct horse', true, token), 'ok')
  assert.equal(evaluateAuth('correct horse', true, undefined), 'unauthorized')
  assert.equal(evaluateAuth('correct horse', true, ''), 'unauthorized')
  assert.equal(evaluateAuth('correct horse', true, authTokenFor('wrong horse')), 'unauthorized')
  // 换了口令，旧令牌立刻失效
  assert.equal(evaluateAuth('new password', true, token), 'unauthorized')
})

test('authTokenFor：同一口令结果稳定，且令牌里不含口令明文', () => {
  const token = authTokenFor('my-secret-pass')
  assert.equal(token, authTokenFor('my-secret-pass'))
  assert.match(token, /^[0-9a-f]{64}$/)
  assert.equal(token.includes('my-secret-pass'), false)
})

test('tokensMatch / passwordsMatch：缺值、长度不同、空口令都安全返回 false', () => {
  assert.equal(tokensMatch(undefined, 'abc'), false)
  assert.equal(tokensMatch('abc', null), false)
  assert.equal(tokensMatch('abc', 'abcd'), false)
  assert.equal(tokensMatch('abc', 'abc'), true)
  assert.equal(passwordsMatch('x', ''), false)
  assert.equal(passwordsMatch('123456', '123456'), true)
  assert.equal(passwordsMatch('123457', '123456'), false)
})

test('readCookie：从 Cookie 请求头里精确取指定名字的值', () => {
  const header = `other=1; ${AUTH_COOKIE}=deadbeef; rag_qa_auth_extra=nope`
  assert.equal(readCookie(header, AUTH_COOKIE), 'deadbeef')
  assert.equal(readCookie(`foo=bar`, AUTH_COOKIE), null)
  assert.equal(readCookie(null, AUTH_COOKIE), null)
  assert.equal(readCookie('broken; nodot', AUTH_COOKIE), null)
})
