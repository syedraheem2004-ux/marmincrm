
export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "unqualified"
  | "converted";

export type LeadPriority =
  | "low"
  | "medium"
  | "high";

export type LeadSource =
  | "website"
  | "referral"
  | "linkedin"
  | "cold_outreach"
  | "partner"
  | "event"
  | "other";

export interface Lead {
  id: number;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  country: string;
  industry: string | null;
  erp_system: string | null;
  source: LeadSource;
  status: LeadStatus;
  priority: LeadPriority;
  notes: string | null;
  owner_id: number;
  converted_account_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface LeadCreate {
  company_name: string;
  contact_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country: string;
  industry?: string | null;
  erp_system?: string | null;
  source: LeadSource;
  priority: LeadPriority;
  notes?: string | null;
  owner_id?: number;
}

export type LeadUpdate = Partial<LeadCreate>;

export interface LeadListResponse {
  total: number;
  page: number;
  page_size: number;
  leads: Lead[];
}

export interface LeadStats {
  total_leads: number;
  new: number;
  contacted: number;
  qualified: number;
  unqualified: number;
  converted: number;
  high_priority: number;
  conversion_rate: number;
}

export interface LeadFilters {
  search?: string;
  status?: LeadStatus | "";
  priority?: LeadPriority | "";
  source?: LeadSource | "";
  country?: string;
  owner_id?: number;
  page?: number;
  page_size?: number;
}

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  unqualified: "Unqualified",
  converted: "Converted",
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  website: "Website",
  referral: "Referral",
  linkedin: "LinkedIn",
  cold_outreach: "Cold Outreach",
  partner: "Partner",
  event: "Event",
  other: "Other",
};

export const LEAD_PRIORITY_LABELS: Record<LeadPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export function getAllowedStatuses(
  status: LeadStatus,
  isManager: boolean
): LeadStatus[] {
  switch (status) {
    case "new":
      return ["contacted", "unqualified"];

    case "contacted":
      return ["qualified", "unqualified"];

    case "qualified":
      return ["contacted", "unqualified"];

    case "unqualified":
      return isManager ? ["contacted"] : [];

    case "converted":
      return [];

    default:
      return [];
  }
}
