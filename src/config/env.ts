import { z } from 'zod';

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  // Local default; production Coolify sets the live host. getAppUrl() also
  // falls back to https://enriqueceai.v4companyamaral.com when NODE_ENV=production.
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  HUBSPOT_CLIENT_ID: z.string().min(1).optional(),
  HUBSPOT_CLIENT_SECRET: z.string().min(1).optional(),
  PIPEDRIVE_CLIENT_ID: z.string().min(1).optional(),
  PIPEDRIVE_CLIENT_SECRET: z.string().min(1).optional(),
  GCAL_CLIENT_ID: z.string().min(1).optional(),
  GCAL_CLIENT_SECRET: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  // Optional in the shared schema so getEnv() doesn't throw for routes that
  // don't need it. CRON_SECRET was the ONLY required var, yet cron routes read
  // process.env.CRON_SECRET directly (via verifyCronSecret) — so requiring it
  // here protected nothing at the cron sites while breaking unrelated routes
  // (SSE proxy, Apollo key, Evolution service) with an opaque "Invalid
  // environment variables" 500 whenever it was unset/too short. The length
  // guarantee that matters is enforced where the secret is actually used.
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters').optional(),
  SENTRY_DSN: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
  LEMIT_API_URL: z.string().url().optional(),
  LEMIT_API_TOKEN: z.string().min(1).optional(),
  APOLLO_API_KEY: z.string().min(1).optional(),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .length(64)
    .regex(/^[0-9a-f]+$/i)
    .optional(),
  EVOLUTION_API_URL: z.string().url().optional(),
  EVOLUTION_API_KEY: z.string().min(1).optional(),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  // Provedor do JEV: typesafe (padrão) ou openrouter. String livre de propósito: valor
  // desconhecido ou vazio cai em typesafe (resolveJevProviderName), sem derrubar getEnv().
  JEV_PROVIDER: z.string().optional(),
  // Piloto de escuta ao vivo. Só o servidor lê a chave. Nunca usar NEXT_PUBLIC_.
  ASSEMBLYAI_API_KEY: z.string().min(1).optional(),
  ASSEMBLYAI_STREAMING_REGION: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['eu', 'us']).optional(),
  ),
  // T3: Previously unvalidated env vars (used via process.env directly)
  KOMMO_CLIENT_ID: z.string().min(1).optional(),
  KOMMO_CLIENT_SECRET: z.string().min(1).optional(),
  RDSTATION_CLIENT_ID: z.string().min(1).optional(),
  RDSTATION_CLIENT_SECRET: z.string().min(1).optional(),
  API4COM_WEBHOOK_SECRET: z.string().min(1).optional(),
  // BRL per-minute rate used to compute calls.cost. Mobile and landline are
  // billed differently by API4COM, so each has its own env var. When either
  // is unset, the matching call's cost stays NULL (no fake zeros).
  API4COM_PRICE_PER_MIN_MOBILE_BRL: z.coerce.number().nonnegative().optional(),
  API4COM_PRICE_PER_MIN_LANDLINE_BRL: z.coerce.number().nonnegative().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  APOLLO_WEBHOOK_SECRET: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Override platform Resend sender (`Name <addr>` or bare address). Default: EnriqueceAI <noreply@v4companyamaral.com>. */
  PLATFORM_EMAIL_FROM: z.string().min(1).optional(),
  /**
   * Kommo redirect_uri for token *refresh* only when credentials lack a stored
   * URI (pre-cutover). Does NOT affect authorize/exchange (those use
   * NEXT_PUBLIC_APP_URL). Keep as the old callback until managers Reconectar;
   * then remove.
   */
  KOMMO_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  // WhatsApp-native dialer voice microservice (Epic 7). Server-only — the API
  // key is never exposed to the browser; all calls go through Server Actions.
  WACALLS_BASE_URL: z.string().url().optional(),
  WACALLS_API_KEY: z.string().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

let _env: Env | undefined;

export function getEnv(): Env {
  if (!_env) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
      throw new Error('Invalid environment variables');
    }
    _env = parsed.data;
  }
  return _env;
}
