# AarogyaHub database diagram

All 29 tables and how they connect. GitHub and VS Code (with a Mermaid extension) draw this as a picture.

```mermaid
erDiagram
    users ||--o| patients : "has profile"
    users ||--o| doctors : "has profile"
    users ||--o| admins : "has profile"
    users |o--o{ doctors : "reviews (admin)"
    doctors ||--o{ doctor_documents : "uploads"
    doctors ||--o{ doctor_availability : "sets weekly hours"
    users ||--o{ appointments : "books (patient)"
    doctors ||--o{ appointments : "attends"
    users |o--o{ appointments : "cancels"
    appointments ||--o| consultations : "takes place as"
    consultations ||--o| consultation_reports : "has"
    consultation_reports ||--o{ consultation_medicines : "prescribes"
    users ||--o{ reports : "uploads (patient)"
    reports ||--o{ report_shares : "shared through"
    doctors ||--o{ report_shares : "can view"
    reports ||--o| dicom_studies : "scan details"
    dicom_studies ||--o{ dicom_series : "has"
    dicom_series ||--o{ dicom_instances : "has"
    doctors ||--o{ ai_suggestions : "reviews"
    appointments |o--o{ ai_suggestions : "prescription drafts"
    reports |o--o{ ai_suggestions : "scan findings"
    reports ||--o{ fracture_checks : "AI fracture checks"
    users ||--o{ fracture_checks : "runs"
    doctors |o--o{ fracture_checks : "reviews"
    users |o--o{ audit_events : "did (admin)"
    users |o--o{ kb_articles : "wrote and edited (admin)"
    users ||--o| pharmacies : "owns (pharmacy)"
    users ||--o{ backup_codes : "has"
    pharmacies ||--o{ pharmacy_stock : "sells"
    medicines ||--o{ pharmacy_stock : "stocked as"
    users ||--o{ orders : "places (patient)"
    pharmacies ||--o{ orders : "fulfils"
    orders ||--|{ order_items : "contains"
    medicines ||--o{ order_items : "ordered as"
    appointments |o--o{ orders : "prescription from"
    reports |o--o{ orders : "prescription file"
    users ||--o{ messages : "chats (patient)"
    doctors ||--o{ messages : "chats"

    users {
        int id PK
        string name
        string email UK
        string phone UK "nullable"
        string city "nullable"
        string password_hash "nullable"
        enum role "patient, doctor, admin, pharmacy"
        bool is_active
        bool is_email_verified
        bool mfa_enabled
        string mfa_secret "nullable, encrypted"
        int mfa_last_step "nullable"
        int mfa_failed
        datetime mfa_locked_until "nullable"
        string blocked_reason "nullable"
        datetime created_at
        datetime last_login_at "nullable"
    }

    email_codes {
        int id PK
        string email
        string purpose
        string code_hash
        int attempts
        datetime created_at
        datetime expires_at
        datetime used_at "nullable"
    }

    backup_codes {
        int id PK
        int user_id FK
        string code_hash
        datetime created_at
        datetime used_at "nullable"
    }

    patients {
        int id PK
        int user_id FK, UK
        date date_of_birth "nullable"
        string gender "nullable"
        string blood_group "nullable"
        string allergies "nullable"
    }

    admins {
        int id PK
        int user_id FK, UK
        string job_title
    }

    doctors {
        int id PK
        int user_id FK, UK
        string specialization
        string license_number UK
        string council
        int experience_years
        int consultation_fee
        string qualifications
        text bio "nullable"
        enum verification_status "pending, verified, rejected"
        string rejection_reason "nullable"
        datetime submitted_at
        datetime reviewed_at "nullable"
        int reviewed_by FK "admin user, nullable"
    }

    doctor_documents {
        int id PK
        int doctor_id FK
        enum doc_type "licence, degree, id_proof"
        string file_name
        string content_type
        int size
        string storage_path
        datetime uploaded_at
    }

    doctor_availability {
        int id PK
        int doctor_id FK
        int day_of_week "0 Monday to 6 Sunday"
        time start_time
        time end_time
        int slot_minutes "5, 10, 15, 20 or 30"
    }

    appointments {
        int id PK
        int patient_id FK "users.id"
        int doctor_id FK
        datetime start_time
        datetime end_time
        enum status "scheduled, in_progress, completed, cancelled, no_show"
        datetime active_slot "unique with doctor_id"
        string reason "nullable"
        int fee
        string cancel_reason "nullable"
        int cancelled_by FK "users.id, nullable"
        datetime created_at
    }

    consultations {
        int id PK
        int appointment_id FK, UK
        datetime started_at
        datetime ended_at "nullable"
    }

    consultation_reports {
        int id PK
        int consultation_id FK, UK
        text symptoms "nullable"
        text diagnosis
        text prescription "other instructions, nullable"
        text advice "nullable"
        date follow_up_date "nullable"
        datetime updated_at
    }

    consultation_medicines {
        int id PK
        int report_id FK
        int position
        string name
        string dose "nullable"
        string frequency
        int days "nullable"
        string notes "nullable"
    }

    reports {
        int id PK
        int patient_id FK "users.id"
        string title
        enum report_type "pdf, image, dicom"
        string file_name
        string content_type
        int size
        string storage_path
        datetime uploaded_at
    }

    report_shares {
        int id PK
        int report_id FK
        int doctor_id FK
        datetime shared_at
    }

    dicom_studies {
        int id PK
        int report_id FK, UK
        string study_uid
        date study_date "nullable"
        string description "nullable"
        string modality "nullable"
        string body_part "nullable"
        int series_count
        int instance_count
        datetime created_at
    }

    dicom_series {
        int id PK
        int study_id FK
        string series_uid "unique with study_id"
        int series_number "nullable"
        string modality "nullable"
        string body_part "nullable"
        string description "nullable"
        int instance_count
    }

    dicom_instances {
        int id PK
        int series_id FK
        string sop_uid
        int instance_number "nullable"
        int rows "nullable"
        int columns "nullable"
        string zip_entry "nullable"
    }

    messages {
        int id PK
        int patient_id FK
        int doctor_id FK
        string sender "patient, doctor"
        text body
        datetime created_at
        datetime read_at "nullable"
    }

    pharmacies {
        int id PK
        int owner_user_id FK "unique"
        string name
        string drug_licence_number UK
        string gstin "nullable"
        string address
        string city
        string pincode
        string phone
        float latitude
        float longitude
        bool open_24_hours
        time opens_at "nullable"
        time closes_at "nullable"
        int delivery_fee "rupees"
        int min_order "rupees"
        enum verification_status "pending, verified, rejected"
        string rejection_reason "nullable"
        datetime created_at
        datetime reviewed_at "nullable"
    }

    medicines {
        int id PK
        string name
        string composition
        string form
        string pack
        string manufacturer "nullable"
        int mrp "rupees"
        bool prescription_required
        text description "nullable"
        bool is_active
        datetime created_at
    }

    pharmacy_stock {
        int id PK
        int pharmacy_id FK
        int medicine_id FK
        int price "rupees, at most the MRP"
        int quantity
        datetime updated_at
    }

    orders {
        int id PK
        int patient_id FK
        int pharmacy_id FK
        enum status "placed, confirmed, packed, out_for_delivery, delivered, cancelled, rejected"
        enum payment_method "cod, razorpay"
        enum payment_status "pending, paid, refund_due"
        int subtotal
        int delivery_fee
        int total
        string delivery_name
        string delivery_phone
        string delivery_address
        string delivery_city
        string delivery_pincode
        int prescription_appointment_id FK "nullable"
        int prescription_report_id FK "nullable"
        string reject_reason "nullable"
        string razorpay_order_id "nullable"
        string razorpay_payment_id "nullable"
        datetime created_at
        datetime updated_at
    }

    order_items {
        int id PK
        int order_id FK
        int medicine_id FK
        string name "copied when ordered"
        string pack
        int price "copied when ordered"
        int quantity
        bool prescription_required
    }

    ai_suggestions {
        int id PK
        enum kind "prescription, scan"
        enum status "pending, accepted, rejected"
        int doctor_id FK
        int appointment_id FK "nullable"
        int report_id FK "nullable"
        json content
        string model
        datetime created_at
        datetime reviewed_at "nullable"
    }

    fracture_checks {
        int id PK
        int report_id FK
        int requested_by FK "users"
        enum verdict "possible_fracture, no_fracture_seen, unclear, not_xray"
        string confidence "low, medium, high"
        json result "answer, patient wording, flags, trace"
        string image_hash "cache key"
        string model
        string prompt_version
        int model_calls
        int total_tokens
        int latency_ms
        datetime created_at
        enum review_status "unreviewed, agreed, disagreed"
        int reviewed_by FK "doctors, nullable"
        text doctor_note "nullable"
        datetime reviewed_at "nullable"
    }

    ai_calls {
        int id PK
        string purpose "for example fracture_check.first_read"
        string model
        string outcome "ok, rate_limited, error"
        string error_code "nullable"
        int prompt_tokens
        int output_tokens
        int thinking_tokens
        int latency_ms
        int check_id "nullable, no FK"
        datetime created_at
    }

    audit_events {
        int id PK
        int actor_id FK "users, nullable, set null on delete"
        string actor_name "kept if the user is deleted"
        string action "for example doctor.approved"
        string target_type
        string target_id "nullable"
        string summary
        json details "nullable"
        string ip_address "nullable"
        datetime created_at
    }

    kb_articles {
        int id PK
        string title
        string category
        text body
        enum status "draft, published"
        int created_by FK "users, nullable"
        int updated_by FK "users, nullable"
        datetime created_at
        datetime updated_at
        datetime published_at "nullable"
    }
```

