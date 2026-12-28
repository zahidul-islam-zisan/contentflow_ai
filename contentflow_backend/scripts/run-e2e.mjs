import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const rootDir = process.cwd();
const vitestBin = path.join(rootDir, 'node_modules', 'vitest', 'vitest.mjs');
const cliArgs = process.argv.slice(2);

async function discoverE2eFiles() {
  const testDir = path.join(rootDir, 'test');
  const entries = await fs.readdir(testDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.e2e-spec.ts'))
    .map((e) => `test/${e.name}`)
    .sort();
}

const requestedFiles = cliArgs.filter((arg) => !arg.startsWith('-'));
const extraFlags = cliArgs.filter((arg) => arg.startsWith('-'));
const hasPoolFlag = extraFlags.some(
  (arg) => arg === '--pool' || arg.startsWith('--pool='),
);
const runnerFlags = hasPoolFlag
  ? ['--no-isolate']
  : ['--pool=threads', '--no-isolate'];
const targetFiles =
  requestedFiles.length > 0 ? requestedFiles : await discoverE2eFiles();

const WIN_FASTFAIL_EXIT = 3221226505;
const WIN_FASTFAIL_SIGNED = -1073740791;
const MAX_WIN_NATIVE_ATTEMPTS = 3;

let passedFiles = 0;

for (const file of targetFiles) {
  console.log(`\n==> E2E [${passedFiles + 1}/${targetFiles.length}]: ${file}`);
  let result;
  for (let attempt = 1; attempt <= MAX_WIN_NATIVE_ATTEMPTS; attempt += 1) {
    result = spawnSync(
      process.execPath,
      [
        // Mitigate V8/Node 24 Windows worker_threads exits with Prisma 7 WASM runtime.
        '--wasm-jitless',
        vitestBin,
        'run',
        '--config',
        './vitest.config.e2e.ts',
        ...runnerFlags,
        file,
        ...extraFlags,
      ],
      {
        cwd: rootDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
        env: process.env,
      },
    );

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);

    const isWinFastfail =
      process.platform === 'win32' &&
      (result.status === WIN_FASTFAIL_EXIT ||
        result.status === WIN_FASTFAIL_SIGNED);

    if (result.status === 0 || !isWinFastfail || attempt === MAX_WIN_NATIVE_ATTEMPTS) {
      break;
    }

    console.warn(
      `[run-e2e] Retrying ${file} after Windows Node native exit 0xC0000409 (attempt ${attempt + 1}/${MAX_WIN_NATIVE_ATTEMPTS})`,
    );
  }

  if (!result || result.status !== 0) {
    console.error(
      `E2E runner failed on ${file} (status=${result?.status}, signal=${result?.signal ?? 'none'})`,
    );
    process.exit(result?.status ?? 1);
  }
  passedFiles += 1;
}

console.log(
  `\nE2E Summary: ${passedFiles}/${targetFiles.length} E2E test files passed cleanly.`,
);
