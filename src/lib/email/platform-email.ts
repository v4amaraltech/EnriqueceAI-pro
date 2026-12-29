import { Resend } from 'resend';

const DISPLAY_NAME = 'EnriqueceAI';
const DEFAULT_FROM_ADDRESS = 'noreply@v4companyamaral.com';

/**
 * Platform sender for Resend. Override with PLATFORM_EMAIL_FROM
 * (full `Name <addr@domain>` or bare address). Display name stays EnriqueceAI
 * when only an address is provided.
 */
export function getPlatformFromEmail(): string {
  const raw = process.env.PLATFORM_EMAIL_FROM?.trim();
  if (raw) {
    return raw.includes('<') ? raw : `${DISPLAY_NAME} <${raw}>`;
  }
  return `${DISPLAY_NAME} <${DEFAULT_FROM_ADDRESS}>`;
}

/** Domain used in synthetic Message-IDs when the sender address has none. */
export function getPlatformEmailDomain(): string {
  const from = getPlatformFromEmail();
  const match = from.match(/@([^>\s]+)/);
  return match?.[1] ?? 'v4companyamaral.com';
}

function getResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY environment variable is not set');
  return new Resend(apiKey);
}

interface SendPlatformEmailParams {
  to: string;
  subject: string;
  html: string;
}

/**
 * Send email from the platform address (noreply@v4companyamaral.com by default)
 * via Resend. Use this for system notifications, feedback emails, and other
 * platform communications. Does NOT depend on user's Gmail connection.
 */
export async function sendPlatformEmail(params: SendPlatformEmailParams): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await getResend().emails.send({
      from: getPlatformFromEmail(),
      to: params.to,
      subject: params.subject,
      html: params.html,
    });

    if (error) {
      console.error('[platform-email] Resend error:', error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[platform-email] Unexpected error:', message);
    return { success: false, error: message };
  }
}
