import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticlePage } from '../../../../features/help/article-page';
import { getArticle, getCategories } from '../../../../lib/help-api';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getArticle((await params).slug);
  if (!article) notFound();
  return { title: article.title, description: article.summary };
}

export default async function HelpArticlePage({ params }: Props) {
  const [article, categories] = await Promise.all([
    getArticle((await params).slug),
    getCategories(),
  ]);
  if (!article) notFound();
  return <ArticlePage article={article} categories={categories} />;
}
