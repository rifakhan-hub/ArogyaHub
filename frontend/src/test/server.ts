import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type {
  AiSuggestion,
  Appointment,
  AvailabilityBlock,
  ChatMessage,
  Contact,
  ConsultationReport,
  Doctor,
  DoctorDocument,
  FractureCheck,
  KbArticle,
  KbArticleInput,
  AuditEvent,
  Offer,
  Order,
  OrderInput,
  PartnerPharmacy,
  Patient,
  Pharmacy,
  Report,
  ShopMedicine,
  ShopMedicineInput,
  StockItem,
  Role,
  User,
} from "@/api/types";

export const PASSWORD = "test-password-1";
export const EMAIL_CODE = "123456";
export const APP_CODE = "654321";
export const BACKUP_CODES = Array.from({ length: 8 }, (_, i) => `a1b2-c3d${i}`);
export const MFA_SETUP = {
  secret: "JBSWY3DPEHPK3PXP",
  uri: "otpauth://totp/AarogyaHub:kavya%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=AarogyaHub",
  qr_code: "data:image/svg+xml;base64,PHN2Zy8+",
  setup_token: "setup-token",
};
const API = "*/api/v1";

function makeUser(id: string, name: string, email: string, role: Role): User {
  return {
    id,
    name,
    email,
    phone: null,
    city: "Ludhiana",
    role,
    is_active: true,
    is_email_verified: true,
    mfa_enabled: role === "doctor",
    blocked_reason: null,
    created_at: "2026-09-01T05:00:00Z",
    last_login_at: null,
  };
}

function makeDoctor(id: string, user: User, status: Doctor["verification_status"]): Doctor {
  return {
    id,
    user_id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    city: user.city,
    is_active: true,
    specialization: "Dermatology",
    license_number: `PMC-${id}000`,
    council: "Punjab Medical Council",
    experience_years: 8,
    consultation_fee: 500,
    qualifications: "MBBS, MD",
    bio: null,
    verification_status: status,
    rejection_reason: null,
    submitted_at: "2026-10-01T05:00:00Z",
    reviewed_at: status === "pending" ? null : "2026-10-02T05:00:00Z",
  };
}

export let users: User[] = [];
export let doctors: Doctor[] = [];
export let health: Record<
  string,
  Pick<Patient, "date_of_birth" | "gender" | "blood_group" | "allergies">
> = {};
export let appointments: Appointment[] = [];
export let blocks: AvailabilityBlock[] = [];
export let reports: Report[] = [];
export let documents: DoctorDocument[] = [];
export let consultationReports: Record<string, ConsultationReport> = {};
export let aiSuggestions: AiSuggestion[] = [];
export let fractureChecks: FractureCheck[] = [];
export let auditEvents: AuditEvent[] = [];
export let kbArticles: KbArticle[] = [];
export let chats: Record<string, ChatMessage[]> = {};
export let pharmacies: Pharmacy[] = [];
export let partners: PartnerPharmacy[] = [];
export let medicines: ShopMedicine[] = [];
export let stock: StockItem[] = [];
export let orders: Order[] = [];
let sessionUserId: string | null = null;
let nextId = 100;

const MINUTE = 60_000;
const at = (minutesFromNow: number) => new Date(Date.now() + minutesFromNow * MINUTE).toISOString();

function printDetails() {
  return {
    consulted_at: at(-60 * 24 * 5),
    doctor_name: "Dr. Anjali Mehta",
    specialization: "Dermatology",
    doctor_qualifications: "MBBS, MD",
    doctor_registration: "PMC-1001 · Punjab Medical Council",
    patient_name: "Priya Sharma",
    patient_age: 32,
    patient_gender: "female",
    patient_allergies: "Penicillin",
  };
}

function makeAppointment(
  id: string,
  minutesFromNow: number,
  status: Appointment["status"],
  patient = "2",
): Appointment {
  return {
    id,
    doctor_id: "10",
    doctor_name: "Dr. Anjali Mehta",
    specialization: "Dermatology",
    patient_id: patient,
    patient_name: patient === "2" ? "Priya Sharma" : "Rahul Verma",
    start_time: at(minutesFromNow),
    end_time: at(minutesFromNow + 30),
    status,
    reason: "Skin rash",
    fee: 500,
    cancel_reason: null,
    created_at: at(-60 * 24 * 7),
  };
}

