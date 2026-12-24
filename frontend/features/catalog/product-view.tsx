import { PageHeader, Table } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { Product, Variant } from "@/types/api";

export const size = (v: Variant) =>
  [v.length_mm, v.width_mm, v.height_mm].some(Boolean)
    ? `${[v.length_mm, v.width_mm, v.height_mm].map((side) => side ?? "?").join(" × ")} mm`
    : "Kiritilmagan";

/** Xodim uchun: faqat ko'rish. */
export function ProductView({ product }: { product: Product }) {
  return (
    <>
      <PageHeader title={product.name} />
      <p className="mb-4 text-muted">
        {[product.category_name, product.brand_name, product.model].filter(Boolean).join(", ")}
      </p>
      {product.images.length > 0 && (
        <div className="mb-5 flex gap-3 overflow-x-auto">
          {product.images.map((image) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={image.id} src={image.url} alt={product.name} className="h-48 rounded-card object-cover" />
          ))}
        </div>
      )}
      {product.description && <p className="mb-5 max-w-prose whitespace-pre-line">{product.description}</p>}
      <Table head={["SKU", "Rang", "Material", "O'lcham", "Narx"]}>
        {product.variants.map((variant) => (
          <tr key={variant.id}>
            <td>{variant.sku}</td>
            <td>{variant.color || "Kiritilmagan"}</td>
            <td>{variant.material || "Kiritilmagan"}</td>
            <td>{size(variant)}</td>
            <td className="font-semibold tabular-nums">
              {formatMoney(variant.price)}
              {variant.branch_prices.map((entry) => (
                <span key={entry.branch} className="block text-xs font-normal text-muted">
                  {entry.branch_name}: {formatMoney(entry.price ?? 0)}
                </span>
              ))}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
