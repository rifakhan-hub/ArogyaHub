import { Navigate, type RouteObject } from "react-router";
import { Spinner } from "@/components/ui/Spinner";
import { AdminLayout } from "@/features/admin/AdminLayout";
import { LogoutPage } from "@/features/auth/LogoutPage";
import { DoctorLayout } from "@/features/doctor/DoctorLayout";
import { Forbidden, NotFound, RouteError } from "@/features/errors/ErrorPages";
import { PatientLayout } from "@/features/patient/PatientLayout";
import { PharmacyLayout } from "@/features/pharmacy/PharmacyLayout";
import { RequireRole } from "./RequireRole";

const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({
  Component: (await load()).default,
});

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    hydrateFallbackElement: <Spinner fullScreen />,
    children: [
      { path: "/", lazy: page(() => import("@/features/public/HomePage")) },
      { path: "/login", lazy: page(() => import("@/features/auth/LoginPage")) },
      { path: "/register", lazy: page(() => import("@/features/auth/RegisterPage")) },
      { path: "/register/doctor", element: <Navigate to="/register?role=doctor" replace /> },
      { path: "/logout", element: <LogoutPage /> },
      { path: "/medicines", lazy: page(() => import("@/features/shop/MedicinesPage")) },
      { path: "/medicines/:id", lazy: page(() => import("@/features/shop/MedicinePage")) },
      { path: "/cart", lazy: page(() => import("@/features/shop/CartPage")) },
      {
        path: "/admin",
        element: (
          <RequireRole allow="admin">
            <AdminLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: page(() => import("@/features/admin/overview/OverviewPage")) },
          { path: "doctors", lazy: page(() => import("@/features/admin/doctors/DoctorsPage")) },
          { path: "patients", lazy: page(() => import("@/features/admin/patients/PatientsPage")) },
          {
            path: "pharmacies",
            lazy: page(() => import("@/features/admin/pharmacies/PharmaciesPage")),
          },
          {
            path: "appointments",
            lazy: page(() => import("@/features/admin/appointments/AppointmentsPage")),
          },
          {
            path: "medicines",
            lazy: page(() => import("@/features/admin/medicines/MedicinesPage")),
          },
          { path: "orders", lazy: page(() => import("@/features/admin/orders/OrdersPage")) },
          { path: "ai", lazy: page(() => import("@/features/admin/ai/AiMonitoringPage")) },
          { path: "kb", lazy: page(() => import("@/features/admin/kb/KnowledgeBasePage")) },
          { path: "audit", lazy: page(() => import("@/features/admin/audit/AuditPage")) },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        path: "/patient",
        element: (
          <RequireRole allow="patient">
            <PatientLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: page(() => import("@/features/patient/PatientHomePage")) },
          { path: "doctors", lazy: page(() => import("@/features/patient/FindDoctorPage")) },
          {
            path: "appointments",
            lazy: page(() => import("@/features/patient/PatientAppointmentsPage")),
          },
          { path: "reports", lazy: page(() => import("@/features/patient/ReportsPage")) },
          { path: "orders", lazy: page(() => import("@/features/patient/OrdersPage")) },
          { path: "orders/:id", lazy: page(() => import("@/features/patient/OrderPage")) },
          { path: "checkout", lazy: page(() => import("@/features/patient/CheckoutPage")) },
          { path: "messages", lazy: page(() => import("@/features/patient/MessagesPage")) },
          { path: "profile", lazy: page(() => import("@/features/patient/PatientProfilePage")) },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        path: "/doctor",
        element: (
          <RequireRole allow="doctor">
            <DoctorLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: page(() => import("@/features/doctor/DoctorHomePage")) },
          {
            path: "appointments",
            lazy: page(() => import("@/features/doctor/DoctorAppointmentsPage")),
          },
          { path: "schedule", lazy: page(() => import("@/features/doctor/SchedulePage")) },
          { path: "reports", lazy: page(() => import("@/features/doctor/SharedReportsPage")) },
          { path: "messages", lazy: page(() => import("@/features/doctor/DoctorMessagesPage")) },
          { path: "profile", lazy: page(() => import("@/features/doctor/DoctorProfilePage")) },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        path: "/pharmacy",
        element: (
          <RequireRole allow="pharmacy">
            <PharmacyLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: page(() => import("@/features/pharmacy/PharmacyHomePage")) },
          { path: "orders", lazy: page(() => import("@/features/pharmacy/PharmacyOrdersPage")) },
          { path: "stock", lazy: page(() => import("@/features/pharmacy/StockPage")) },
          { path: "profile", lazy: page(() => import("@/features/pharmacy/PharmacyProfilePage")) },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        path: "/patient/consultation/:id",
        element: <RequireRole allow="patient" />,
        children: [
          { index: true, lazy: page(() => import("@/features/consultation/ConsultationPage")) },
        ],
      },
      {
        path: "/doctor/consultation/:id",
        element: <RequireRole allow="doctor" />,
        children: [
          { index: true, lazy: page(() => import("@/features/consultation/ConsultationPage")) },
        ],
      },
      {
        path: "/patient/prescription/:id",
        element: <RequireRole allow="patient" />,
        children: [{ index: true, lazy: page(() => import("@/features/portal/PrescriptionPage")) }],
      },
      {
        path: "/doctor/prescription/:id",
        element: <RequireRole allow="doctor" />,
        children: [{ index: true, lazy: page(() => import("@/features/portal/PrescriptionPage")) }],
      },
      { path: "/403", element: <Forbidden /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
