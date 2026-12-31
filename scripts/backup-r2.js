// npm run backup:r2: every R2 bucket on the account, each in its own folder,
// in ~/Downloads/r2-<date>. or anywhere rclone can write:
//   npm run backup:r2 -- ~/Backups/r2
//   npm run backup:r2 -- hetzner:Backups/r2
// copy, never sync: nothing already in the target is ever deleted. needs an
// rclone remote named r2 (s3, provider Cloudflare, a read-only R2 token)
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

const target = process.argv[2] || join(homedir(), 'Downloads', `r2-${new Date().toLocaleDateString('sv-SE')}`)

const remotes = execFileSync('rclone', ['listremotes'], { encoding: 'utf8' }).split('\n')
if (!remotes.includes('r2:')) {
  console.error('no rclone remote named r2. make one: rclone config (type s3, provider Cloudflare,\n' +
    'a read-only R2 API token, endpoint https://<account-id>.r2.cloudflarestorage.com)')
  process.exit(1)
}

// a remote made for one bucket (an endpoint ending in its name, or a token
// scoped to it) lists nothing here, and a copy of nothing looks like success
const buckets = execFileSync('rclone', ['lsd', 'r2:'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
if (!buckets.length) {
  console.error('the r2 remote sees no buckets. its endpoint should end at .r2.cloudflarestorage.com,\n' +
    'with no bucket name after it, and its token should read every bucket')
  process.exit(1)
}

execFileSync('rclone', ['copy', 'r2:', target, '--progress'], { stdio: 'inherit' })
console.log(`\nsaved ${target}`)