## Relationships

| From | To | Kind | Through |
|---|---|---|---|
| users | patients | one to zero-or-one | `patients.user_id` (unique) |
| users | doctors | one to zero-or-one | `doctors.user_id` (unique) |
| users | admins | one to zero-or-one | `admins.user_id` (unique) |
| users (admin) | doctors | one to many | `doctors.reviewed_by` |
| doctors | doctor_documents | one to many | `doctor_documents.doctor_id` |
| doctors | doctor_availability | one to many | `doctor_availability.doctor_id` |
| users (patient) | appointments | one to many | `appointments.patient_id` |
| doctors | appointments | one to many | `appointments.doctor_id` |
| users | appointments | one to many | `appointments.cancelled_by` |
| appointments | consultations | one to zero-or-one | `consultations.appointment_id` (unique) |
| consultations | consultation_reports | one to zero-or-one | `consultation_reports.consultation_id` (unique) |
| consultation_reports | consultation_medicines | one to many | `consultation_medicines.report_id` |
| users (patient) | reports | one to many | `reports.patient_id` |
| reports | report_shares | one to many | `report_shares.report_id` |
| doctors | report_shares | one to many | `report_shares.doctor_id` |
| reports | dicom_studies | one to zero-or-one | `dicom_studies.report_id` (unique) |
| dicom_studies | dicom_series | one to many | `dicom_series.study_id` |
| dicom_series | dicom_instances | one to many | `dicom_instances.series_id` |
| users (pharmacy) | pharmacies | one to zero-or-one | `pharmacies.owner_user_id` (unique) |
| users | backup_codes | one to many | `backup_codes.user_id` |
| pharmacies | pharmacy_stock | one to many | `pharmacy_stock.pharmacy_id` |
| medicines | pharmacy_stock | one to many | `pharmacy_stock.medicine_id` |
| users (patient) | orders | one to many | `orders.patient_id` |
| pharmacies | orders | one to many | `orders.pharmacy_id` |
| orders | order_items | one to many | `order_items.order_id` |
| medicines | order_items | one to many | `order_items.medicine_id` |
| appointments | orders | one to many | `orders.prescription_appointment_id` |
| reports | orders | one to many | `orders.prescription_report_id` |
| users (patient) | messages | one to many | `messages.patient_id` |
| doctors | messages | one to many | `messages.doctor_id` |
| reports | fracture_checks | one to many | `fracture_checks.report_id` (deleted with the report) |
| users | fracture_checks | one to many | `fracture_checks.requested_by` |
| doctors | fracture_checks | one to many | `fracture_checks.reviewed_by` |
| users (admin) | audit_events | one to many | `audit_events.actor_id` (set to empty if the user is deleted) |
| users (admin) | kb_articles | one to many | `kb_articles.created_by`, `kb_articles.updated_by` |