export function resetData() {
  aiSuggestions = [];
  fractureChecks = [];
  kbArticles = [];
  auditEvents = [
    {
      id: "a1",
      actor_name: "Admin",
      action: "doctor.approved",
      target_type: "doctor",
      target_id: "10",
      summary: "Approved Dr. Anjali Mehta",
      details: null,
      ip_address: "127.0.0.1",
      created_at: new Date().toISOString(),
    },
    {
      id: "a2",
      actor_name: "Admin",
      action: "patient.blocked",
      target_type: "patient",
      target_id: "2",
      summary: "Blocked Rahul Verma",
      details: { reason: "Abusive messages to doctors" },
      ip_address: "127.0.0.1",
      created_at: new Date().toISOString(),
    },
  ];
  pharmacies = [
    makePharmacy("partner-70", "Care Plus Pharmacy", "partner", {
      partner_id: "70",
      open_now: true,
      delivery_fee: 30,
      distance_km: 0.4,
    }),
    makePharmacy("g-71", "City Chemist", "google", {
      open_now: null,
      rating: 4.2,
      rating_count: 87,
      distance_km: 1.2,
    }),
    makePharmacy("g-72", "Night Owl Medicos", "google", {
      open_now: true,
      hours: "Open 24 hours",
      distance_km: 2.5,
    }),
  ];
  partners = [
    makePartner("70", "Care Plus Pharmacy", "verified"),
    makePartner("73", "Lake Pharmacy", "pending"),
  ];
  medicines = [
    makeMedicine("80", "Paracetamol 500", false, { lowest_price: 25, pharmacy_count: 1 }),
    makeMedicine("81", "Amoxicillin 500", true, { mrp: 120, lowest_price: 110, pharmacy_count: 1 }),
  ];
  stock = [
    { id: "90", medicine: medicines[0], price: 25, quantity: 20, updated_at: at(-60) },
    { id: "91", medicine: medicines[1], price: 110, quantity: 4, updated_at: at(-60) },
  ];
  orders = [];
  users = [
    makeUser("1", "Admin", "admin@aarogyahub.in", "admin"),
    makeUser("2", "Priya Sharma", "priya@example.com", "patient"),
    makeUser("3", "Rahul Verma", "rahul@example.com", "patient"),
    makeUser("4", "Dr. Anjali Mehta", "mehta@example.com", "doctor"),
    makeUser("5", "Dr. Ravi Kapoor", "kapoor@example.com", "doctor"),
    makeUser("6", "Ramesh Kumar", "careplus@example.com", "pharmacy"),
  ];
  doctors = [makeDoctor("10", users[3], "verified"), makeDoctor("11", users[4], "pending")];
  health = {
    "2": {
      date_of_birth: "1994-05-17",
      gender: "female",
      blood_group: "B+",
      allergies: "Penicillin",
    },
  };
  appointments = [
    makeAppointment("20", 60 * 24, "scheduled"),
    makeAppointment("21", -5, "scheduled", "3"),
    makeAppointment("22", -60 * 24 * 5, "completed"),
  ];
  consultationReports = {
    "22": {
      id: "1",
      consultation_id: "1",
      symptoms: "Itchy rash",
      diagnosis: "Contact dermatitis",
      medicines: [
        { name: "Cetirizine", dose: "10 mg", frequency: "At night", days: 5, notes: "After food" },
      ],
      prescription: null,
      advice: null,
      follow_up_date: null,
      updated_at: at(-60 * 24 * 5),
      ...printDetails(),
    },
  };
  blocks = [
    { id: "30", day_of_week: 0, start_time: "09:00:00", end_time: "12:00:00", slot_minutes: 15 },
  ];
  reports = [
    {
      id: "40",
      title: "Blood test - CBC",
      report_type: "pdf",
      file_name: "cbc.pdf",
      content_type: "application/pdf",
      size: 240_000,
      uploaded_at: at(-60 * 24 * 3),
      shared_with: [
        { doctor_id: "10", doctor_name: "Dr. Anjali Mehta", shared_at: at(-60 * 24 * 2) },
      ],
    },
  ];
  documents = [];
  chats = {};
  sessionUserId = null;
}

export function startSession(role: Role) {
  const user = users.find((u) => u.role === role)!;
  sessionUserId = user.id;
  return user;
}

const fail = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message } }, { status });

const tokenFor = (user: User) => ({ access_token: `token-${user.id}`, token_type: "bearer", user });

const signedInUser = (request: Request) => {
  const id = request.headers.get("Authorization")?.replace("Bearer token-", "");
  return users.find((u) => u.id === id);
};

const newId = () => String(nextId++);

const mine = (request: Request) => {
  const user = signedInUser(request);
  if (!user) return [];
  if (user.role === "patient") return appointments.filter((a) => a.patient_id === user.id);
  const doctor = doctors.find((d) => d.user_id === user.id);
  return appointments.filter((a) => a.doctor_id === doctor?.id);
};

const findAppointment = (id: unknown) => appointments.find((a) => a.id === id)!;

const page = <T>(items: T[]) => ({ items, total: items.length, page: 1, page_size: 20 });

const EMPTY_HEALTH = { date_of_birth: null, gender: null, blood_group: null, allergies: null };
const patientOut = (user: User): Patient => ({ ...user, ...EMPTY_HEALTH, ...health[user.id] });

function makePharmacy(
  id: string,
  name: string,
  source: Pharmacy["source"],
  extra: Partial<Pharmacy>,
): Pharmacy {
  return {
    id,
    source,
    partner_id: null,
    name,
    address: "Sector 17, Chandigarh 160017",
    phone: "+919800000010",
    latitude: 30.74,
    longitude: 76.78,
    open_now: null,
    hours: source === "partner" ? "09:00 – 21:00" : null,
    rating: null,
    rating_count: null,
    maps_url: `https://maps.google.com/?q=${id}`,
    delivery_fee: null,
    distance_km: null,
    ...extra,
  };
}

function makePartner(
  id: string,
  name: string,
  status: PartnerPharmacy["verification_status"],
): PartnerPharmacy {
  return {
    id,
    owner_name: "Ramesh Kumar",
    email: "careplus@example.com",
    name,
    drug_licence_number: `PB-CHD-${id}`,
    gstin: null,
    address: "SCO 12, Sector 17-C",
    city: "Chandigarh",
    pincode: "160017",
    phone: "+919800000010",
    latitude: 30.74,
    longitude: 76.78,
    open_24_hours: false,
    opens_at: "09:00:00",
    closes_at: "21:00:00",
    delivery_fee: 30,
    min_order: 100,
    verification_status: status,
    rejection_reason: null,
    created_at: at(-60 * 24),
    reviewed_at: null,
  };
}

function makeMedicine(
  id: string,
  name: string,
  rx: boolean,
  extra: Partial<ShopMedicine> = {},
): ShopMedicine {
  return {
    id,
    name,
    composition: `${name} mg`,
    form: "Tablet",
    pack: "Strip of 10",
    manufacturer: null,
    mrp: 30,
    prescription_required: rx,
    description: null,
    is_active: true,
    lowest_price: null,
    pharmacy_count: 0,
    ...extra,
  };
}

function offerFor(item: StockItem): Offer {
  const partner = partners[0];
  return {
    stock_id: item.id,
    pharmacy_id: partner.id,
    pharmacy_name: partner.name,
    address: `${partner.address}, ${partner.city}`,
    open_now: true,
    delivery_fee: partner.delivery_fee,
    min_order: partner.min_order,
    price: item.price,
    quantity: item.quantity,
    distance_km: null,
  };
}

const CONSULTATION_RX = {
  kind: "consultation" as const,
  id: "22",
  label: "Dr. Anjali Mehta, 25 Nov 2026",
  medicines: ["Cetirizine 10 mg"],
};

