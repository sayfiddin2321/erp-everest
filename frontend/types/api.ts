export type Role = "super_admin" | "employee";
export type BranchKind = "central" | "store";

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Assignment {
  branch: number;
  branch_name?: string;
  warehouse: number | null;
  warehouse_name?: string | null;
}

export interface Me {
  id: number;
  username: string;
  full_name: string;
  display_name: string;
  phone: string;
  role: Role;
  permissions: string[];
  discount_limit: string;
  assignments: Assignment[];
  /** Super Admin 2FA ni yoqmaguncha boshqa bo'limlar yopiq */
  must_set_up_2fa: boolean;
}

export interface TwoFactorStatus {
  enabled: boolean;
  required: boolean;
  recovery_left: number;
}

export interface TwoFactorSetup {
  secret: string;
  uri: string;
  qr: { size: number; path: string };
}

export interface User {
  id: number;
  username: string;
  full_name: string;
  display_name: string;
  phone: string;
  role: Role;
  is_active: boolean;
  granted_permissions: string[];
  discount_limit: string;
  assignments: Assignment[];
  has_2fa: boolean;
  last_login: string | null;
}

export interface Warehouse {
  id: number;
  branch: number;
  branch_name: string;
  name: string;
  address: string;
  is_default: boolean;
  is_active: boolean;
}

export interface Branch {
  id: number;
  name: string;
  code: string;
  kind: BranchKind;
  address: string;
  phone: string;
  manager: number | null;
  manager_name: string | null;
  is_active: boolean;
  warehouses: Warehouse[];
}

export interface PermissionOption {
  code: string;
  label: string;
  is_default: boolean;
}

export interface AuditEntry {
  id: number;
  created_at: string;
  actor_name: string | null;
  action: string;
  object_label: string;
  changes: Record<string, unknown>;
  ip_address: string | null;
}

export interface Category {
  id: number;
  name: string;
  parent: number | null;
  position: number;
}

export interface Brand {
  id: number;
  name: string;
}

export interface BranchPrice {
  branch: number;
  branch_name?: string;
  price: string | null;
}

export interface Variant {
  id: number;
  sku: string;
  barcode: string | null;
  color: string;
  material: string;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  price: string;
  /** null: umumiy narx ishlaydi */
  online_price: string | null;
  min_stock: number;
  is_active: boolean;
  branch_prices: BranchPrice[];
}

export interface Product {
  id: number;
  name: string;
  category: number;
  category_name: string;
  brand: number | null;
  brand_name: string | null;
  model: string;
  description: string;
  is_active: boolean;
  is_online: boolean;
  variants: Variant[];
  images: { id: number; url: string }[];
}

export interface VariantOption {
  id: number;
  sku: string;
  barcode: string | null;
  display_name: string;
  image: string | null;
}

export interface PriceChange {
  id: number;
  created_at: string;
  variant_name: string;
  sku: string;
  branch_name: string | null;
  is_online: boolean;
  old_price: string | null;
  new_price: string | null;
  actor_name: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string;
  address: string;
  note: string;
  is_active: boolean;
  debt: string | null;
}

export interface StockRow {
  id: number;
  image: string | null;
  product: number;
  display_name: string;
  sku: string;
  category_name: string;
  price: string;
  min_stock: number;
  on_hand: number;
  available: number;
  value?: string;
  is_low: boolean;
  places: {
    warehouse: number;
    warehouse_name: string;
    on_hand: number;
    reserved: number;
    available: number;
    incoming: number;
  }[];
}

export interface StockSummary {
  products: number;
  units: number;
  low: number;
  incoming: number;
  value?: string;
}

export type MovementKind = "receipt" | "writeoff" | "count" | "transfer_out" | "transfer_in" | "sale" | "sale_return";

export interface Movement {
  id: number;
  created_at: string;
  warehouse_name: string;
  variant_name: string;
  sku: string;
  kind: MovementKind;
  is_reversal: boolean;
  quantity: number;
  cost?: string;
  balance_after: number;
  document_id: number;
  document_number: string;
  actor_name: string;
}

export type DocumentStatus = "draft" | "confirmed" | "cancelled" | "reversed";

/** Kirim, chiqim va inventarizatsiya hujjatlarining umumiy ko'rinishi. */
export interface StockDocument {
  id: number;
  number: string;
  status: DocumentStatus;
  warehouse: number;
  warehouse_name: string;
  note: string;
  items: DocumentItem[];
  created_by_name: string;
  created_at: string;
  confirmed_by_name: string | null;
  confirmed_at: string | null;
  reversed_by_name: string | null;
  reversed_at: string | null;
  reversal_reason: string;
  supplier?: number;
  supplier_name?: string;
  date?: string;
  transport_cost?: string;
  other_cost?: string;
  total?: string;
  attachments?: { id: number; name: string }[];
  reason?: string;
  category_name?: string | null;
}

