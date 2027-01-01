import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('app shell', () => {
  it('serves the MindReplica v3 document title and React mount node', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    assert.match(html, /<title>MindReplica v3<\/title>/)
    assert.match(html, /id="root"/)
    assert.match(html, /src="\/src\/main.jsx"/)
  })

  it('keeps the Anthropic key on the server in the example env file', () => {
    const example = readFileSync(join(root, '.env.example'), 'utf8')
    assert.match(example, /^ANTHROPIC_API_KEY=$/m)
    assert.doesNotMatch(example, /sk-/)
  })
})
