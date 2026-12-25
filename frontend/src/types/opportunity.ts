
export type OpportunityStage =
  | "discovery"
  | "proposal"
  | "negotiation"
  | "closed_won"
  | "closed_lost";

export type OpportunityCurrency =
  | "USD"
  | "AED"
  | "SAR"
  | "OMR"
  | "BHD"
  | "QAR"
  | "KWD"
  | "INR"
  | "EUR"
  | "GBP";

export type MoneyValue = string | number;

// Opportunity returned by the backend
export interface Opportunity {
  id: number;
  lead_id: number;
  owner_id: number;
  title: string;
  description: string | null;
  stage: OpportunityStage;
  estimated_value: string;
  currency: OpportunityCurrency;
  probability: number;
  expected_close_date: string | null;
  actual_close_date: string | null;
  loss_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// Create opportunity request
export interface OpportunityCreate {
  lead_id: number;
  owner_id?: number | null;
  title: string;
  description?: string | null;
  estimated_value?: MoneyValue;
  currency?: OpportunityCurrency;
  expected_close_date?: string | null;
  notes?: string | null;
}

// Update opportunity request
export interface OpportunityUpdate {
  title?: string;
  description?: string | null;
  estimated_value?: MoneyValue;
  currency?: OpportunityCurrency;
  owner_id?: number;
  expected_close_date?: string | null;
  notes?: string | null;
}

// Update sales stage request
export type OpportunityStageUpdate =
  | {
      stage: "closed_lost";
      loss_reason: string;
    }
  | {
      stage: Exclude<OpportunityStage, "closed_lost">;
      loss_reason?: null;
    };

// Paginated opportunity response
export interface OpportunityListResponse {
  total: number;
  page: number;
  page_size: number;
  opportunities: Opportunity[];
}

// Search and filter parameters
export interface OpportunityFilters {
  search?: string;
  stage?: OpportunityStage;
  currency?: OpportunityCurrency;
  owner_id?: number;
  lead_id?: number;
  page?: number;
  page_size?: number;
}

// Revenue statistics for each currency
export interface OpportunityCurrencyStats {
  currency: OpportunityCurrency;
  total_pipeline_value: string;
  weighted_pipeline_value: string;
  closed_won_value: string;
  closed_lost_value: string;
}

// Overall opportunity statistics
export interface OpportunityStats {
  total_opportunities: number;
  discovery: number;
  proposal: number;
  negotiation: number;
  closed_won: number;
  closed_lost: number;
  open_opportunities: number;
  win_rate: number;
  revenue_by_currency: OpportunityCurrencyStats[];
}

// Kanban stage configuration
export interface OpportunityStageConfig {
  value: OpportunityStage;
  label: string;
  probability: number;
  color: string;
  background: string;
  isClosed: boolean;
}

// Fixed sales stage probabilities
export const STAGE_PROBABILITIES: Record<
  OpportunityStage,
  number
> = {
  discovery: 10,
  proposal: 40,
  negotiation: 70,
  closed_won: 100,
  closed_lost: 0,
};

// Kanban column configuration
export const OPPORTUNITY_STAGES: OpportunityStageConfig[] = [
  {
    value: "discovery",
    label: "Discovery",
    probability: 10,
    color: "#2563eb",
    background: "#eff6ff",
    isClosed: false,
  },
  {
    value: "proposal",
    label: "Proposal",
    probability: 40,
    color: "#9333ea",
    background: "#faf5ff",
    isClosed: false,
  },
  {
    value: "negotiation",
    label: "Negotiation",
    probability: 70,
    color: "#d97706",
    background: "#fffbeb",
    isClosed: false,
  },
  {
    value: "closed_won",
    label: "Closed Won",
    probability: 100,
    color: "#16a34a",
    background: "#f0fdf4",
    isClosed: true,
  },
  {
    value: "closed_lost",
    label: "Closed Lost",
    probability: 0,
    color: "#dc2626",
    background: "#fef2f2",
    isClosed: true,
  },
];

// Supported currencies
export const OPPORTUNITY_CURRENCIES: {
  value: OpportunityCurrency;
  label: string;
}[] = [
  { value: "USD", label: "USD - US Dollar" },
  { value: "AED", label: "AED - UAE Dirham" },
  { value: "SAR", label: "SAR - Saudi Riyal" },
  { value: "OMR", label: "OMR - Omani Rial" },
  { value: "BHD", label: "BHD - Bahraini Dinar" },
  { value: "QAR", label: "QAR - Qatari Riyal" },
  { value: "KWD", label: "KWD - Kuwaiti Dinar" },
  { value: "INR", label: "INR - Indian Rupee" },
  { value: "EUR", label: "EUR - Euro" },
  { value: "GBP", label: "GBP - British Pound" },
];

// Allowed stage transitions
export const ALLOWED_STAGE_TRANSITIONS: Record<
  OpportunityStage,
  readonly OpportunityStage[]
> = {
  discovery: ["proposal", "closed_lost"],
  proposal: [
    "discovery",
    "negotiation",
    "closed_lost",
  ],
  negotiation: [
    "proposal",
    "closed_won",
    "closed_lost",
  ],
  closed_won: [],
  closed_lost: [],
};

// Open and closed stages
export const OPEN_OPPORTUNITY_STAGES:
  readonly OpportunityStage[] = [
    "discovery",
    "proposal",
    "negotiation",
  ];

export const CLOSED_OPPORTUNITY_STAGES:
  readonly OpportunityStage[] = [
    "closed_won",
    "closed_lost",
  ];

// Employee roles with sales permissions
export const OPPORTUNITY_MANAGER_ROLES:
  readonly string[] = [
    "Super Admin",
    "Sales Manager",
  ];

export const OPPORTUNITY_SALES_ROLES:
  readonly string[] = [
    "Super Admin",
    "Sales Manager",
    "Sales Executive",
  ];

// Check whether an opportunity is closed
export function isOpportunityClosed(
  stage: OpportunityStage
): boolean {
  return CLOSED_OPPORTUNITY_STAGES.includes(stage);
}

// Check whether a stage transition is permitted
export function canTransitionOpportunity(
  currentStage: OpportunityStage,
  targetStage: OpportunityStage
): boolean {
  if (isOpportunityClosed(currentStage)) {
    return false;
  }

  if (currentStage === targetStage) {
    return true;
  }

  return ALLOWED_STAGE_TRANSITIONS[
    currentStage
  ].includes(targetStage);
}

// Get the configuration of a sales stage
export function getOpportunityStageConfig(
  stage: OpportunityStage
): OpportunityStageConfig {
  const config = OPPORTUNITY_STAGES.find(
    (item) => item.value === stage
  );

  if (!config) {
    throw new Error(`Invalid opportunity stage: ${stage}`);
  }

  return config;
}

// Check opportunity creation permissions
export function canCreateOpportunity(
  role: string
): boolean {
  return OPPORTUNITY_SALES_ROLES.includes(role);
}

// Check opportunity editing permissions
export function canEditOpportunity(
  opportunity: Opportunity,
  userId: number,
  role: string
): boolean {
  if (isOpportunityClosed(opportunity.stage)) {
    return false;
  }

  if (OPPORTUNITY_MANAGER_ROLES.includes(role)) {
    return true;
  }

  return (
    role === "Sales Executive" &&
    opportunity.owner_id === userId
  );
}

// Check opportunity ownership assignment permissions
export function canAssignOpportunityOwner(
  role: string
): boolean {
  return OPPORTUNITY_MANAGER_ROLES.includes(role);
}
