import { scrubEvolutionWebhook } from '@/lib/sentry/scrub-evolution-webhook';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      environment: process.env.NODE_ENV,
      enabled: !!process.env.SENTRY_DSN,
      beforeSend: scrubEvolutionWebhook,
      beforeSendTransaction: scrubEvolutionWebhook,
    });
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
      environment: process.env.NODE_ENV,
      enabled: !!process.env.SENTRY_DSN,
    });
  }
}

export const onRequestError = async (
  err: { digest?: string } & Error,
  request: { method: string; url: string; headers: Record<string, string> },
  context: { routerKind: string; routePath: string; routeType: string; renderSource: string },
) => {
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureException(err, {
    tags: {
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
    },
    extra: {
      method: request.method,
      url: request.url,
      digest: err.digest,
    },
  });
};
