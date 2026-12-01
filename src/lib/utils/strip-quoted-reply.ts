/** Remove o texto citado da resposta (linhas "> " e blocos "Em ... escreveu:"). */
export function stripQuotedReply(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*>/.test(line)) break;
    if (/^(em|on) .{6,120} (escreveu|wrote):\s*$/i.test(line.trim())) break;
    if (/^-{2,}\s*(original message|mensagem original)/i.test(line.trim())) break;
    out.push(line);
  }
  return out.join('\n').trim();
}
