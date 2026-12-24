"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { DataState, Pager, Table } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Page, PriceChange } from "@/types/api";

export function PriceHistory({ productId }: { productId: number }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["product", String(productId), "prices", page],
    queryFn: () => api<Page<PriceChange>>(`products/${productId}/price-history/?page=${page}`),
  });
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">Narx tarixi</h2>
      <DataState query={query}>
        <Table head={["Sana", "Variant", "Qayerda", "Eski narx", "Yangi narx", "Kim"]}>
          {query.data?.results.map((row) => (
            <tr key={row.id}>
              <td className="whitespace-nowrap tabular-nums">{formatDateTime(row.created_at)}</td>
              <td>{row.sku}</td>
              <td>{row.is_online ? "Onlayn do'kon" : (row.branch_name ?? "Umumiy")}</td>
              <td className="tabular-nums">{row.old_price ? formatMoney(row.old_price) : "Yo'q"}</td>
              <td className="font-semibold tabular-nums">{row.new_price ? formatMoney(row.new_price) : "Umumiy narxga qaytdi"}</td>
              <td>{row.actor_name}</td>
            </tr>
          ))}
        </Table>
        <Pager data={query.data} page={page} onPage={setPage} />
      </DataState>
    </section>
  );
}