export interface DocumentItem {
  variant: number;
  variant_name: string;
  sku: string;
  quantity?: number;
  unit_price?: string | null;
  landed_cost?: string | null;
  cost?: string | null;
  expected?: number;
  actual?: number | null;
}

export type TransferStatus =
  | "draft" | "pending" | "approved" | "preparing" | "in_transit" | "received" | "rejected" | "cancelled";
export type TransferAction =
  | "edit" | "submit" | "approve" | "reject" | "prepare" | "send" | "receive" | "cancel" | "resolve";
export type TransferResolution = "loss" | "return" | "accept";

export interface TransferItem {
  id: number;
  variant: number;
  variant_name: string;
  sku: string;
  quantity: number;
  approved_quantity: number | null;
  received_quantity: number | null;
  difference: number;
  resolution: TransferResolution | "";
  available: number | null;
  cost?: string | null;
  loss_cost?: string | null;
}

export interface Transfer {
  id: number;
  number: string;
  status: TransferStatus;
  source: number;
  source_name: string;
  destination: number;
  destination_name: string;
  note: string;
  items: TransferItem[];
  events: { id: number; action: string; comment: string; actor_name: string; created_at: string }[];
  /** Shu foydalanuvchi hozir bajara oladigan amallar. */
  actions: TransferAction[];
  created_by_name: string;
  created_at: string;
}

export interface TransferPlace {
  id: number;
  label: string;
  is_own: boolean;
}

export type TransferTodo = Record<"approve" | "send" | "receive" | "resolve", number>;

export type Method = "cash" | "card" | "bank";

export interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string;
  note: string;
  debt: string;
}

export interface OtherWarehouseStock {
  warehouse: number;
  warehouse_name: string;
  available: number;
}

export interface SaleProduct extends VariantOption {
  price: string;
  available: number;
  other_warehouses?: OtherWarehouseStock[];
}

export type SaleStatus = "pending" | "approved" | "completed" | "rejected" | "cancelled";

export interface SaleItem {
  id: number;
  variant: number;
  variant_name: string;
  sku: string;
  quantity: number;
  unit_price: string;
  total: string;
  cost?: string | null;
  returned_quantity: number;
  returned_total: string;
}

export interface Sale {
  id: number;
  number: string;
  status: SaleStatus;
  warehouse: number;
  warehouse_name: string;
  customer: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  items: SaleItem[];
  subtotal: string;
  discount: string;
  service_fee: string;
  total: string;
  paid: string;
  returned_total: string;
  debt: string;
  due_date: string | null;
  is_overdue: boolean;
  cost?: string | null;
  profit?: string | null;
  note: string;
  created_by: number;
  created_by_name: string;
  created_at: string;
  decided_by_name: string | null;
  decision_note: string;
  completed_at: string | null;
}

export interface SaleDetail extends Sale {
  net_profit: string | null;
  /** Onlayn buyurtmadan yozilgan bo'lsa, uning id si */
  order: number | null;
  payments: {
    id: number;
    number: string;
    method: Method;
    amount: string;
    created_by_name: string;
    created_at: string;
    reversed_at: string | null;
    reversal_reason: string;
  }[];
  returns: {
    id: number;
    number: string;
    reason: string;
    total: string;
    refunded: string;
    method: Method | "";
    items: string[];
    created_by_name: string;
    created_at: string;
  }[];
}

export interface MoneyDocument {
  id: number;
  number: string;
  branch: number;
  branch_name: string;
  method: Method;
  amount: string;
  note: string;
  created_by_name: string;
  created_at: string;
  reversed_by_name: string | null;
  reversed_at: string | null;
  reversal_reason: string;
}

export interface Expense extends MoneyDocument {
  category: string;
  date: string;
}

export interface MoneyEntry {
  id: number;
  created_at: string;
  branch_name: string;
  method: Method;
  kind: string;
  amount: string;
  balance_after: string;
  is_reversal: boolean;
  document_id: number | null;
  document_number: string;
  note: string;
  actor_name: string;
}

export type BranchCash = Record<Method, string> & { branch: number; branch_name: string; closed_at: string | null };

