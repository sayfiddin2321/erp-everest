# EVEREST MEBEL — Master Design System v2.0

Do'kon (`/`), ERP (`/erp`) va Telegram Mini App (`/tg`) bitta Next.js kod bazasida yashaydi va yagona dizayn tokenlaridan foydalanadi.
Barcha komponentlarning jonli **Light va Dark** ko'rinishlari yonma-yon: **`/dizayn`** sahifasida (qidiruv tizimlaridan yopilgan).

**Brend:** EVEREST MEBEL • **Shior:** *Sifat. Stil. Ishonch.*
**Yo'nalish:** Premium Modern Furniture E-Commerce • Modern Minimalism • Balanced Glassmorphism • Enterprise Dashboard UI.

## 1. Rang tokenlari

Yagona manba: `frontend/app/globals.css`. Komponentlarda to'g'ridan-to'g'ri hex rang yozilmaydi, faqat semantik tokenlar (`bg-surface`, `text-muted`, `border-line`, `bg-brand`, `text-accent`).

| Token | Light | Dark | Vazifasi |
|---|---|---|---|
| `brand` | `#E51D2A` | `#E51D2A` | Everest Red — asosiy tugma, faol menyu, chegirma belgisi |
| `brand-press` | `#B51220` | `#B51220` | Dark Red — hover / bosilgan holat, aksiya bloki |
| `accent` | `#E51D2A` | `#F02735` | Urg'u matn, ikonka, faol holat chizig'i |
| `canvas` | `#F6F6F8` | `#121315` | Asosiy sahifa foni |
| `surface` | `#FFFFFF` | `#1C1E22` | Karta, tepa menyu, forma konteyneri |
| `raised` | `#FFFFFF` | `#25282D` | Ko'tarilgan yuzalar, dropdown, toast |
| `subtle` | `#EEEEF1` | `#262930` | Hover foni, neytral pill va badge |
| `line` | `#E7E7EB` | `#33363D` | Asosiy ajratuvchi chiziq va karta chegarasi |
| `edge` | `#D3D4DA` | `#464A53` | Kuchaytirilgan chegara va input chegarasi |
| `ink` | `#202124` | `#FFFFFF` | Asosiy matn |
| `muted` | `#686C75` | `#A6A8AE` | Ikkinchi darajali matn (WCAG AA 4.5:1+ kontrast) |
| `shell` | `#18191D` | `#16171A` | Footer, ERP sidebar va korporativ blok |
| `success` | `#0D6B52` | `#63D2AB` | Muvaffaqiyat, omborda mavjud |
| `danger` | `#B3261E` | `#FF938B` | Xato, tugagan, o'chirish |
| `teal` / `gold` / `sky` | `#008A70` / `#C98410` / `#3A7DBD` | `#1F9C82` / `#C98A1E` / `#4D90D0` | ERP grafiklar va statuslar |

## 2. Tipografika, Radius va Yuzalar

- **Shrift:** Manrope (`font-sans`, `font-display`). Narxlar va ko'rsatkichlar doim `tabular-nums`, formati: `3 500 000 so'm`.
- **Radius:** katta blok/hero panel `rounded-panel` (`20px`), karta `rounded-card` (`16px`), tugma va maydon `rounded-control` (`10px`), CTA pill va badge `rounded-full`.
- **Yuzalar:** `glass` (elevated surface + subtle top hairline highlight + `shadow-card`), `frosted` (balanced glassmorphism — faqat Header, Mobile TabBar va Hero ustidagi suzuvchi panellarda).
- **Touch standart:** barcha interaktiv elementlar kamida `44px` (`min-h-11`), do'kondagi asosiy CTA tugmalari `48px` (`min-h-12`).

## 3. Mavzu (Light / Dark)

- `html[data-theme="light" | "dark"]` hamda lokal preview uchun `[data-theme="dark"]` (`@custom-variant dark`).
- Almashtirish: `ThemeToggle` (`features/theme/theme.tsx`) — brauzerda saqlanadi, Telegram Mini App'da Telegram tema parametrlariga moslashadi, `themeScript` miltillashsiz ishga tushiradi.

## 4. Qayta ishlatiluvchi UI komponentlar

| Fayl | Komponentlar |
|---|---|
| `components/ui/index.tsx` | `Button` (`primary`, `secondary`, `ghost`, `danger`, `sm`/`md`/`lg`, `loading`, `icon`), `TextField` (`leading`), `SelectField`, `TextArea`, `Checkbox`, `Table`, `Pager`, `Badge` (`dot`), `Alert` (`danger`/`warning`/`success`/`info`), `PageHeader`, `DataState`, `Modal` |
| `components/ui/controls.tsx` | `Switch`, `Radio`, `Tabs`, `Drawer`, `Dropdown`, `Skeleton`, `toast()`, `ToastHost` |
| `components/ui/confirm.tsx` | `confirmThen()`, `ConfirmHost` |
| `components/ui/stat-tile.tsx` | `StatTile` (`brand`, `accent`, `teal`, `gold`, `sky`, `trend`, `note`), `Amount` |
| `features/store/parts.tsx` | `ProductCard`, `ProductGrid`, `Picture`, `Swatch`, `Stock`, `Crumbs`, `TextPage` |
| `features/store/header.tsx`, `search.tsx` | `Logo`, `Header`, `TabBar`, `SearchForm` |

## 5. Responsive qoidalar

- **Mobile (`375px–430px`):** gorizontal scroll yo'q, 2 ustunli mahsulot grid, pastki `TabBar`, yon `Drawer` menyu.
- **Tablet (`768px–1024px`):** 3 ustunli grid, tepa savat/sevimlilar/buyurtma ikonkalari.
- **Laptop / Desktop (`1280px–1920px`):** `1408px` (`88rem`) konteyner, chap suzuvchi kategoriya paneli, 5 ustunli mashhur mahsulotlar.

## 6. Rasmlar

Hero sahnalari: `frontend/public/sahna/kunduz.webp` (Light) va `frontend/public/sahna/oqshom.webp` (Dark). Haqiqiy studiya fotosuratlari tayyor bo'lganda shu nomlar bilan almashtiriladi.
