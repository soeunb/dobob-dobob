// 알림(푸시) 설정을 한 번에 한다: npm run setup:push
// 열쇠는 이 컴퓨터에서 만들어 Supabase에 바로 넣고, 화면에는 공개해도 되는 값만 보여준다.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const SQL_FILE = 'setup-push.local.sql';
const MIGRATION = 'supabase/migrations/20261224_010000_memo_reminder_push.sql';

function supabase(args) {
  // 윈도우의 npx는 셸로만 실행된다. 비밀 값은 인자로 넘기지 않는다.
  const result = spawnSync('npx', ['--yes', 'supabase@latest', ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    throw new Error(`실패했어요: supabase ${args[0]} ${args[1] ?? ''}`);
  }
}

function findProjectRef() {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue;
    const match = readFileSync(file, 'utf8').match(/VITE_SUPABASE_URL\s*=\s*["']?https:\/\/([a-z0-9]{20})\.supabase\.co/);
    if (match) return match[1];
  }
  return '';
}

function createVapidKeys() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y, d } = privateKey.export({ format: 'jwk' });
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, 'base64url'),
    Buffer.from(y, 'base64url'),
  ]).toString('base64url');
  return { publicKey, privateKey: d };
}

const readline = createInterface({ input: process.stdin, output: process.stdout });
let projectRef = findProjectRef();
if (!projectRef) {
  const answer = await readline.question('Supabase 프로젝트 주소 (https://xxxx.supabase.co): ');
  projectRef = answer.match(/[a-z0-9]{20}/)?.[0] ?? '';
}
if (!projectRef) {
  console.error('프로젝트 주소를 알 수 없어요.');
  process.exit(1);
}
const email = (await readline.question('알림 서버에 등록할 연락용 이메일: ')).trim();
readline.close();
if (!/^\S+@\S+\.\S+$/.test(email)) {
  console.error('이메일 형식이 아니에요.');
  process.exit(1);
}

const keys = createVapidKeys();
const cronSecret = randomBytes(32).toString('hex');
const tempDir = mkdtempSync(join(tmpdir(), 'dobab-'));

try {
  console.log('\n1/3 Supabase에 로그인해요. 브라우저가 열리면 승인해주세요.');
  supabase(['login']);

  console.log('\n2/3 알림 열쇠를 Supabase에 넣어요.');
  const envFile = join(tempDir, 'push.env');
  writeFileSync(envFile, [
    `VAPID_SUBJECT=mailto:${email}`,
    `VAPID_PUBLIC_KEY=${keys.publicKey}`,
    `VAPID_PRIVATE_KEY=${keys.privateKey}`,
    `CRON_SECRET=${cronSecret}`,
    '',
  ].join('\n'), { mode: 0o600 });
  supabase(['secrets', 'set', '--env-file', envFile, '--project-ref', projectRef]);

  console.log('\n3/3 알림 보내는 서버 코드를 올려요.');
  supabase(['functions', 'deploy', 'send-push', '--project-ref', projectRef, '--use-api']);
  // 예약 작업은 로그인한 사용자가 아니라서 x-cron-secret으로 확인한다.
  supabase(['functions', 'deploy', 'process-memo-reminders', '--project-ref', projectRef, '--use-api', '--no-verify-jwt']);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

writeFileSync(SQL_FILE, `-- Supabase SQL Editor에 전부 붙여넣고 Run. 비밀 값이 있으니 다른 사람에게 보내지 마세요.
do $$
declare
  secret record;
  existing_id uuid;
begin
  for secret in
    select * from (values
      ('dobab_functions_url', 'https://${projectRef}.supabase.co/functions/v1'),
      ('dobab_cron_secret', '${cronSecret}')
    ) as secrets(name, value)
  loop
    select id into existing_id from vault.secrets where name = secret.name;
    if existing_id is null then
      perform vault.create_secret(secret.value, secret.name);
    else
      perform vault.update_secret(existing_id, secret.value);
    end if;
  end loop;
end $$;

${readFileSync(MIGRATION, 'utf8')}`, { mode: 0o600 });

console.log(`
끝났어요! 이제 두 가지만 직접 해주세요.

[1] Vercel → 프로젝트 → Settings → Environment Variables에 추가하고 다시 배포(Redeploy)
    이름: VITE_VAPID_PUBLIC_KEY
    값:   ${keys.publicKey}

[2] ${SQL_FILE} 파일 내용을 Supabase SQL Editor에 붙여넣고 Run
    실행한 뒤에는 이 파일을 지워도 돼요.
`);
