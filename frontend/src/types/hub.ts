type Entry = { id: number; created_at: string };
type Program = Entry & {
  name: string;
  topics: string[];
  material: string;
  pass_mark: number;
  minutes: number;
  attempt_limit: number;
};
type Session = Entry & {
  program_id: number;
  trainer_id: number;
  mode: string;
  starts_at: string;
  duration: number;
  state: string;
  language: string;
  location: string;
  zone: string;
  completed_topics: string[];
};
type Message = Entry & {
  peer: string;
  subject: string;
  mailbox_id: number;
  body: string;
  state: string;
  thread_key: string;
  scheduled_at: string;
  delivered_at: string;
};
export type Attachment = { id: number; filename: string; session_id: number; message_id: number };
export type View = {
  history?: Array<Entry & { actor: number; action: string; detail: string }>;
  profile?: {
    tin_suffix: string;
    trn_suffix?: string;
    emirate: string;
    licence_reference: string;
    status: string;
    profile_ref: string;
    registered_email: string;
    consent_ref: string;
  };
  steps: string[];
  boxes: Array<
    Entry & {
      address: string;
      signature: string;
      roles: string[];
      display_name: string;
      enabled: boolean;
    }
  >;
  templates: Array<Entry & { name: string; subject: string; body: string; mailbox_id: number }>;
  messages: Message[];
  files: Attachment[];
  contacts: Array<Entry & { name: string; email?: string }>;
  programs: Program[];
  sessions: Session[];
  trainers: Array<{ id: number; full_name: string }>;
  participants: Array<
    Entry & {
      session_id: number;
      contact_id: number;
      attendance: string;
      certificate?: string;
      rating?: number;
      feedback?: string;
      expires?: string;
    }
  >;
  attempts: Array<{ enrolment_id: number; score: number }>;
  checks: Record<string, boolean | null>;
  ready: boolean;
  production?: {
    state: string;
    provider_ref: string;
    connection: string;
    activated_at: string;
    first_invoice_at: string;
    verified_at: string;
  };
  totals: { accepted: number; failed: number; pending: number };
  next: string[];
  batches: Array<
    Entry & {
      reference: string;
      accepted: number;
      failed: number;
      pending: number;
      connectivity: string;
    }
  >;
  plans: Array<
    Entry & { name: string; allowance: number; billing: string; warning: number; critical: number }
  >;
  subscription?: { plan: string; currency: string; amount: string; renewal: string };
  entitlement?: { state: string; period_start: string; plan_id: number };
  bills: Array<
    Entry & { reference: string; amount: string; balance: string; due: string; currency: string }
  >;
  payments: Array<Entry & { reference: string; method: string; amount: string; bill_id: number }>;
  signals: Array<
    Entry & {
      code: string;
      severity: string;
      reason: string;
      state: string;
      ticket_id?: number;
      deal_id?: number;
      owner_id?: number;
      cleared_at?: string;
    }
  >;
  scores: Array<Entry & { score: number }>;
  score?: number;
  coverage: number;
  usage?: number;
  factors: Record<string, [number, number] | null>;
  trained: number;
  learners: number;
  feedback?: number;
  tickets: number;
  rollup?: Array<{
    id: number;
    company_name: string;
    production: string;
    renewal: string;
    alerts: number;
    certificates: number;
    health?: number;
  }>;
};
export type Panel = { data: View; root: string; edit: boolean; role: string; refresh: () => void };
