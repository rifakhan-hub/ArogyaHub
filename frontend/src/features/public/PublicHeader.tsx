import { ShoppingCart } from "lucide-react";
import { Link } from "react-router";
import { Button, buttonClass } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import { firstName } from "@/lib/format";
import { HOME_PATH, PORTAL_LABEL } from "@/lib/roles";
import { cartCount, useCart } from "@/features/shop/cart";
import { bookPath } from "./content";

const LINKS = [
  { href: "/#doctors", label: "Find a doctor" },
  { href: "/medicines", label: "Medicines" },
  { href: "/#pharmacies", label: "Pharmacies" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#for-doctors", label: "For doctors" },
];

export function PublicHeader() {
  const { user, signOut } = useAuth();
  const count = cartCount(useCart());

  return (
    <header className="border-border bg-surface sticky top-0 z-40 border-b">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-8">
        <Link to="/" aria-label="AarogyaHub home">
          <Logo onDark={false} subtitle="Online doctor consultations" />
        </Link>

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
          {(!user || user.role === "patient") && (
            <Link
              to="/cart"
              aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
              className={buttonClass("ghost", "icon-sm") + " relative"}
            >
              <ShoppingCart aria-hidden />
              {count > 0 && (
                <span className="bg-primary text-on-primary absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
                  {count}
                </span>
              )}
            </Link>
          )}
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
