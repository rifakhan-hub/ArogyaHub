export type Role = "patient" | "doctor" | "admin" | "pharmacy";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type AppointmentStatus = "scheduled" | "in_progress" | "completed" | "cancelled" | "no_show";

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; request_id?: string };
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  role: Role;
  is_active: boolean;
  is_email_verified: boolean;
  mfa_enabled: boolean;
  blocked_reason: string | null;
  created_at: string;
  last_login_at: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  user: User;
}

export interface AccountInput {
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  password: string;
}

export interface DoctorProfileInput {
  specialization: string;
  license_number: string;
  council: string;
  experience_years: number;
  consultation_fee: number;
  qualifications: string;
  bio: string | null;
}

export type DoctorRegisterInput = AccountInput & DoctorProfileInput;

export type DoctorSignupInput = DoctorRegisterInput & { email_token: string; mfa_token: string };

export interface DoctorSignupResult {
  doctor: Doctor;
  backup_codes: string[];
}

export interface EmailCodeSent {
  expires_in: number;
  resend_in: number;
}

export interface MfaSetup {
  secret: string;
  uri: string;
  qr_code: string;
  setup_token: string;
}

export interface MfaStatus {
  enabled: boolean;
  required: boolean;
  backup_codes_left: number;
}

export interface MfaChallenge {
  mfa_required: true;
  mfa_token: string;
}