function makeOrder(body: OrderInput): Order {
  const items = body.items.map((line) => {
    const item = stock.find((s) => s.medicine.id === String(line.medicine_id))!;
    return {
      medicine_id: item.medicine.id,
      name: item.medicine.name,
      pack: item.medicine.pack,
      price: item.price,
      quantity: line.quantity,
      prescription_required: item.medicine.prescription_required,
    };
  });
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const partner = partners[0];
  return {
    id: newId(),
    status: "placed",
    payment_method: body.payment_method,
    payment_status: "pending",
    subtotal,
    delivery_fee: partner.delivery_fee,
    total: subtotal + partner.delivery_fee,
    pharmacy_id: partner.id,
    pharmacy_name: partner.name,
    pharmacy_phone: partner.phone,
    patient_name: "Priya Sharma",
    delivery_name: body.delivery_name,
    delivery_phone: body.delivery_phone,
    delivery_address: body.delivery_address,
    delivery_city: body.delivery_city,
    delivery_pincode: body.delivery_pincode,
    reject_reason: null,
    items,
    prescription: body.prescription_appointment_id ? CONSULTATION_RX : null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

const ORDER_GROUPS: Record<string, Order["status"][]> = {
  new: ["placed"],
  active: ["confirmed", "packed", "out_for_delivery"],
  done: ["delivered", "cancelled", "rejected"],
};

const NEXT_STATUS: Record<string, Order["status"]> = {
  confirm: "confirmed",
  reject: "rejected",
  pack: "packed",
  dispatch: "out_for_delivery",
  deliver: "delivered",
};

function addSuggestion(kind: AiSuggestion["kind"], content: AiSuggestion["content"]) {
  const suggestion: AiSuggestion = {
    id: newId(),
    kind,
    status: "pending",
    content,
    model: "gemini-2.5-flash",
    doctor_name: "Dr. Anjali Mehta",
    created_at: new Date().toISOString(),
    reviewed_at: null,
  };
  aiSuggestions.push(suggestion);
  return suggestion;
}

function audit(action: string, summary: string) {
  auditEvents.unshift({
    id: newId(),
    actor_name: "Admin",
    action,
    target_type: action.split(".")[0],
    target_id: null,
    summary,
    details: null,
    ip_address: "127.0.0.1",
    created_at: new Date().toISOString(),
  });
}

export function addFractureCheck(reportId: string, changes: Partial<FractureCheck> = {}) {
  const check = { ...makeFractureCheck(reportId), ...changes };
  fractureChecks.unshift(check);
  return check;
}

function makeFractureCheck(reportId: string): FractureCheck {
  return {
    id: newId(),
    report_id: reportId,
    verdict: "possible_fracture",
    confidence: "medium",
    result: {
      verdict: "possible_fracture",
      confidence: "medium",
      body_region: "wrist",
      image_quality: "good",
      findings: [
        {
          image: 1,
          location: "distal radius",
          description: "Thin lucent line",
          box: [500, 300, 600, 450],
        },
      ],
      patient: {
        headline: "The AI thinks there may be a fracture",
        summary: "It marked 1 area near the wrist that could be a break in the bone.",
        next_steps: ["Book an orthopaedic (bone) doctor and share this scan with them."],
        urgent_signs: "Go to an emergency department now if the limb is cold or numb.",
      },
      disclaimer: "AI result, not checked by a doctor. It can be wrong.",
      images_checked: 1,
      limitations: "One view only",
      doctor_summary: "Possible undisplaced distal radius fracture.",
      flags: ["zoomed"],
      trace: [
        { step: "prepare_images", type: "tool", ms: 12 },
        { step: "first_read", type: "model", ms: 4100, outcome: "ok" },
      ],
    },
    model: "gemini-2.5-flash",
    prompt_version: "fracture-v1",
    model_calls: 1,
    total_tokens: 850,
    latency_ms: 4200,
    requested_by_doctor: sessionUserId !== "2",
    created_at: new Date().toISOString(),
    review_status: "unreviewed",
    reviewer_name: null,
    doctor_note: null,
    reviewed_at: null,
    cached: false,
  };
}

function viewFractureCheck(check: FractureCheck): FractureCheck {
  if (sessionUserId !== "2") return check;
  const r = check.result;
  return {
    ...check,
    result: {
      verdict: r.verdict,
      confidence: r.confidence,
      body_region: r.body_region,
      image_quality: r.image_quality,
      patient: r.patient,
      disclaimer: r.disclaimer,
      images_checked: r.images_checked,
      findings: r.findings.map((f) => ({ image: f.image, location: f.location, box: f.box })),
    },
  };
}

export const chatKey = (patientId: string, doctorId: string) => `${patientId}-${doctorId}`;

function pairFor(request: Request, contactId: string) {
  const user = signedInUser(request);
  const found = mine(request).find((a) =>
    user?.role === "patient" ? a.doctor_id === contactId : a.patient_id === contactId,
  );
  return found ? chatKey(found.patient_id, found.doctor_id) : null;
}

export const handlers = [
  http.get(`${API}/messages/contacts`, ({ request }) => {
    const user = signedInUser(request)!;
    const side = user.role === "patient" ? "patient" : "doctor";
    const contacts = new Map<string, Contact>();
    for (const a of mine(request)) {
      const id = side === "patient" ? a.doctor_id : a.patient_id;
      const thread = chats[chatKey(a.patient_id, a.doctor_id)] ?? [];
      const last = thread.at(-1);
      const known = contacts.get(id);
      contacts.set(id, {
        id,
        name: side === "patient" ? a.doctor_name : a.patient_name,
        detail: side === "patient" ? a.specialization : null,
        last_message: last?.body ?? null,
        last_sender: last?.sender ?? null,
        last_at: last?.created_at ?? null,
        unread: thread.filter((m) => m.sender !== side && !m.read).length,
        attended: (known?.attended ?? false) || a.status === "completed",
        last_visit: known && known.last_visit > a.start_time ? known.last_visit : a.start_time,
      });
    }
    return HttpResponse.json([...contacts.values()]);
  }),

  http.get(`${API}/messages/:id`, ({ request, params }) => {
    const user = signedInUser(request)!;
    const side = user.role === "patient" ? "patient" : "doctor";
    const key = pairFor(request, String(params.id));
    if (!key)
      return fail(404, "NOT_FOUND", "You can only message people you have an appointment with.");
    const thread = chats[key] ?? [];
    thread.forEach((m) => {
      if (m.sender !== side) m.read = true;
    });
    return HttpResponse.json(thread);
  }),

  http.post(`${API}/messages/:id`, async ({ request, params }) => {
    const user = signedInUser(request)!;
    const key = pairFor(request, String(params.id));
    if (!key)
      return fail(404, "NOT_FOUND", "You can only message people you have an appointment with.");
    const { body } = (await request.json()) as { body: string };
    const message: ChatMessage = {
      id: newId(),
      sender: user.role === "patient" ? "patient" : "doctor",
      body: body.trim(),
      created_at: new Date().toISOString(),
      read: false,
    };
    chats[key] = [...(chats[key] ?? []), message];
    return HttpResponse.json(message, { status: 201 });
  }),

  http.get(`${API}/pharmacies/nearby`, () => HttpResponse.json({ items: pharmacies, live: true })),

  http.get(`${API}/pharmacies`, ({ request }) => {
    const q = (new URL(request.url).searchParams.get("q") ?? "").toLowerCase();
    const found = q
      ? pharmacies.filter((p) => `${p.name} ${p.address}`.toLowerCase().includes(q))
      : pharmacies.filter((p) => p.source === "partner");
    return HttpResponse.json({
      items: found.map((p) => ({ ...p, distance_km: null })),
      live: true,
    });
  }),

  http.post(`${API}/auth/register/pharmacy`, async ({ request }) => {
    const body = (await request.json()) as { pharmacy_name: string; drug_licence_number: string };
    if (partners.some((p) => p.drug_licence_number === body.drug_licence_number)) {
      return fail(409, "LICENCE_TAKEN", "Another pharmacy has already registered this licence.");
    }
    const partner = { ...makePartner(newId(), body.pharmacy_name, "pending"), ...body };
    partners.push(partner);
    return HttpResponse.json(partner, { status: 201 });
  }),

  http.get(`${API}/admin/pharmacies`, ({ request }) => {
    const status = new URL(request.url).searchParams.get("status");
    return HttpResponse.json(
      page(partners.filter((p) => !status || p.verification_status === status)),
    );
  }),

  http.post(`${API}/admin/pharmacies`, async ({ request }) => {
    const body = (await request.json()) as { name: string; pharmacy_name: string };
    const partner = {
      ...makePartner(newId(), body.pharmacy_name, "verified"),
      owner_name: body.name,
    };
    partners.push(partner);
    return HttpResponse.json(partner, { status: 201 });
  }),

  http.post(`${API}/admin/pharmacies/:id/verify`, async ({ params, request }) => {
    const body = (await request.json()) as { action: string; reason?: string };
    const partner = partners.find((p) => p.id === params.id)!;
    partner.verification_status = body.action === "approve" ? "verified" : "rejected";
    partner.rejection_reason = body.reason ?? null;
    return HttpResponse.json(partner);
  }),

  http.get(`${API}/pharmacy/me`, () => HttpResponse.json(partners[0])),

  http.put(`${API}/pharmacy/me`, async ({ request }) => {
    Object.assign(partners[0], await request.json());
    return HttpResponse.json(partners[0]);
  }),

  http.get(`${API}/pharmacy/me/stock`, ({ request }) => {
    const low = new URL(request.url).searchParams.get("low") === "true";
    return HttpResponse.json(stock.filter((s) => !low || s.quantity < 10));
  }),

  http.post(`${API}/pharmacy/me/stock`, async ({ request }) => {
    const body = (await request.json()) as { medicine_id: number; price: number; quantity: number };
    const medicine = medicines.find((m) => m.id === String(body.medicine_id))!;
    const item = {
      id: newId(),
      medicine,
      price: body.price,
      quantity: body.quantity,
      updated_at: at(0),
    };
    stock.push(item);
    return HttpResponse.json(item, { status: 201 });
  }),

  http.put(`${API}/pharmacy/me/stock/:id`, async ({ params, request }) => {
    const item = stock.find((s) => s.id === params.id)!;
    Object.assign(item, await request.json());
    return HttpResponse.json(item);
  }),

  http.delete(`${API}/pharmacy/me/stock/:id`, ({ params }) => {
    stock = stock.filter((s) => s.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API}/pharmacy/me/medicines`, async ({ request }) => {
    const body = (await request.json()) as ShopMedicineInput;
    const medicine = { ...makeMedicine(newId(), body.name, body.prescription_required), ...body };
    medicines.push(medicine);
    return HttpResponse.json(medicine, { status: 201 });
  }),

  http.get(`${API}/pharmacy/me/orders`, ({ request }) => {
    const group = new URL(request.url).searchParams.get("group") ?? "new";
    return HttpResponse.json(page(orders.filter((o) => ORDER_GROUPS[group].includes(o.status))));
  }),

  http.post(`${API}/pharmacy/me/orders/:id/status`, async ({ params, request }) => {
    const body = (await request.json()) as { action: string; reason?: string };
    const order = orders.find((o) => o.id === params.id)!;
    order.status = NEXT_STATUS[body.action];
    if (body.action === "reject") order.reject_reason = body.reason ?? null;
    if (body.action === "deliver" && order.payment_method === "cod") order.payment_status = "paid";
    return HttpResponse.json(order);
  }),

  http.get(`${API}/medicines`, ({ request }) => {
    const q = (new URL(request.url).searchParams.get("q") ?? "").toLowerCase();
    const found = medicines.filter((m) => `${m.name} ${m.composition}`.toLowerCase().includes(q));
    return HttpResponse.json(page(found));
  }),

  http.get(`${API}/medicines/:id`, ({ params }) => {
    const medicine = medicines.find((m) => m.id === params.id);
    if (!medicine) return fail(404, "NOT_FOUND", "We could not find that medicine.");
    const offers = stock
      .filter((s) => s.medicine.id === medicine.id && s.quantity > 0)
      .map(offerFor);
    return HttpResponse.json({ ...medicine, offers });
  }),

  http.get(`${API}/orders/checkout-options`, () =>
    HttpResponse.json({ online_payment: false, prescriptions: [CONSULTATION_RX] }),
  ),

  http.post(`${API}/orders`, async ({ request }) => {
    const body = (await request.json()) as OrderInput;
    const order = makeOrder(body);
    const needsPrescription = order.items.some((i) => i.prescription_required);
    if (needsPrescription && !body.prescription_appointment_id && !body.prescription_report_id) {
      return fail(422, "PRESCRIPTION_REQUIRED", "Some medicines need a doctor's prescription.");
    }
    orders.push(order);
    return HttpResponse.json(order, { status: 201 });
  }),

  http.get(`${API}/orders/me`, () => HttpResponse.json(page(orders))),

  http.get(`${API}/orders/:id`, ({ params }) => {
    const order = orders.find((o) => o.id === params.id);
    return order
      ? HttpResponse.json(order)
      : fail(404, "NOT_FOUND", "We could not find that order.");
  }),

  http.post(`${API}/orders/:id/cancel`, ({ params }) => {
    const order = orders.find((o) => o.id === params.id)!;
    order.status = "cancelled";
    return HttpResponse.json(order);
  }),

  http.get(`${API}/admin/medicines`, () => HttpResponse.json(page(medicines))),

  http.post(`${API}/admin/medicines`, async ({ request }) => {
    const body = (await request.json()) as ShopMedicineInput;
    const medicine = { ...makeMedicine(newId(), body.name, body.prescription_required), ...body };
    medicines.push(medicine);
    return HttpResponse.json(medicine, { status: 201 });
  }),

  http.put(`${API}/admin/medicines/:id`, async ({ params, request }) => {
    const medicine = medicines.find((m) => m.id === params.id)!;
    Object.assign(medicine, await request.json());
    return HttpResponse.json(medicine);
  }),

  http.get(`${API}/admin/orders`, () => HttpResponse.json(page(orders))),

  http.post(`${API}/ai/chat`, () =>
    HttpResponse.json({
      reply: "A skin specialist can help with an itchy rash.",
      urgent: false,
      specialization: "Dermatology",
      doctors: doctors
        .filter((d) => d.verification_status === "verified")
        .map((d) => ({ ...d, next_slot: new Date(Date.now() + 90 * 60_000).toISOString() })),
    }),
  ),

  http.post(`${API}/appointments/:id/consultation/ai/prescription`, () =>
    HttpResponse.json(
      addSuggestion("prescription", {
        medicines: [
          {
            name: "Cetirizine",
            dose: "10 mg",
            frequency: "At night",
            days: 5,
            notes: "After food",
          },
        ],
        advice: "Avoid the new soap",
        follow_up_days: 7,
        warnings: ["Can cause drowsiness"],
      }),
    ),
  ),

  http.get(`${API}/reports/:id/dicom`, ({ params }) =>
    HttpResponse.json({
      report_id: params.id,
      study_uid: "1.2.3",
      study_date: "2026-01-10",
      description: "CT Chest",
      modality: "CT",
      body_part: "CHEST",
      series_count: 1,
      instance_count: 3,
    }),
  ),

  http.post(`${API}/reports/:id/dicom/ai`, () =>
    HttpResponse.json(
      addSuggestion("scan", {
        findings: ["No obvious abnormality"],
        impression: "Normal chest CT image",
        confidence: "medium",
        limitations: "Single image only",
      }),
    ),
  ),

  http.get(`${API}/reports/:id/dicom/ai`, () => {
    const scans = aiSuggestions.filter((s) => s.kind === "scan");
    const patient = sessionUserId === "2";
    return HttpResponse.json(patient ? scans.filter((s) => s.status === "accepted") : scans);
  }),

  http.get(`${API}/admin/overview`, () =>
    HttpResponse.json({
      people: { patients: 2, new_patients_7d: 1, doctors: 1, pharmacies: 2 },
      attention: {
        doctors_pending: doctors.filter((d) => d.verification_status === "pending").length,
        pharmacies_pending: 0,
        orders_waiting: 3,
        ai_unreviewed: fractureChecks.filter((c) => c.review_status === "unreviewed").length,
      },
      appointments: { today: 4, upcoming: 9, completed_7d: 12, cancelled_7d: 1 },
      orders: { open: 5, delivered_30d: 20, revenue_30d: 15400 },
      ai: { enabled: true, checks_7d: fractureChecks.length, calls_today: 170, daily_limit: 200 },
      daily_appointments: Array.from({ length: 14 }, (_, i) => ({
        date: `2026-12-${String(i + 1).padStart(2, "0")}`,
        booked: i % 4,
        completed: i % 2,
      })),
      recent_activity: auditEvents.slice(0, 8),
    }),
  ),

  http.get(`${API}/admin/audit/export`, () =>
    HttpResponse.text("time_utc,actor,action\n", { headers: { "Content-Type": "text/csv" } }),
  ),

  http.get(`${API}/admin/audit`, ({ request }) => {
    const url = new URL(request.url);
    const area = url.searchParams.get("area");
    const q = url.searchParams.get("q")?.toLowerCase();
    return HttpResponse.json(
      page(
        auditEvents.filter(
          (e) =>
            (!area || e.action.startsWith(`${area}.`)) &&
            (!q || `${e.summary} ${e.actor_name}`.toLowerCase().includes(q)),
        ),
      ),
    );
  }),

  http.get(`${API}/admin/kb/articles`, ({ request }) => {
    const status = new URL(request.url).searchParams.get("status");
    return HttpResponse.json(page(kbArticles.filter((a) => !status || a.status === status)));
  }),

  http.post(`${API}/admin/kb/articles`, async ({ request }) => {
    const body = (await request.json()) as KbArticleInput;
    if (body.body.length < 20)
      return fail(422, "VALIDATION_ERROR", "The article needs at least 20 characters.");
    const now = new Date().toISOString();
    const article: KbArticle = {
      ...body,
      id: newId(),
      status: "draft",
      updated_by: "Admin",
      created_at: now,
      updated_at: now,
      published_at: null,
    };
    kbArticles.unshift(article);
    audit("kb.created", `Created draft “${article.title}”`);
    return HttpResponse.json(article, { status: 201 });
  }),

  http.put(`${API}/admin/kb/articles/:id`, async ({ params, request }) => {
    const article = kbArticles.find((a) => a.id === params.id)!;
    Object.assign(article, await request.json(), { updated_at: new Date().toISOString() });
    audit("kb.updated", `Edited “${article.title}”`);
    return HttpResponse.json(article);
  }),

  http.post(`${API}/admin/kb/articles/:id/:action`, ({ params }) => {
    const article = kbArticles.find((a) => a.id === params.id)!;
    const publish = params.action === "publish";
    article.status = publish ? "published" : "draft";
    article.published_at = publish ? new Date().toISOString() : null;
    audit(`kb.${params.action}ed`, `${publish ? "Published" : "Unpublished"} “${article.title}”`);
    return HttpResponse.json(article);
  }),

  http.delete(`${API}/admin/kb/articles/:id`, ({ params }) => {
    kbArticles = kbArticles.filter((a) => a.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/admin/ai/summary`, ({ request }) => {
    const days = Number(new URL(request.url).searchParams.get("days") ?? 7);
    return HttpResponse.json({
      days,
      enabled: true,
      model: "gemini-2.5-flash",
      prompt_version: "fracture-v1",
      limits: { per_minute: 8, per_day: 200, patient_checks_per_day: 3, thinking_budget: 1024 },
      usage: { last_minute: 2, last_day: 170, per_minute_limit: 8, per_day_limit: 200 },
      checks: {
        total: fractureChecks.length,
        by_patients: fractureChecks.length,
        by_doctors: 0,
        avg_model_calls: 1.3,
        avg_tokens: 2354,
        avg_latency_ms: 11200,
        zoom_rate: 0.3,
      },
      verdicts: {
        possible_fracture: fractureChecks.length,
        no_fracture_seen: 0,
        unclear: 0,
        not_xray: 0,
      },
      reviews: { unreviewed: 1, agreed: 3, disagreed: 1, agreement_rate: 0.75, overdue: 1 },
      flags: { low_confidence_negative: 2, removed_medicine: 1 },
      calls: {
        total: 10,
        ok: 9,
        rate_limited: 1,
        error: 0,
        error_rate: 0.1,
        tokens: 23540,
        avg_latency_ms: 8000,
      },
      daily: Array.from({ length: days }, (_, i) => ({
        date: `2026-12-${String(i + 1).padStart(2, "0")}`,
        checks: i % 3,
        calls: i % 5,
        errors: 0,
      })),
    });
  }),

  http.get(`${API}/admin/ai/checks/:id`, ({ params }) =>
    HttpResponse.json(fractureChecks.find((c) => c.id === params.id)),
  ),

  http.get(`${API}/admin/ai/checks`, () =>
    HttpResponse.json(
      page(
        fractureChecks.map((c) => ({
          id: c.id,
          report_id: c.report_id,
          report_title: "Wrist X-ray",
          patient_name: "Priya Sharma",
          requested_by_doctor: c.requested_by_doctor,
          verdict: c.verdict,
          confidence: c.confidence,
          review_status: c.review_status,
          reviewer_name: c.reviewer_name,
          flags: c.result.flags ?? [],
          model_calls: c.model_calls,
          total_tokens: c.total_tokens,
          latency_ms: c.latency_ms,
          created_at: c.created_at,
        })),
      ),
    ),
  ),

  http.get(`${API}/admin/ai/evals`, () =>
    HttpResponse.json([
      {
        name: "live-10",
        model: "gemini-2.5-flash",
        prompt_version: "fracture-v1",
        finished_at: "2026-12-04T10:00:00+00:00",
        cases: 10,
        passed: false,
        gates: {
          referral_sensitivity: { value: 0.6, target: ">= 0.9", pass: false },
          guardrail_leaks: { value: 0, target: "== 0", pass: true },
        },
        summary: { cases: 10 },
      },
    ]),
  ),

  http.get(`${API}/reports/:id/dicom/fracture-checks`, ({ params }) =>
    HttpResponse.json(
      fractureChecks.filter((c) => c.report_id === params.id).map(viewFractureCheck),
    ),
  ),

  http.post(`${API}/reports/:id/dicom/fracture-checks`, async ({ params, request }) => {
    const body = (await request.json()) as { consent: boolean };
    if (!body.consent)
      return fail(400, "CONSENT_REQUIRED", "Agree to send the images to the AI first.");
    const check = addFractureCheck(String(params.id));
    return HttpResponse.json(viewFractureCheck(check), { status: 201 });
  }),

  http.post(`${API}/fracture-checks/:id/review`, async ({ params, request }) => {
    const body = (await request.json()) as { agree: boolean; note: string };
    const check = fractureChecks.find((c) => c.id === params.id)!;
    check.review_status = body.agree ? "agreed" : "disagreed";
    check.reviewer_name = "Dr. Anjali Mehta";
    check.doctor_note = body.note || null;
    check.reviewed_at = new Date().toISOString();
    return HttpResponse.json(check);
  }),

  http.post(`${API}/ai/suggestions/:id/:decision`, ({ params }) => {
    const suggestion = aiSuggestions.find((s) => s.id === params.id)!;
    suggestion.status = params.decision === "accept" ? "accepted" : "rejected";
    suggestion.reviewed_at = new Date().toISOString();
    return HttpResponse.json(suggestion);
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { email: string; password: string };
    const user = users.find((u) => u.email === body.email.toLowerCase());
    if (!user || body.password !== PASSWORD) {
      return fail(
        401,
        "INVALID_CREDENTIALS",
        "That email and password don't match. Check them and try again.",
      );
    }
    if (user.mfa_enabled)
      return HttpResponse.json({ mfa_required: true, mfa_token: `mfa-${user.id}` });
    sessionUserId = user.id;
    return HttpResponse.json(tokenFor(user));
  }),

  http.post(`${API}/auth/login/mfa`, async ({ request }) => {
    const body = (await request.json()) as { mfa_token: string; code: string };
    const user = users.find((u) => `mfa-${u.id}` === body.mfa_token);
    if (!user)
      return fail(
        401,
        "MFA_EXPIRED",
        "Your sign-in timed out. Enter your email and password again.",
      );
    if (body.code !== APP_CODE && !BACKUP_CODES.includes(body.code.toLowerCase())) {
      return fail(
        400,
        "WRONG_CODE",
        "That code isn't right. Use the newest code from your authenticator app.",
      );
    }
    sessionUserId = user.id;
    return HttpResponse.json(tokenFor(user));
  }),

  http.post(`${API}/auth/email-code`, async ({ request }) => {
    const { email } = (await request.json()) as { email: string };
    if (users.some((u) => u.email === email.toLowerCase())) {
      return fail(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    return HttpResponse.json({ expires_in: 600, resend_in: 60 }, { status: 202 });
  }),

  http.post(`${API}/auth/email-code/verify`, async ({ request }) => {
    const { email, code } = (await request.json()) as { email: string; code: string };
    return code === EMAIL_CODE
      ? HttpResponse.json({ email_token: `email-${email}` })
      : fail(400, "WRONG_CODE", "That code isn't right. 4 tries left.");
  }),

  http.post(`${API}/auth/register/doctor/mfa`, () => HttpResponse.json(MFA_SETUP)),

  http.post(`${API}/auth/register/doctor/mfa/verify`, async ({ request }) => {
    const { code } = (await request.json()) as { code: string };
    return code === APP_CODE
      ? HttpResponse.json({ mfa_token: "signup-mfa" })
      : fail(
          400,
          "WRONG_CODE",
          "That code doesn't match. Check the time on your phone and try again.",
        );
  }),

  http.get(`${API}/auth/mfa`, ({ request }) => {
    const user = signedInUser(request)!;
    return HttpResponse.json({
      enabled: user.mfa_enabled,
      required: user.role === "doctor",
      backup_codes_left: user.mfa_enabled ? 8 : 0,
    });
  }),

  http.post(`${API}/auth/mfa/setup`, () => HttpResponse.json(MFA_SETUP)),

  http.post(`${API}/auth/mfa/enable`, async ({ request }) => {
    const { code } = (await request.json()) as { code: string };
    if (code !== APP_CODE) return fail(400, "WRONG_CODE", "That code doesn't match.");
    signedInUser(request)!.mfa_enabled = true;
    return HttpResponse.json({ backup_codes: BACKUP_CODES });
  }),

  http.post(`${API}/auth/mfa/disable`, async ({ request }) => {
    const { password, code } = (await request.json()) as { password: string; code: string };
    if (password !== PASSWORD) return fail(400, "WRONG_PASSWORD", "That password isn't right.");
    if (code !== APP_CODE) return fail(400, "WRONG_CODE", "That code isn't right.");
    signedInUser(request)!.mfa_enabled = false;
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API}/auth/mfa/backup-codes`, () =>
    HttpResponse.json({ backup_codes: BACKUP_CODES }),
  ),

  http.post(`${API}/auth/refresh`, () => {
    const user = users.find((u) => u.id === sessionUserId);
    return user
      ? HttpResponse.json(tokenFor(user))
      : fail(401, "NO_SESSION", "Log in to continue.");
  }),

  http.post(`${API}/auth/logout`, () => {
    sessionUserId = null;
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/doctors/me`, ({ request }) => {
    const me = signedInUser(request);
    if (me?.role === "doctor" && !me.mfa_enabled) {
      return fail(
        403,
        "MFA_SETUP_REQUIRED",
        "Set up an authenticator app to keep your account safe.",
      );
    }
    const doctor = doctors.find((d) => d.user_id === signedInUser(request)?.id);
    return doctor
      ? HttpResponse.json(doctor)
      : fail(404, "NO_DOCTOR_PROFILE", "Finish your doctor profile so an admin can review it.");
  }),

  http.get(`${API}/admin/doctors`, ({ request }) => {
    const status = new URL(request.url).searchParams.get("status");
    return HttpResponse.json(
      page(doctors.filter((d) => !status || d.verification_status === status)),
    );
  }),

  http.post(`${API}/admin/doctors/:id/verify`, async ({ params, request }) => {
    const body = (await request.json()) as { action: "approve" | "reject"; reason?: string };
    const doctor = doctors.find((d) => d.id === params.id)!;
    doctor.verification_status = body.action === "approve" ? "verified" : "rejected";
    doctor.rejection_reason = body.reason ?? null;
    return HttpResponse.json(doctor);
  }),

  http.get(`${API}/patients/me`, ({ request }) => {
    const user = signedInUser(request);
    return user?.role === "patient"
      ? HttpResponse.json(patientOut(user))
      : fail(403, "FORBIDDEN", "Only patients.");
  }),

  http.put(`${API}/patients/me`, async ({ request }) => {
    const user = signedInUser(request)!;
    const body = (await request.json()) as Patient;
    Object.assign(user, { name: body.name, phone: body.phone, city: body.city });
    health[user.id] = {
      date_of_birth: body.date_of_birth,
      gender: body.gender,
      blood_group: body.blood_group,
      allergies: body.allergies,
    };
    return HttpResponse.json(patientOut(user));
  }),

  http.get(`${API}/admin/patients/:id`, ({ params }) =>
    HttpResponse.json(patientOut(users.find((u) => u.id === params.id)!)),
  ),

  http.get(`${API}/admin/appointments/summary`, () => {
    const count = (status: string) => appointments.filter((a) => a.status === status).length;
    return HttpResponse.json({
      scheduled: count("scheduled"),
      in_progress: count("in_progress"),
      completed: count("completed"),
      cancelled: count("cancelled"),
      no_show: count("no_show"),
      total: appointments.length,
    });
  }),

  http.get(`${API}/admin/appointments`, ({ request }) => {
    const search = new URL(request.url).searchParams;
    const q = (search.get("q") ?? "").toLowerCase();
    const status = search.get("status");
    const listed = appointments.filter(
      (a) =>
        (!status || a.status === status) &&
        `${a.patient_name} ${a.doctor_name}`.toLowerCase().includes(q),
    );
    return HttpResponse.json(page(listed));
  }),

  http.get(`${API}/admin/appointments/:id`, ({ params }) => {
    const appointment = findAppointment(params.id);
    const report = consultationReports[appointment.id] ?? null;
    const consultation =
      appointment.status === "completed" || appointment.status === "in_progress"
        ? {
            id: "1",
            appointment_id: appointment.id,
            started_at: appointment.start_time,
            ended_at: appointment.status === "completed" ? appointment.end_time : null,
          }
        : null;
    return HttpResponse.json({ appointment, consultation, report });
  }),

  http.get(`${API}/admin/patients`, () =>
    HttpResponse.json(page(users.filter((u) => u.role === "patient"))),
  ),

  http.get(`${API}/doctors`, ({ request }) => {
    const search = new URL(request.url).searchParams;
    const q = (search.get("q") ?? "").toLowerCase();
    const specialization = search.get("specialization");
    const listed = doctors.filter(
      (d) =>
        d.verification_status === "verified" &&
        d.name.toLowerCase().includes(q) &&
        (!specialization || d.specialization === specialization),
    );
    return HttpResponse.json(page(listed.map((d) => ({ ...d, next_slot: at(90) }))));
  }),

  http.get(`${API}/doctors/:id/slots`, ({ request }) => {
    const date = new URL(request.url).searchParams.get("date");
    const slots = ["03:30", "04:00", "04:30"].map((t) => ({
      start: `${date}T${t}:00Z`,
      end: `${date}T${t}:00Z`,
    }));
    return HttpResponse.json(
      slots.filter((s) => !appointments.some((a) => a.start_time === s.start)),
    );
  }),

  http.post(`${API}/appointments`, async ({ request }) => {
    const body = (await request.json()) as {
      doctor_id: number;
      start_time: string;
      reason: string | null;
    };
    const appointment = {
      ...makeAppointment(newId(), 0, "scheduled"),
      start_time: body.start_time,
      reason: body.reason,
    };
    appointments.push(appointment);
    return HttpResponse.json(appointment, { status: 201 });
  }),

  http.get(`${API}/appointments/me`, ({ request }) => HttpResponse.json(mine(request))),

  http.post(`${API}/appointments/:id/cancel`, ({ params }) => {
    const appointment = findAppointment(params.id);
    appointment.status = "cancelled";
    return HttpResponse.json(appointment);
  }),

  http.post(`${API}/appointments/:id/no-show`, ({ params }) => {
    const appointment = findAppointment(params.id);
    appointment.status = "no_show";
    return HttpResponse.json(appointment);
  }),

  http.get(`${API}/appointments/:id`, ({ params }) =>
    HttpResponse.json(findAppointment(params.id)),
  ),

  http.post(`${API}/appointments/:id/consultation/join`, ({ params }) => {
    const appointment = findAppointment(params.id);
    if (appointment.status === "scheduled") {
      return HttpResponse.json({ status: "scheduled", waiting: true, ice_servers: [] });
    }
    if (appointment.status !== "in_progress")
      return fail(409, "CALL_CLOSED", "This consultation is over.");
    return HttpResponse.json({
      status: "in_progress",
      waiting: false,
      ice_servers: [{ urls: "stun:stun.example.com:3478" }],
    });
  }),

  http.post(`${API}/appointments/:id/consultation/start`, ({ params }) => {
    findAppointment(params.id).status = "in_progress";
    return HttpResponse.json(
      { id: "1", appointment_id: params.id, started_at: at(0), ended_at: null },
      { status: 201 },
    );
  }),

  http.post(`${API}/appointments/:id/consultation/end`, ({ params }) => {
    findAppointment(params.id).status = "completed";
    return HttpResponse.json({
      id: "1",
      appointment_id: params.id,
      started_at: at(-10),
      ended_at: at(0),
    });
  }),

  http.get(`${API}/appointments/:id/consultation/report`, ({ params }) => {
    const report = consultationReports[params.id as string];
    return report ? HttpResponse.json(report) : fail(404, "NO_REPORT", "No report yet.");
  }),

  http.put(`${API}/appointments/:id/consultation/report`, async ({ params, request }) => {
    const body = (await request.json()) as ConsultationReport;
    consultationReports[params.id as string] = {
      ...printDetails(),
      ...body,
      id: newId(),
      consultation_id: "1",
      updated_at: at(0),
    };
    return HttpResponse.json(consultationReports[params.id as string]);
  }),

  http.get(`${API}/doctors/me/availability`, () => HttpResponse.json(blocks)),

  http.post(`${API}/doctors/me/availability`, async ({ request }) => {
    const body = (await request.json()) as AvailabilityBlock;
    const start = `${body.start_time}:00`;
    const end = `${body.end_time}:00`;
    const overlap = blocks.some(
      (b) => b.day_of_week === body.day_of_week && start < b.end_time && end > b.start_time,
    );
    if (overlap)
      return fail(409, "HOURS_OVERLAP", "These hours overlap hours you already have on that day.");
    const block = { ...body, id: newId(), start_time: start, end_time: end };
    blocks.push(block);
    return HttpResponse.json(block, { status: 201 });
  }),

  http.delete(`${API}/doctors/me/availability/:id`, ({ params }) => {
    blocks = blocks.filter((b) => b.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/doctors/me/documents`, () => HttpResponse.json(documents)),

  http.post(`${API}/doctors/me/documents`, async ({ request }) => {
    const form = await request.formData();
    const file = form.get("file") as File;
    const document: DoctorDocument = {
      id: newId(),
      doc_type: form.get("doc_type") as DoctorDocument["doc_type"],
      file_name: file.name,
      content_type: file.type,
      size: file.size,
      uploaded_at: at(0),
    };
    documents.push(document);
    return HttpResponse.json(document, { status: 201 });
  }),

  http.get(`${API}/admin/doctors/:id/documents`, () => HttpResponse.json(documents)),

  http.get(`${API}/reports/me`, () => HttpResponse.json(reports)),

  http.post(`${API}/reports`, async ({ request }) => {
    const form = await request.formData();
    const file = form.get("file") as File;
    const report: Report = {
      id: newId(),
      title: form.get("title") as string,
      report_type: "pdf",
      file_name: file.name,
      content_type: file.type,
      size: file.size,
      uploaded_at: at(0),
      shared_with: [],
    };
    reports.unshift(report);
    return HttpResponse.json(report, { status: 201 });
  }),

  http.delete(`${API}/reports/:id`, ({ params }) => {
    reports = reports.filter((r) => r.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API}/reports/:id/shares`, async ({ params, request }) => {
    const body = (await request.json()) as { doctor_id: number };
    const report = reports.find((r) => r.id === params.id)!;
    const doctor = doctors.find((d) => d.id === String(body.doctor_id))!;
    report.shared_with.push({ doctor_id: doctor.id, doctor_name: doctor.name, shared_at: at(0) });
    return HttpResponse.json(report, { status: 201 });
  }),

  http.delete(`${API}/reports/:id/shares/:doctorId`, ({ params }) => {
    const report = reports.find((r) => r.id === params.id)!;
    report.shared_with = report.shared_with.filter((s) => s.doctor_id !== params.doctorId);
    return HttpResponse.json(report);
  }),

  http.get(`${API}/reports/shared-with-me`, () =>
    HttpResponse.json(
      reports
        .filter((r) => r.shared_with.length > 0)
        .map((r) => ({
          ...r,
          patient_id: "2",
          patient_name: "Priya Sharma",
          shared_at: r.shared_with[0].shared_at,
        })),
    ),
  ),

  http.patch(`${API}/admin/patients/:id/block`, async ({ params, request }) => {
    const body = (await request.json()) as { blocked: boolean; reason?: string };
    const patient = users.find((u) => u.id === params.id)!;
    patient.is_active = !body.blocked;
    patient.blocked_reason = body.reason ?? null;
    return HttpResponse.json(patient);
  }),
];

export const server = setupServer(...handlers);
