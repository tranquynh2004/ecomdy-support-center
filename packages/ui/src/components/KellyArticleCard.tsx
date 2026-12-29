export interface KellyArticleCardProps {
  title: string;
  summary: string;
  href: string;
  headingLevel?: 2 | 3 | 4;
}

export function KellyArticleCard({
  title,
  summary,
  href,
  headingLevel = 3,
}: KellyArticleCardProps) {
  const Heading = ({ 2: 'h2', 3: 'h3', 4: 'h4' } as const)[headingLevel];

  return (
    <a className="kelly-article-card" href={href}>
      <Heading className="kelly-article-card__title">{title}</Heading>
      <p className="kelly-article-card__summary">{summary}</p>
    </a>
  );
}
