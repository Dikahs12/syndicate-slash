export type NotificationType =
  | 'consignment_created'
  | 'consignment_updated'
  | 'consignment_sold'
  | 'dp_due_reminder'
  | 'conflict_warning'
  | 'system';

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  reference_item_id: string | null;
  dedup_key: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ConflictGuardResult<T> {
  status: 'updated' | 'conflict' | 'error';
  data?: T;
  latest?: T;
  error?: string;
}