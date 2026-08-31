import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const banned = [
  'Ativar notificação',
  'No Android, dá pra mostrar o tempo também como notificação',
  'timerNotification',
  'requestTimerNotificationPermission',
  'syncTimerNotification',
  'isTimerNotificationPreferred',
]

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, acc)
    else if (/\.test\.(ts|tsx|js)$/.test(name)) continue
    else if (/\.(ts|tsx|js|css|html|json|webmanifest)$/.test(name)) acc.push(full)
  }
  return acc
}

const files = walk(join(root, 'src')).concat(
  join(root, 'index.html'),
  join(root, 'public/sw.js'),
  join(root, 'public/manifest.webmanifest'),
)

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  for (const needle of banned) {
    assert.equal(
      text.includes(needle),
      false,
      `${file} still mentions Android notification card code: ${needle}`,
    )
  }
}
