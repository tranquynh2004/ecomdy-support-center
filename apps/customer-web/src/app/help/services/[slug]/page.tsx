import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ServicePage } from '../../../../features/help/service-page';
import { getCategories, listArticles } from '../../../../lib/help-api';

interface Props {
  params: Promise<{ slug: string }>;
}

async function findCategory(params: Props['params']) {
  const { slug } = await params;
  const categories = await getCategories();
  return categories.find((category) => category.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await findCategory(params);
  return { title: category.name, description: category.description };
}

export default async function CategoryPage({ params }: Props) {
  const category = await findCategory(params);
  const articles = await listArticles({ category: category.slug });
  return (
    <ServicePage
      title={category.name}
      description={category.description}
      category={category.slug}
      articles={articles}
    />
  );
}
