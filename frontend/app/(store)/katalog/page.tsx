import { Catalog, catalogMetadata, type Search } from "@/features/store/catalog";

interface Props {
  searchParams: Search;
}

export const generateMetadata = ({ searchParams }: Props) => catalogMetadata(searchParams);

export default function CatalogPage({ searchParams }: Props) {
  return <Catalog search={searchParams} />;
}
