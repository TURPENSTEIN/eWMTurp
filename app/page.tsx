import fs from 'node:fs';
import path from 'node:path';
import EwmtShell from '@/components/EwmtShell';

function getEwmtBodyMarkup(): string {
  const htmlPath = path.join(process.cwd(), 'public', 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const bodyOpenMatch = html.match(/<body>/i);
  const scriptsStartMatch = html.match(/<script\s+src="\.\/js\/00-dom\.js"/i);

  if (!bodyOpenMatch || bodyOpenMatch.index === undefined) {
    return '';
  }

  const start = bodyOpenMatch.index + bodyOpenMatch[0].length;
  const end =
    scriptsStartMatch && scriptsStartMatch.index !== undefined
      ? scriptsStartMatch.index
      : html.lastIndexOf('</body>');

  return html.slice(start, end > start ? end : undefined).trim();
}

export default function HomePage() {
  const bodyHtml = getEwmtBodyMarkup();
  return <EwmtShell bodyHtml={bodyHtml} />;
}
