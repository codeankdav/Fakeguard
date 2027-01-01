import { inspectVerificationConfiguration } from './providers.ts';
import { requireRedisNamespaceForVerification } from '../../lib/redis-namespace.ts';

const PREVIEW_HOST = 'ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech';
export const verificationTables = ['verification_results', 'verification_claims', 'verification_evidence', 'verification_citations'];
export function previewDatabaseTarget(raw: string | undefined) {
  try {
    const url = new URL(raw ?? '');
    const allowed = [PREVIEW_HOST, PREVIEW_HOST.replace('.c-5.', '-pooler.c-5.')];
    return ['postgres:', 'postgresql:'].includes(url.protocol) && allowed.includes(url.hostname) &&
      url.pathname === '/neondb' && decodeURIComponent(url.username) === 'neondb_owner' &&
      url.searchParams.getAll('sslmode').length === 1 && url.searchParams.get('sslmode') === 'verify-full' &&
      !['host','user','database','dbname'].some(key => url.searchParams.has(key));
  } catch { return false; }
}
export function verificationConfigurationChecks(env: NodeJS.ProcessEnv = process.env) {
  const config = inspectVerificationConfiguration({...env, TRUSTSHIELD_VERIFICATION_ENABLED: 'true'});
  let namespace = false;
  try { requireRedisNamespaceForVerification(env); namespace = true; } catch { /* fail closed */ }
  const revision = /^[a-f0-9]{40}$/i.test(env.VERCEL_GIT_COMMIT_SHA ?? "") ? env.VERCEL_GIT_COMMIT_SHA!.slice(0, 12) : "unavailable";
  return { retrievalRevision: "authority-comparison-v3", servingRevision: revision, feature: env.TRUSTSHIELD_VERIFICATION_ENABLED === 'true' ? 'enabled' : 'disabled',
    providerCredentials: config.missing.some(name => name.includes('KEY') || name.includes('credentials')) ? 'missing' : 'configured; not yet exercised',
    atomicBudget: env.VERIFICATION_BUDGET_ATOMIC === 'true' ? 'configured; live reservation required' : 'disabled',
    dedicatedNamespace: namespace ? 'configured' : 'missing or unsafe',
    providerQuota: 'Check the provider account: configuration does not establish free quota',
  };
}
