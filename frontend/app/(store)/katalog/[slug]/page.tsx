import { Catalog, catalogMetadata, type Search } from "@/features/store/catalog";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Search;
}

export const generateMetadata = async ({ params, searchParams }: Props) => catalogMetadata(searchParams, (await params).slug);

export default async function CategoryPage({ params, searchParams }: Props) {
  return <Catalog search={searchParams} slug={(await params).slug} />;
}
