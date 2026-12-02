/**
 * Provedores de e-mail gratuitos/de consumo. Um domínio destes NUNCA vale como "domínio da blacklist" na importação:
 * bloquear `gmail.com` derrubaria todo lead que usa e-mail pessoal. O e-mail DESCADASTRADO (`email_suppressions`)
 * continua valendo para o endereço exato. Comparação por domínio exato, em minúsculas.
 */
export const FREE_EMAIL_PROVIDER_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'outlook.com',
  'outlook.com.br',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.br',
  'ymail.com',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'globo.com',
  'globomail.com',
  'ig.com.br',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'zipmail.com.br',
  'r7.com',
]);

export const isFreeEmailProviderDomain = (domain: string): boolean => FREE_EMAIL_PROVIDER_DOMAINS.has(domain.trim().toLowerCase());
