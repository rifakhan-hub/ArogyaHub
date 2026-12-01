import { LogOut, type LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import { formatLongDate } from "@/lib/calendar";
import { cn } from "@/lib/cn";
import { todayIST } from "@/lib/dates";

export interface SidebarLink {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

interface SidebarLayoutProps {
  title: string;
  links: SidebarLink[];
  context: unknown;
}

export function SidebarLayout({ title, links, context }: SidebarLayoutProps) {
  const { user } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="text-text grid min-h-dvh grid-cols-[248px_1fr]">
      <aside className="border-border bg-surface/85 sticky top-0 flex h-dvh flex-col border-r backdrop-blur-md">
        <Link to="/" aria-label="AarogyaHub home" className="px-5 py-5">
          <Logo onDark={false} subtitle={title} />
        </Link>

        <nav aria-label={title} className="flex-1 px-3 py-2">
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.end}
                  className={({ isActive }) =>
                    cn(
                      "text-small flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium transition-all duration-200",
                      isActive
                        ? "from-primary to-primary-hover text-on-primary shadow-glow bg-linear-135"
                        : "text-muted hover:bg-surface-muted hover:text-text hover:translate-x-1",
                    )
                  }
                >
                  <link.icon className="size-4" aria-hidden />
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {user && (
          <div className="border-border flex flex-col gap-3 border-t p-4">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} />
              <div className="min-w-0">
                <p className="text-small truncate font-semibold">{user.name}</p>
                <p className="text-caption text-muted truncate">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <ThemeToggle />
              <Link to="/logout" className={buttonClass("ghost", "sm")}>
                <LogOut aria-hidden />
                Log out
              </Link>
            </div>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="border-border bg-surface/80 sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b px-8 backdrop-blur-md">
          <p className="text-small text-muted font-medium">{formatLongDate(todayIST())}</p>
        </header>
        <main key={pathname} className="animate-page flex flex-col gap-8 px-8 py-8">
          <Outlet context={context} />
        </main>
      </div>
    </div>
  );
}
