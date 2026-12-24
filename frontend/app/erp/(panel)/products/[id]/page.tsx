"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";

import { DataState } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { PriceHistory } from "@/features/catalog/price-history";
import { ProductEditor } from "@/features/catalog/product-editor";
import { ProductImages } from "@/features/catalog/product-images";
import { ProductView } from "@/features/catalog/product-view";
import { ProductChannelPosts } from "@/features/telegram/channel";
import { api } from "@/lib/api";
import type { Product } from "@/types/api";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const isAdmin = useAuth().user?.role === "super_admin";
  const query = useQuery({ queryKey: ["product", id], queryFn: () => api<Product>(`products/${id}/`) });
  return (
    <DataState query={query}>
      {query.data &&
        (isAdmin ? (
          <>
            <ProductEditor product={query.data} />
            <ProductImages product={query.data} />
            <ProductChannelPosts product={query.data} />
            <PriceHistory productId={query.data.id} />
          </>
        ) : (
          <ProductView product={query.data} />
        ))}
    </DataState>
  );
}