export interface Doctor extends DoctorProfileInput {
  id: string;
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  is_active: boolean;
  verification_status: VerificationStatus;
  rejection_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

export type Gender = "female" | "male" | "other";
export type BloodGroup = "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";

export interface PatientProfileInput {
  name: string;
  phone: string | null;
  city: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  blood_group: BloodGroup | null;
  allergies: string | null;
}

export interface Patient extends User {
  date_of_birth: string | null;
  gender: Gender | null;
  blood_group: BloodGroup | null;
  allergies: string | null;
}

export interface DoctorCard {
  id: string;
  name: string;
  city: string | null;
  specialization: string;
  qualifications: string;
  experience_years: number;
  consultation_fee: number;
  bio: string | null;
  next_slot: string | null;
}

export interface Slot {
  start: string;
  end: string;
}

export interface AvailabilityBlock {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
}

export interface Appointment {
  id: string;
  doctor_id: string;
  doctor_name: string;
  specialization: string;
  patient_id: string;
  patient_name: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  reason: string | null;
  fee: number;
  cancel_reason: string | null;
  created_at: string;
}

export interface Medicine {
  name: string;
  dose: string | null;
  frequency: string;
  days: number | null;
  notes: string | null;
}

export interface ConsultationReportInput {
  symptoms: string | null;
  diagnosis: string;
  medicines: Medicine[];
  prescription: string | null;
  advice: string | null;
  follow_up_date: string | null;
}

export interface ConsultationReport extends ConsultationReportInput {
  id: string;
  consultation_id: string;
  updated_at: string;
  consulted_at: string;
  doctor_name: string;
  specialization: string;
  doctor_qualifications: string;
  doctor_registration: string;
  patient_name: string;
  patient_age: number | null;
  patient_gender: string | null;
  patient_allergies: string | null;
}

export type ReportType = "pdf" | "image" | "dicom";

export interface Report {
  id: string;
  title: string;
  report_type: ReportType;
  file_name: string;
  content_type: string;
  size: number;
  uploaded_at: string;
  shared_with: { doctor_id: string; doctor_name: string; shared_at: string }[];
}

export interface SharedReport {
  id: string;
  title: string;
  report_type: ReportType;
  file_name: string;
  size: number;
  patient_id: string;
  patient_name: string;
  shared_at: string;
}

export type DocumentType = "licence" | "degree" | "id_proof";

export interface DoctorDocument {
  id: string;
  doc_type: DocumentType;
  file_name: string;
  content_type: string;
  size: number;
  uploaded_at: string;
}

export interface CallInfo {
  status: AppointmentStatus;
  waiting: boolean;
  ice_servers: RTCIceServer[];
}

export interface Consultation {
  id: string;
  appointment_id: string;
  started_at: string;
  ended_at: string | null;
}

export interface AppointmentDetail {
  appointment: Appointment;
  consultation: Consultation | null;
  report: ConsultationReport | null;
}

export type AppointmentSummary = Record<AppointmentStatus | "total", number>;

export interface ChatReply {
  reply: string;
  urgent: boolean;
  specialization: string | null;
  doctors: DoctorCard[];
  sources?: string[];
}

export interface PrescriptionDraft {
  medicines: Medicine[];
  advice: string;
  follow_up_days: number | null;
  warnings: string[];
}

export interface ScanFindings {
  findings: string[];
  impression: string;
  confidence: "low" | "medium" | "high";
  limitations: string;
}

export type FractureVerdict = "possible_fracture" | "no_fracture_seen" | "unclear" | "not_xray";

export interface FractureFinding {
  image: number;
  location: string;
  description?: string;
  box: number[] | null;
}

export interface AgentStep {
  step: string;
  type: "tool" | "model" | "guard";
  ms?: number;
  outcome?: string;
  flags?: string[];
}

export interface FractureResult {
  verdict: FractureVerdict;
  confidence: "low" | "medium" | "high";
  body_region: string;
  image_quality: "good" | "limited" | "poor";
  findings: FractureFinding[];
  patient: { headline: string; summary: string; next_steps: string[]; urgent_signs: string };
  disclaimer: string;
  images_checked: number;
  limitations?: string;
  doctor_summary?: string;
  flags?: string[];
  trace?: AgentStep[];
}

export interface FractureCheck {
  id: string;
  report_id: string;
  verdict: FractureVerdict;
  confidence: "low" | "medium" | "high";
  result: FractureResult;
  model: string;
  prompt_version: string;
  model_calls: number;
  total_tokens: number;
  latency_ms: number;
  requested_by_doctor: boolean;
  created_at: string;
  review_status: "unreviewed" | "agreed" | "disagreed";
  reviewer_name: string | null;
  doctor_note: string | null;
  reviewed_at: string | null;
  cached: boolean;
}

export interface AiSuggestion<T = PrescriptionDraft | ScanFindings> {
  id: string;
  kind: "prescription" | "scan";
  status: "pending" | "accepted" | "rejected";
  content: T;
  model: string;
  doctor_name: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface DicomStudy {
  report_id: string;
  study_uid: string;
  study_date: string | null;
  description: string | null;
  modality: string | null;
  body_part: string | null;
  series_count: number;
  instance_count: number;
}

export interface Contact {
  id: string;
  name: string;
  detail: string | null;
  last_message: string | null;
  last_sender: "patient" | "doctor" | null;
  last_at: string | null;
  unread: number;
  attended: boolean;
  last_visit: string;
}

export interface ChatMessage {
  id: string;
  sender: "patient" | "doctor";
  body: string;
  created_at: string;
  read: boolean;
}

export interface Pharmacy {
  id: string;
  source: "partner" | "google";
  partner_id: string | null;
  name: string;
  address: string;
  phone: string | null;
  latitude: number;
  longitude: number;
  open_now: boolean | null;
  hours: string | null;
  rating: number | null;
  rating_count: number | null;
  maps_url: string;
  delivery_fee: number | null;
  distance_km: number | null;
}

export interface PharmacyList {
  items: Pharmacy[];
  live: boolean;
}

export interface PharmacySettingsInput {
  phone: string;
  open_24_hours: boolean;
  opens_at: string | null;
  closes_at: string | null;
  delivery_fee: number;
  min_order: number;
}

export interface PharmacyRegisterInput extends AccountInput, PharmacySettingsInput {
  phone: string;
  pharmacy_name: string;
  drug_licence_number: string;
  gstin: string | null;
  address: string;
  pharmacy_city: string;
  pincode: string;
  latitude: number;
  longitude: number;
}

export interface PartnerPharmacy {
  id: string;
  owner_name: string;
  email: string;
  name: string;
  drug_licence_number: string;
  gstin: string | null;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  latitude: number;
  longitude: number;
  open_24_hours: boolean;
  opens_at: string | null;
  closes_at: string | null;
  delivery_fee: number;
  min_order: number;
  verification_status: VerificationStatus;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ShopMedicineInput {
  name: string;
  composition: string;
  form: string;
  pack: string;
  manufacturer: string | null;
  mrp: number;
  prescription_required: boolean;
  description: string | null;
  is_active: boolean;
}

export interface ShopMedicine extends ShopMedicineInput {
  id: string;
  lowest_price: number | null;
  pharmacy_count: number;
}

export interface Offer {
  stock_id: string;
  pharmacy_id: string;
  pharmacy_name: string;
  address: string;
  open_now: boolean;
  delivery_fee: number;
  min_order: number;
  price: number;
  quantity: number;
  distance_km: number | null;
}

export interface MedicineDetail extends ShopMedicine {
  offers: Offer[];
}

export interface StockItem {
  id: string;
  medicine: ShopMedicine;
  price: number;
  quantity: number;
  updated_at: string;
}

export type OrderStatus =
  "placed" | "confirmed" | "packed" | "out_for_delivery" | "delivered" | "cancelled" | "rejected";
export type PaymentMethod = "cod" | "razorpay";
export type PaymentStatus = "pending" | "paid" | "refund_due";
export type OrderAction = "confirm" | "reject" | "pack" | "dispatch" | "deliver";

export interface PrescriptionOption {
  kind: "consultation" | "report";
  id: string;
  label: string;
  medicines: string[];
}

export interface OrderItem {
  medicine_id: string;
  name: string;
  pack: string;
  price: number;
  quantity: number;
  prescription_required: boolean;
}

export interface Order {
  id: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  pharmacy_id: string;
  pharmacy_name: string;
  pharmacy_phone: string;
  patient_name: string;
  delivery_name: string;
  delivery_phone: string;
  delivery_address: string;
  delivery_city: string;
  delivery_pincode: string;
  reject_reason: string | null;
  items: OrderItem[];
  prescription: PrescriptionOption | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryInput {
  delivery_name: string;
  delivery_phone: string;
  delivery_address: string;
  delivery_city: string;
  delivery_pincode: string;
}

export interface OrderInput extends DeliveryInput {
  pharmacy_id: number;
  items: { medicine_id: number; quantity: number }[];
  payment_method: PaymentMethod;
  prescription_appointment_id: number | null;
  prescription_report_id: number | null;
}

export interface CheckoutOptions {
  online_payment: boolean;
  prescriptions: PrescriptionOption[];
}

export interface PaymentStart {
  key_id: string;
  razorpay_order_id: string;
  amount: number;
  currency: string;
  name: string;
  email: string;
  phone: string | null;
}

export interface PaymentResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface AuditEvent {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export type ArticleCategory =
  "booking" | "payments" | "reports" | "video" | "pharmacy" | "account" | "ai" | "health";

export interface KbArticle {
  id: string;
  title: string;
  category: ArticleCategory;
  body: string;
  status: "draft" | "published";
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface KbArticleInput {
  title: string;
  category: ArticleCategory;
  body: string;
}

export interface AiCheckRow {
  id: string;
  report_id: string;
  report_title: string;
  patient_name: string;
  requested_by_doctor: boolean;
  verdict: FractureVerdict;
  confidence: "low" | "medium" | "high";
  review_status: FractureCheck["review_status"];
  reviewer_name: string | null;
  flags: string[];
  model_calls: number;
  total_tokens: number;
  latency_ms: number;
  created_at: string;
}

export interface AiSummary {
  days: number;
  enabled: boolean;
  model: string;
  prompt_version: string;
  limits: {
    per_minute: number;
    per_day: number;
    patient_checks_per_day: number;
    thinking_budget: number;
  };
  usage: { last_minute: number; last_day: number; per_minute_limit: number; per_day_limit: number };
  checks: {
    total: number;
    by_patients: number;
    by_doctors: number;
    avg_model_calls: number | null;
    avg_tokens: number | null;
    avg_latency_ms: number | null;
    zoom_rate: number | null;
  };
  verdicts: Record<FractureVerdict, number>;
  reviews: {
    unreviewed: number;
    agreed: number;
    disagreed: number;
    agreement_rate: number | null;
    overdue: number;
  };
  flags: Record<string, number>;
  calls: {
    total: number;
    ok: number;
    rate_limited: number;
    error: number;
    error_rate: number | null;
    tokens: number;
    avg_latency_ms: number | null;
  };
  daily: { date: string; checks: number; calls: number; errors: number }[];
}

export interface EvalGate {
  value: number | null;
  target: string;
  pass: boolean;
}

export interface EvalRun {
  name: string;
  model: string;
  prompt_version: string;
  finished_at: string;
  cases: number;
  passed: boolean;
  gates: Record<string, EvalGate>;
  summary: Record<string, number | null>;
}

export interface AdminOverview {
  people: { patients: number; new_patients_7d: number; doctors: number; pharmacies: number };
  attention: {
    doctors_pending: number;
    pharmacies_pending: number;
    orders_waiting: number;
    ai_unreviewed: number;
  };
  appointments: { today: number; upcoming: number; completed_7d: number; cancelled_7d: number };
  orders: { open: number; delivered_30d: number; revenue_30d: number };
  ai: { enabled: boolean; checks_7d: number; calls_today: number; daily_limit: number };
  daily_appointments: { date: string; booked: number; completed: number }[];
  recent_activity: AuditEvent[];
}