`ai_calls` is a usage log with no foreign keys, so its rows stay when a scan or check is deleted. It holds token counts and timings only, never prompts, images or answers.

`email_codes` is not linked to `users`: codes are sent before the account exists, so they are matched by email.

`report_shares` links `reports` and `doctors` many to many: one report can be shared with many doctors, and a doctor can see reports from many patients.

## Rules the database enforces

- One profile per account: `user_id` is unique in `patients`, `doctors` and `admins`, and `owner_user_id` in `pharmacies`.
- `pharmacies.drug_licence_number` is unique.
- A pharmacy lists a medicine once: (`pharmacy_id`, `medicine_id`) is unique in `pharmacy_stock`.
- `users.email`, `users.phone` and `doctors.license_number` are unique.
- No double booking: (`doctor_id`, `active_slot`) is unique in `appointments`. `active_slot` holds the start time while the booking is scheduled or in progress, and is empty otherwise, so a cancelled slot can be booked again.
- A report is shared with a doctor at most once: (`report_id`, `doctor_id`) is unique in `report_shares`.
- One consultation per appointment, and one report per consultation.
- One scan per DICOM report: `report_id` is unique in `dicom_studies`, and a series appears once per study: (`study_id`, `series_uid`) is unique in `dicom_series`. Deleting a report deletes its study, series and images.
