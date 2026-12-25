export type AccountStatus =
  | "prospect"
  | "onboarding"
  | "active"
  | "inactive";

export interface Account {
  id: number;
  company_name: string;
  industry: string | null;
  country: string;
  website: string | null;
  erp_system: string | null;
  status: AccountStatus;
  owner_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface AccountCreate {
  company_name: string;
  industry: string | null;
  country: string;
  website: string | null;
  erp_system: string | null;
  owner_id?: number | null;
  
}

export type AccountUpdate = Partial<AccountCreate>;

export interface AccountListResponse {
  total: number;
  page: number;
  page_size: number;
  accounts: Account[];
}

export interface AccountStats {
  total_accounts: number;
  prospects: number;
  onboarding: number;
  active: number;
  inactive: number;
}

export interface AccountFilters {
  search?: string;
  status?: AccountStatus | "";
  industry?: string;
  erp_system?: string;
  page?: number;
  page_size?: number;
}