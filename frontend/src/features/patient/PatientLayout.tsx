import {
  CalendarCheck,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Package,
  Search,
  UserRound,
} from "lucide-react";
import { MessagesWidget } from "@/features/portal/MessagesWidget";
import { SidebarLayout } from "@/features/portal/SidebarLayout";

const LINKS = [
  { to: "/patient", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/patient/appointments", label: "Appointments", icon: CalendarCheck },
  { to: "/patient/messages", label: "Messages", icon: MessageSquare },
  { to: "/patient/reports", label: "Reports", icon: FileText },
  { to: "/patient/orders", label: "Orders", icon: Package },
  { to: "/patient/doctors", label: "Find a doctor", icon: Search },
  { to: "/patient/profile", label: "Profile", icon: UserRound },
];

export function PatientLayout() {
  return (
    <>
      <SidebarLayout title="Patient portal" links={LINKS} context={null} />
      <MessagesWidget me="patient" page="/patient/messages" />
    </>
  );
}
