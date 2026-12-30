export type ItemStatus = 'ready' | 'dp' | 'sold' | 'cancelled';
export type PaymentChannel = 'shopee' | 'transfer' | 'cod';
export type DpStatus = 'active' | 'paid' | 'expired' | 'cancelled';
export type SplitMode = 'percent_profit' | 'fixed_amount';
export type PartnershipStatus = 'pending' | 'active' | 'revoked';
export type SyncConnectionStatus = 'offline' | 'connecting' | 'live' | 'error';

export type AppTab = 'dashboard' | 'inventory' | 'consignment' | 'finance' | 'settings';

export type SettingsSubTab =
  | 'categories'
  | 'brands'
  | 'shopee'
  | 'buckets'
  | 'capital'
  | 'partners';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface ShopeeFeeConfig {
  percentFee: number;
  fixedFee: number;
  roundingStep: number;
}

export interface ProfitBucketConfig {
  id: string;
  code: 'emergency' | 'wedding' | 'capital' | 'custom';
  name: string;
  percentage: number;
  targetAmount?: number | null;
}

export interface ShopeeAntiTergerusResult {
  neededNetPayout: number;
  recommendedBeforePrice: number;
  estimatedFeeAmount: number;
  estimatedAfterPayout: number;
  preservedNetProfit: number;
}

export interface ProfitAllocationItem {
  bucketId: string;
  name: string;
  code: ProfitBucketConfig['code'];
  percentage: number;
  amount: number;
}

export interface ProfitAllocationBreakdown {
  netProfit: number;
  emergency: number;
  wedding: number;
  capital: number;
  items: ProfitAllocationItem[];
}

export interface ConsignmentSplitResult {
  grossProfit: number;
  syndicateShare: number;
  ownerPayout: number;
}

export interface RotatingCapitalResult {
  previousRotatingCash: number;
  saleInflowToCapital: number;
  balanceAfterSale: number;
  restockHppOutflow: number;
  nextRotatingCash: number;
  cycleSurplus: number;
  bankDiscrepancy: number;
}

export interface ProfileRow {
  id: string;
  display_name: string;
  handle: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface BrandRow {
  id: string;
  owner_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface CategoryRow {
  id: string;
  owner_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface ShopeeFeeConfigRow {
  id: string;
  owner_id: string;
  label: string;
  percent_fee: number;
  fixed_fee: number;
  rounding_step: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfitBucketRow {
  id: string;
  owner_id: string;
  code: 'emergency' | 'wedding' | 'capital' | 'custom';
  name: string;
  percentage: number;
  target_amount: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CapitalAccountRow {
  id: string;
  owner_id: string;
  borrowed_principal_initial: number;
  borrowed_principal_active: number;
  rotating_cash_balance: number;
  bank_reported_balance: number;
  last_restock_hpp: number;
  last_cycle_surplus: number;
  created_at: string;
  updated_at: string;
}

export interface PartnershipRow {
  id: string;
  requester_id: string;
  partner_id: string | null;
  invite_code: string;
  status: PartnershipStatus;
  allow_partner_edit_price: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartnershipWithPartner extends PartnershipRow {
  partner_profile: ProfileRow | null;
}

export interface InventoryItemRow {
  id: string;
  owner_id: string;
  partnership_id: string | null;
  is_consignment: boolean;
  consignment_owner_id: string | null;
  split_mode: SplitMode;
  split_value: number;
  consignment_payout_status: 'unpaid' | 'paid' | 'not_applicable';
  sku: string | null;
  name: string;
  brand_id: string | null;
  brand_label: string | null;
  category_id: string | null;
  category_label: string | null;
  size: string | null;
  condition_note: string | null;
  photo_url: string | null;
  channel: PaymentChannel;
  hpp: number;
  target_net_profit: number;
  selling_price: number;
  shopee_fee_percent: number;
  shopee_fee_fixed: number;
  estimated_shopee_fee: number;
  estimated_payout_after: number;
  status: ItemStatus;
  sold_price: number | null;
  sold_at: string | null;
  last_modified_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  category: 'consignment' | 'dp_reminder' | 'cash_alert' | 'system';
  title: string;
  message: string;
  related_item_id: string | null;
  is_read: boolean;
  created_at: string;
} 

export interface DpOrderRow {
  id: string;
  owner_id: string;
  inventory_item_id: string;
  buyer_name: string;
  buyer_contact: string | null;
  total_price: number;
  dp_paid: number;
  remaining_balance: number | null;
  dp_date: string;
  due_date: string;
  status: DpStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}