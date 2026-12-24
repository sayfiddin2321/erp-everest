import type { OrderStatus } from "@/types/api";

export type Availability = "in_stock" | "low" | "on_order";

export interface PickupPoint {
  id: number;
  name: string;
  address: string;
  phone: string;
}

export interface StoreSettings {
  phone: string;
  address: string;
  work_hours: string;
  telegram: string;
  instagram: string;
  about: string;
  delivery: string;
  returns: string;
}

export interface StoreInfo extends StoreSettings {
  branches: PickupPoint[];
  payment_options: { code: string; label: string }[];
}

export interface StoreCategory {
  id: number;
  slug: string;
  name: string;
  parent: number | null;
  products: number;
  image: string | null;
}

export interface StoreProduct {
  id: number;
  slug: string;
  name: string;
  category_name: string;
  brand_name: string | null;
  price: string;
  /** Onlayn narx do'kondagidan arzon bo'lsa, do'kondagi narx. */
  old_price: string | null;
  has_more_prices: boolean;
  image: string | null;
  colors: string[];
  availability: Availability;
}

export interface StoreVariant {
  id: number;
  sku: string;
  color: string;
  material: string;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  price: string;
  /** Onlayn narx do'kondagidan arzon bo'lsa, do'kondagi narx. */
  old_price: string | null;
  availability: Availability;
}

export interface StoreProductDetail extends StoreProduct {
  category: string;
  model: string;
  description: string;
  images: string[];
  variants: StoreVariant[];
}

export interface Facets {
  brands: string[];
  colors: string[];
  materials: string[];
  price_min: string | null;
  price_max: string | null;
}

export interface CartItem {
  variant: number;
  name: string;
  slug: string;
  color: string;
  material: string;
  image: string | null;
  price: string;
  /** Onlayn narx do'kondagidan arzon bo'lsa, do'kondagi narx. */
  old_price: string | null;
  availability: Availability;
}

export interface TrackedOrder {
  number: string;
  status: OrderStatus;
  created_at: string;
  delivery_method: "courier" | "pickup";
  pickup: PickupPoint | null;
  items: { name: string; quantity: number; total: string }[];
  events: { status: OrderStatus; created_at: string }[];
  subtotal: string;
  service_fee: string;
  total: string;
}
