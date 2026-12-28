import type { ReactNode } from 'react';
import { ArticleFigure, ArticleImage } from './article-figures';

const IMAGE = /^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)$/;
const LOCAL_IMAGE = /^\/articles\/[a-z0-9-]+\.(?:png|jpe?g|webp)$/;

const plain = (text: string) => text.replace(/\*\*|`/g, '');

export function headingId(text: string): string {
  return plain(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function headingsOf(body: string) {
  return body
    .split('\n')
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).trim())
    .map((heading) => ({ id: headingId(heading), label: plain(heading) }));
}

export function readMinutes(body: string): number {
  return Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}

function block(source: string, key: number): ReactNode {
  const lines = source.split('\n');
  const image = IMAGE.exec(source.trim());
  if (image) {
    const [, alt = '', src = '', caption] = image;
    if (src.startsWith('figure:'))
      return <ArticleFigure key={key} name={src.slice(7)} alt={alt} caption={caption} />;
    if (LOCAL_IMAGE.test(src))
      return <ArticleImage key={key} src={src} alt={alt} caption={caption} />;
    return null;
  }
  if (source.startsWith('## '))
    return (
      <h2 key={key} id={headingId(source.slice(3))}>
        {inline(source.slice(3))}
      </h2>
    );
  if (lines.every((line) => line.startsWith('- ')))
    return (
      <ul key={key}>
        {lines.map((line, index) => (
          <li key={index}>{inline(line.slice(2))}</li>
        ))}
      </ul>
    );
  if (lines.every((line) => /^\d+\. /.test(line)))
    return (
      <ol key={key}>
        {lines.map((line, index) => (
          <li key={index}>{inline(line.replace(/^\d+\. /, ''))}</li>
        ))}
      </ol>
    );
  return <p key={key}>{inline(source)}</p>;
}

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {text
        .replace(/\r\n/g, '\n')
        .trim()
        .split(/\n{2,}/)
        .map(block)}
    </>
  );
}
