import { Badge } from "@/components/ui";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { AuditEntry } from "@/types/api";

export const actionLabels: Record<string, string> = {
  "auth.login": "Tizimga kirdi",
  "auth.login_failed": "Kirish rad etildi",
  "auth.password_change": "Parolini almashtirdi",
  "report.export": "Hisobotni yuklab oldi",
  "auth.2fa_enable": "Ikki bosqichli kirishni yoqdi",
  "auth.2fa_disable": "Ikki bosqichli kirishni o'chirdi",
  "user.2fa_reset": "Xodimning ikki bosqichli kirishini bekor qildi",
  "auth.telegram_link": "Telegram hisobini uladi",
  "auth.telegram_unlink": "Telegram hisobini uzdi",
  "telegram.product_post": "Mahsulotni kanalga joyladi",
  "telegram.store_post": "Do'kon postini kanalga joyladi",
  "user.create": "Xodim qo'shdi",
  "user.update": "Xodimni o'zgartirdi",
  "user.password_reset": "Xodim parolini yangiladi",
  "branch.create": "Filial qo'shdi",
  "branch.update": "Filialni o'zgartirdi",
  "warehouse.create": "Ombor qo'shdi",
  "warehouse.update": "Omborni o'zgartirdi",
  "category.create": "Kategoriya qo'shdi",
  "category.update": "Kategoriyani o'zgartirdi",
  "category.delete": "Kategoriyani o'chirdi",
  "brand.create": "Brend qo'shdi",
  "brand.update": "Brendni o'zgartirdi",
  "brand.delete": "Brendni o'chirdi",
  "product.create": "Mahsulot qo'shdi",
  "product.update": "Mahsulotni o'zgartirdi",
  "product.image_add": "Mahsulot rasmini qo'shdi",
  "product.image_delete": "Mahsulot rasmini o'chirdi",
  "supplier.create": "Yetkazib beruvchi qo'shdi",
  "supplier.update": "Yetkazib beruvchini o'zgartirdi",
  "purchase.create": "Kirim yaratdi",
  "purchase.update": "Kirimni o'zgartirdi",
  "purchase.confirm": "Kirimni tasdiqladi",
  "purchase.cancel": "Kirimni bekor qildi",
  "purchase.reverse": "Kirimni storno qildi",
  "purchase.file_add": "Kirimga fayl qo'shdi",
  "purchase.file_delete": "Kirim faylini o'chirdi",
  "writeoff.create": "Chiqim yaratdi",
  "writeoff.update": "Chiqimni o'zgartirdi",
  "writeoff.confirm": "Chiqimni tasdiqladi",
  "writeoff.cancel": "Chiqimni bekor qildi",
  "writeoff.reverse": "Chiqimni storno qildi",
  "stockcount.create": "Inventarizatsiya boshladi",
  "stockcount.update": "Inventarizatsiyani o'zgartirdi",
  "stockcount.confirm": "Inventarizatsiyani tasdiqladi",
  "stockcount.cancel": "Inventarizatsiyani bekor qildi",
  "stockcount.reverse": "Inventarizatsiyani storno qildi",
  "customer.create": "Xaridor qo'shdi",
  "customer.update": "Xaridorni o'zgartirdi",
  "sale.create": "Sotuv yaratdi",
  "sale.complete": "Sotuvni yakunladi",
  "sale.approve": "Chegirmani tasdiqladi",
  "sale.reject": "Chegirmani rad etdi",
  "sale.cancel": "Sotuvni bekor qildi",
  "sale.pay": "Qarz to'lovini oldi",
  "sale.payment_reverse": "To'lovni storno qildi",
  "sale.return": "Mahsulotni qaytarib oldi",
  "order.update": "Buyurtmani o'zgartirdi",
  "order.confirm": "Buyurtmani tasdiqladi",
  "order.advance": "Buyurtma bosqichini o'zgartirdi",
  "order.complete": "Buyurtmani yakunladi",
  "order.cancelled": "Buyurtmani bekor qildi",
  "order.returned": "Buyurtma qaytarildi",
  "store.update": "Do'kon sozlamalarini o'zgartirdi",
  "expense.create": "Xarajat kiritdi",
  "expense.reverse": "Xarajatni storno qildi",
  "supplierpayment.create": "Yetkazib beruvchiga to'ladi",
  "supplierpayment.reverse": "Yetkazib beruvchi to'lovini storno qildi",
  "cash.deposit": "Kassaga pul kiritdi",
  "cash.withdraw": "Kassadan pul oldi",
  "cash.move": "Hisoblar orasida pul o'tkazdi",
  "cash.close": "Kassani yopdi",
  "transfer.create": "Ko'chirish yaratdi",
  "transfer.update": "Ko'chirishni o'zgartirdi",
  "transfer.submit": "Ko'chirishni tasdiqqa yubordi",
  "transfer.approve": "Ko'chirishni tasdiqladi",
  "transfer.reject": "Ko'chirishni rad etdi",
  "transfer.prepare": "Ko'chirishni tayyorlay boshladi",
  "transfer.send": "Ko'chirishni jo'natdi",
  "transfer.receive": "Ko'chirishni qabul qildi",
  "transfer.cancel": "Ko'chirishni bekor qildi",
  "transfer.resolve": "Ko'chirish farqini hal qildi",
};

