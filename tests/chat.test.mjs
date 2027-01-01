import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/chat.js'

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(key, value) {
      this.headers[key] = value
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
  }
}

describe('api/chat handler', () => {
  const originalFetch = globalThis.fetch
  const originalKey = process.env.ANTHROPIC_API_KEY

  afterEach(() => {
    globalThis.fetch = originalFetch
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY
    else process.env.ANTHROPIC_API_KEY = originalKey
  })

  it('rejects non-POST requests', async () => {
    const res = mockRes()
    await handler({ method: 'GET' }, res)
    assert.equal(res.statusCode, 405)
    assert.deepEqual(res.body, { error: 'Method not allowed' })
  })

  it('returns 500 when ANTHROPIC_API_KEY is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const res = mockRes()
    await handler({ method: 'POST', body: { messages: [] } }, res)
    assert.equal(res.statusCode, 500)
    assert.match(res.body.error, /ANTHROPIC_API_KEY/)
  })

  it('forwards a successful Anthropic response', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'
    let captured
    globalThis.fetch = async (url, options) => {
      captured = { url, options }
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: [{ type: 'text', text: 'hello' }] }),
      }
    }

    const res = mockRes()
    await handler({
      method: 'POST',
      body: {
        system: 'You are a test.',
        messages: [{ role: 'user', content: 'Hi' }],
      },
    }, res)

    assert.equal(res.statusCode, 200)
    assert.equal(res.body.content[0].text, 'hello')
    assert.equal(captured.url, 'https://api.anthropic.com/v1/messages')
    assert.equal(captured.options.headers['x-api-key'], 'test-key')
    assert.equal(captured.options.headers['anthropic-version'], '2023-06-01')
    const sent = JSON.parse(captured.options.body)
    assert.equal(sent.model, 'claude-sonnet-4-20250514')
    assert.equal(sent.max_tokens, 700)
    assert.equal(sent.system, 'You are a test.')
    assert.deepEqual(sent.messages, [{ role: 'user', content: 'Hi' }])
  })

  it('uses the model and max_tokens from the request body when provided', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'
    let captured
    globalThis.fetch = async (_url, options) => {
      captured = options
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: [] }),
      }
    }

    const res = mockRes()
    await handler({
      method: 'POST',
      body: {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 500,
        messages: [{ role: 'user', content: 'Hi' }],
      },
    }, res)

    assert.equal(res.statusCode, 200)
    const sent = JSON.parse(captured.body)
    assert.equal(sent.max_tokens, 500)
  })

  it('forwards Anthropic error status and message', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'invalid x-api-key' } }),
    })

    const res = mockRes()
    await handler({ method: 'POST', body: { messages: [] } }, res)
    assert.equal(res.statusCode, 401)
    assert.deepEqual(res.body, { error: 'invalid x-api-key' })
  })

  it('returns 500 when the Anthropic request throws', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'
    globalThis.fetch = async () => {
      throw new Error('network down')
    }

    const res = mockRes()
    await handler({ method: 'POST', body: { messages: [] } }, res)
    assert.equal(res.statusCode, 500)
    assert.deepEqual(res.body, { error: 'network down' })
  })
})