export interface ProfitTotals {
  sales: number;
  revenue: string;
  cost: string;
  gross_profit: string;
  expenses: string;
  stock_result: string;
  cash_result: string;
  net_profit: string;
  expenses_by_category: Record<string, string>;
}

export interface Profit {
  total: ProfitTotals;
  branches: (ProfitTotals & { branch: number; branch_name: string })[];
}

export type OrderStatus = "new" | "confirmed" | "processing" | "ready" | "delivering" | "delivered" | "completed" | "cancelled" | "returned";

export interface Order {
  id: number;
  number: string;
  status: OrderStatus;
  source: "site" | "telegram";
  name: string;
  phone: string;
  delivery_method: "courier" | "pickup";
  address: string;
  pickup_branch: number | null;
  pickup_branch_name: string | null;
  comment: string;
  note: string;
  warehouse: number | null;
  warehouse_name: string | null;
  customer: number | null;
  sale: number | null;
  items: { id: number; variant: number; variant_name: string; sku: string; quantity: number; unit_price: string; total: string }[];
  subtotal: string;
  service_fee: string;
  total: string;
  created_at: string;
  /** Xodim o'tkaza oladigan keyingi bosqich */
  next_status: OrderStatus | null;
  can_close: boolean;
}

export interface OrderDetail extends Order {
  events: { id: number; status: OrderStatus; actor_name: string | null; comment: string; created_at: string }[];
  /** Yangi buyurtma uchun omborlar va ularda yetmaydigan mahsulotlar */
  places: { id: number; name: string; missing: string[] }[];
}

export interface TelegramLink {
  configured: boolean;
  linked: boolean;
  account: string | null;
  can_message: boolean;
  kinds: { code: string; label: string; enabled: boolean }[];
}

export interface BotStatus {
  configured: boolean;
  bot: string;
  bot_error: string;
  channel: string;
  channel_title: string;
  channel_error: string;
  app_link: string;
}

export interface TelegramConfig {
  has_token: boolean;
  token_preview: string;
  bot_username: string;
  app_name: string;
  channel: string;
  site_url: string;
  effective_site_url: string;
}

export interface ChannelPost {
  id: number;
  product: number | null;
  product_name: string | null;
  message_id: number;
  actor_name: string;
  created_at: string;
}

export interface ReportIndex {
  /** dated: false bo'lsa hozirgi holat, davr tanlanmaydi */
  reports: { code: string; title: string; dated: boolean; group: "sales" | "people" | "stock" | "money" }[];
  branches: { id: number; name: string }[];
}

export interface ReportColumn {
  key: string;
  label: string;
  kind: "text" | "number" | "money" | "percent" | "date" | "month" | "datetime";
}

export interface ReportTable {
  title: string;
  note: string;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  total: Record<string, string | number>;
  count: number;
  /** [nom ustuni, qiymat ustuni]; grafigi yo'q hisobotda bo'sh */
  chart: string[];
}

export interface ActivityBranch {
  id: number;
  name: string;
  is_store: boolean;
  own: boolean;
  revenue: string;
  yesterday: string;
  week: string[];
  sales: number;
  last_sale: string | null;
  low_stock: number;
  orders: number;
  incoming: number;
  staff: number;
  online: number;
}

export interface ActivityPerson {
  id: number;
  name: string;
  is_admin: boolean;
  branches: string[];
  branch_ids: number[];
  last_seen: string | null;
  online: boolean;
  sales: number;
  revenue: string;
}

export interface ActivityEvent {
  kind: "sale" | "return" | "receipt" | "writeoff" | "transfer" | "order";
  text: string;
  at: string;
  actor: string;
  branch: number | null;
  branch_name: string;
  number: string;
  /** Boshqa filial hujjatida bo'sh: uni ochishga ruxsat yo'q */
  path: string;
  amount: string | null;
}

export interface ActivityBoard {
  date: string;
  days: string[];
  sees_all: boolean;
  /** Ombori hali tanlanmagan buyurtmalar */
  new_orders: number;
  branches: ActivityBranch[];
  people: ActivityPerson[];
  feed: ActivityEvent[];
}

export interface DashboardPoint {
  date: string;
  count: number;
  revenue: string;
}

interface DashboardSummary {
  revenue: string;
  count: number;
  average: string;
  net_profit?: string;
}

export interface DashboardReport {
  days: number;
  monthly: boolean;
  current: DashboardSummary;
  previous: DashboardSummary;
  series: DashboardPoint[];
  products: { name: string; revenue: string }[];
  branches: { name: string; revenue: string }[];
  sources: { name: string; revenue: string }[];
}
