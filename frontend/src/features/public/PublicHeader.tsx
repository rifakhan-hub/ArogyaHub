import { Link } from "react-router";
import { Button, buttonClass } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import { firstName } from "@/lib/format";
import { HOME_PATH, PORTAL_LABEL } from "@/lib/roles";
import { bookPath } from "./content";

const LINKS = [
  { href: "#doctors", label: "Find a doctor" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Why AarogyaHub" },
  { href: "#for-doctors", label: "For doctors" },
];

export function PublicHeader() {
  const { user, signOut } = useAuth();

  return (
    <header className="border-border bg-surface sticky top-0 z-40 border-b">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-8">
        <a href="#top" aria-label="AarogyaHub home">
          <Logo onDark={false} subtitle="Online doctor consultations" />
        </a>

        <nav aria-label="Main" className="flex-1">
          <ul className="flex items-center gap-0.5">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="text-small text-muted hover:bg-surface-muted hover:text-text rounded-md px-3 py-2 font-medium whitespace-nowrap"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <>
              <span className="text-small text-muted px-2 font-medium">
                Hi, {firstName(user.name)}
              </span>
              <Link to={HOME_PATH[user.role]} className={buttonClass("ghost", "sm")}>
                {PORTAL_LABEL[user.role]}
              </Link>
              <Button variant="ghost" size="sm" onClick={signOut}>
                Log out
              </Button>
            </>
          ) : (
            <>
              <Link to="/login" className={buttonClass("ghost", "sm")}>
                Log in
              </Link>
              <Link to="/register" className={buttonClass("outline", "sm")}>
                Sign up
              </Link>
            </>
          )}
          {(!user || user.role === "patient") && (
            <Link to={bookPath()} className={buttonClass("primary", "sm")}>
              Book a consultation
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
