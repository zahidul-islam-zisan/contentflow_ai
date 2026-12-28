import 'dotenv/config';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import type { PrismaService } from '../../src/database/prisma.service.js';

const execFileAsync = promisify(execFile);

export function resolveTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }

  const devUrl = process.env.DATABASE_URL;
  if (!devUrl) {
    throw new Error(
      'TEST_DATABASE_URL or DATABASE_URL must be configured to run PostgreSQL integration tests.',
    );
  }

  const parsed = new URL(devUrl);
  const currentDb = parsed.pathname.replace(/^\//, '');
  const testDbName = currentDb.endsWith('_test')
    ? currentDb
    : `${currentDb || 'contentflow'}_test`;

  parsed.pathname = `/${testDbName}`;
  const resolved = parsed.toString();

  if (resolved === devUrl) {
    throw new Error(
      'Refusing to run destructive test cleanup on the primary DATABASE_URL.',
    );
  }

  return resolved;
}

export async function ensureTestDatabaseReady(
  testDatabaseUrl: string,
): Promise<void> {
  const target = new URL(testDatabaseUrl);
  const dbName = target.pathname.replace(/^\//, '');
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Unsafe test database name: "${dbName}"`);
  }

  const adminUrl = new URL(testDatabaseUrl);
  adminUrl.pathname = '/postgres';

  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName],
    );
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }

  await execFileAsync(
    process.execPath,
    ['./node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    },
  );
}

export async function cleanTestDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.webhookEventLog.deleteMany();
    await tx.aiGenerationRun.deleteMany();
    await tx.automationLog.deleteMany();
    await tx.knowledgeChunk.deleteMany();
    await tx.knowledgeSource.deleteMany();
    await tx.message.deleteMany();
    await tx.conversation.deleteMany();
    await tx.messagingChannel.deleteMany();
    await tx.publicationMetricSnapshot.deleteMany();
    await tx.publishingJob.deleteMany();
    await tx.notification.deleteMany();
    await tx.workspacePreference.deleteMany();
    await tx.socialAccount.deleteMany();
    await tx.websiteIntegration.deleteMany();
    await tx.contentMedia.deleteMany();
    await tx.contentVariant.deleteMany();
    await tx.content.updateMany({ data: { currentVersionId: null } });
    await tx.contentVersion.deleteMany();
    await tx.content.deleteMany();
    await tx.mediaAsset.deleteMany();
    await tx.refreshSession.deleteMany();
    await tx.user.deleteMany();
  });
}
