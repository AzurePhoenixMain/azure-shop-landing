export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Безопасный рендер многострочного пользовательского текста:
 * 1) Всегда сначала экранирует HTML-символы (сырой HTML никогда не исполняется);
 * 2) Превращает `## Заголовок` в <h2>, списки `- пункт` в <ul><li>, абзацы в <p>.
 */
export function renderStructuredText(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  const blocks = normalized.split(/\n{2,}/);
  const htmlParts: string[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) continue;

    if (lines.length === 1 && lines[0]!.startsWith('## ')) {
      const heading = escapeHtml(lines[0]!.slice(3).trim());
      htmlParts.push(`<h2>${heading}</h2>`);
      continue;
    }

    const allBullets = lines.every((line) => line.startsWith('- '));
    if (allBullets) {
      const items = lines.map((line) => `<li>${escapeHtml(line.slice(2).trim())}</li>`).join('');
      htmlParts.push(`<ul>${items}</ul>`);
      continue;
    }

    const joined = lines.map((line) => escapeHtml(line)).join('<br>');
    htmlParts.push(`<p>${joined}</p>`);
  }

  return htmlParts.join('\n');
}