const fieldLabels: Record<string, string> = {
  username: "Login",
  full_name: "F.I.Sh.",
  phone: "Telefon",
  role: "Rol",
  is_active: "Holati",
  granted_permissions: "Ruxsatlar",
  assignments: "Ish joyi",
  name: "Nomi",
  code: "Kodi",
  kind: "Turi",
  address: "Manzil",
  manager_name: "Mas'ul xodim",
  category_name: "Kategoriya",
  brand_name: "Brend",
  model: "Modeli",
  variants: "Variantlar",
  items: "Mahsulotlar",
  note: "Izoh",
  is_online: "Onlayn do'konda",
  service_fee: "Yetkazish va yig'ish",
  delivery_method: "Olish usuli",
  subtotal: "Mahsulotlar summasi",
  work_hours: "Ish vaqti",
  telegram: "Telegram",
  instagram: "Instagram",
  about: "Biz haqimizda",
  delivery: "Yetkazib berish",
  returns: "Qaytarish",
  discount_limit: "Chegirma limiti",
  source_name: "Qayerdan",
  destination_name: "Qayerga",
};

const show = (value: unknown): string => {
  if (value === true) return "faol";
  if (value === false) return "nofaol";
  if (value === "" || value == null) return "bo'sh";
  if (Array.isArray(value)) return `${value.length} ta`;
  return String(value);
};

function summary({ action, changes }: AuditEntry): string {
  if (action === "auth.login_failed") return `Login: ${show(changes.username)}${changes.code ? " (parol to'g'ri, ilova kodi noto'g'ri)" : ""}`;
  if (typeof changes.reason === "string") return `Izoh: ${changes.reason}`;
  if (!action.endsWith(".update") && typeof changes.amount === "string") return formatMoney(changes.amount);
  if (action === "sale.create") return formatMoney(String(changes.total));
  if (!action.endsWith(".update")) return "";
  return Object.entries(changes)
    .filter(([key]) => key in fieldLabels)
    .map(([key, value]) => {
      const { old, new: next } = value as { old: unknown; new: unknown };
      return `${fieldLabels[key]}: ${show(old)} → ${show(next)}`;
    })
    .join("; ");
}

export function AuditList({ entries }: { entries: AuditEntry[] }) {
  return (
    <ul className="glass divide-y divide-line rounded-card">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3.5 text-sm">
          <time dateTime={entry.created_at} className="w-34 text-muted tabular-nums">
            {formatDateTime(entry.created_at)}
          </time>
          <span className="font-semibold">{entry.actor_name ?? "Noma'lum"}</span>
          <Badge tone={entry.action === "auth.login_failed" ? "danger" : "neutral"}>
            {actionLabels[entry.action] ?? entry.action}
          </Badge>
          {!entry.action.startsWith("auth.") && <span>{entry.object_label}</span>}
          <span className="min-w-0 basis-full break-words text-muted sm:basis-auto">{summary(entry)}</span>
        </li>
      ))}
    </ul>
  );
}
