import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'

test('reading studio is wired into the letter surface', async () => {
  const [letter, css] = await Promise.all([readFile('src/Letter.tsx', 'utf8'), readFile('src/paper.css', 'utf8')])
  assert.match(letter, /ReadingStudioPanel/)
  assert.match(letter, /prev && <ReadingStudioPanel/)
  assert.match(css, /\.reading-studio/)
})
