export type TShirtSize = "XS" | "S" | "M" | "L" | "XL" | "XXL";
export type DuesTier = "general" | "competitive" | "elite";
export type DuesStatus = "pending_approval" | "complete" | "denied";
export type ReimbursementStatus =
  | "pending_treasury_approval"
  | "pending_boso_approval"
  | "denied"
  | "complete";
export type VolunteerStatus = "rsvp" | "attended" | "no_show";

export interface Profile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  tshirt_size: TShirtSize;
  usat_number: string | null;
  is_alumni: boolean;
  alumni_email: string | null;
  hide_alumni_email: boolean;
  graduation_year: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemberStub {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  deleted_at?: string | null;
}

export interface AcademicYear {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  dues_due_date: string;
  is_current: boolean;
}

export interface OfficerRole {
  id: number;
  slug: string;
  name: string;
  sort_order: number;
}

export interface OfficerAssignment {
  id: string;
  user_id: string;
  role_id: number;
  academic_year_id: string;
  assigned_by: string | null;
  created_at: string;
  officer_roles?: OfficerRole;
  academic_years?: Pick<AcademicYear, "id" | "label" | "is_current">;
}

export interface MembershipHistoryEntry {
  id: string;
  user_id: string;
  academic_year_label: string;
  academic_year_id: string | null;
  source: "dues_approved" | "self_reported" | "admin";
  created_at: string;
}

export interface DomainPermission {
  read: boolean;
  write: boolean;
}

export interface PermissionsMap {
  treasury: DomainPermission;
  volunteer: DomainPermission;
  members: DomainPermission;
  academic_years: DomainPermission;
  roster_lookup: DomainPermission;
}

export interface DuesSubmission {
  id: string;
  user_id: string;
  academic_year_id: string;
  tier: DuesTier;
  amount_cents: number;
  proof_file_path: string;
  proof_url?: string;
  status: DuesStatus;
  treasurer_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  member?: MemberStub;
  academic_years?: Pick<AcademicYear, "id" | "label" | "dues_due_date" | "is_current">;
}

export interface ReimbursementRequest {
  id: string;
  user_id: string;
  academic_year_id: string;
  amount_cents: number;
  description: string;
  cc_statement_path: string;
  receipt_path: string;
  cc_statement_url?: string;
  receipt_url?: string;
  status: ReimbursementStatus;
  treasurer_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  member?: MemberStub;
  academic_years?: Pick<AcademicYear, "id" | "label" | "is_current">;
}

export interface VolunteerRecord {
  id: string;
  opportunity_id: string;
  user_id: string;
  status: VolunteerStatus;
  rsvped_at: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  member?: MemberStub;
}

export interface VolunteerOpportunity {
  id: string;
  academic_year_id: string;
  name: string;
  event_date: string;
  description: string | null;
  location: string | null;
  created_by: string | null;
  my_status: VolunteerStatus | null;
  rsvp_count: number;
  attended_count: number;
  total_signups?: number;
  records?: VolunteerRecord[];
  academic_years?: Pick<AcademicYear, "id" | "label" | "is_current">;
}

export interface NationalsVolunteerStatus {
  academic_year_id: string | null;
  academic_year_label: string | null;
  attended_count: number;
  required_count: number;
  met: boolean;
  attended_events: {
    opportunity_id: string;
    name: string;
    event_date: string;
    confirmed_at: string | null;
  }[];
}

export interface VolunteerEligibilityRow {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  attended_count: number;
  nationals_eligible: boolean;
  attended_events: {
    opportunity_id: string;
    name: string;
    event_date: string;
    confirmed_at: string | null;
  }[];
}

export interface DuesStatusRow {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  tshirt_size: TShirtSize;
  is_alumni: boolean;
  dues_status: DuesStatus | "unpaid";
  dues: {
    id: string;
    tier: DuesTier;
    amount_cents: number;
    status: DuesStatus;
    treasurer_notes: string | null;
    updated_at: string;
    reviewed_at: string | null;
  } | null;
}

export interface DuesStatusSummary {
  total_members: number;
  paid_count: number;
  pending_count: number;
  denied_count: number;
  unpaid_count: number;
  total_collected_cents: number;
}

export interface EnrichedMember extends Profile {
  officer_assignments?: OfficerAssignment[];
  dues?: {
    id: string;
    tier: DuesTier;
    status: DuesStatus;
    amount_cents: number;
  } | null;
  volunteer_attended_count?: number;
  nationals_eligible?: boolean;
}

export interface MeResponse {
  profile: Profile;
  current_academic_year: AcademicYear | null;
  active_roles: OfficerRole[];
  permissions: PermissionsMap;
  current_dues: DuesSubmission | null;
  nationals_volunteer: NationalsVolunteerStatus;
  officer_history: OfficerAssignment[];
  membership_history: MembershipHistoryEntry[];
}
