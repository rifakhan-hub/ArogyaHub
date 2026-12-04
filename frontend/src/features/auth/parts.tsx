import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Link } from "react-router";
import { buttonClass } from "@/components/ui/Button";

export function CardHeading({
  id,
  icon,
  title,
  body,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex items-start gap-4">
      <span className="bg-primary-soft text-primary flex size-12 shrink-0 items-center justify-center rounded-lg">
        {icon}
      </span>
      <div>
        <h2 id={id} className="text-h3 font-semibold">
          {title}
        </h2>
        <p className="text-small text-muted mt-1">{body}</p>
      </div>
    </div>
  );
}

export function ServerError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="bg-danger-soft text-small flex items-start gap-2 rounded-md p-3">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

export function Done({ title, body, email }: { title: string; body: string; email: string }) {
  return (
    <div className="animate-pop-in mt-6 flex flex-col items-start gap-4" role="status">
      <span className="bg-success-soft text-success flex size-12 items-center justify-center rounded-lg">
        <CheckCircle2 className="size-6" strokeWidth={1.75} aria-hidden />
      </span>
      <h3 className="text-h3 font-semibold">{title}</h3>
      <p className="text-body text-muted">{body}</p>
      <Link to={loginLink(email)} className={buttonClass("primary", "md")}>
        Log in
      </Link>
    </div>
  );
}

export const loginLink = (email: string) => `/login?email=${encodeURIComponent(email)}`;
