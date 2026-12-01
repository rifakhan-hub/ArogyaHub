import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

const variants = {
  primary:
    "shine bg-linear-135 from-primary to-primary-hover text-on-primary shadow-glow hover:-translate-y-0.5 hover:brightness-110",
  secondary:
    "border border-primary/40 bg-primary-soft text-primary hover:-translate-y-0.5 hover:border-primary hover:bg-primary hover:text-on-primary hover:shadow-glow",
  outline:
    "border border-border-strong bg-surface text-text shadow-1 hover:-translate-y-0.5 hover:border-primary hover:text-primary",
  ghost: "text-muted hover:bg-surface-muted hover:text-text",
  danger:
    "shine bg-linear-135 from-danger to-danger-hover text-on-danger shadow-glow-danger hover:-translate-y-0.5 hover:brightness-110",
  "danger-outline":
    "border border-danger/60 bg-surface text-danger hover:-translate-y-0.5 hover:bg-danger-soft",
  "danger-ghost": "text-danger hover:bg-danger-soft",
  link: "text-primary underline-offset-4 hover:underline",
};

const sizes = {
  sm: "h-8 px-3 text-small",
  md: "h-10 px-4 text-body",
  lg: "h-12 px-5 text-body-lg",
  icon: "size-10",
  "icon-sm": "size-8",
};

type Variant = keyof typeof variants;
type Size = keyof typeof sizes;

export function buttonClass(variant: Variant = "primary", size: Size = "md") {
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold transition-all duration-200 active:translate-y-0 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    variants[variant],
    variant === "link" ? "text-small" : sizes[size],
  );
}

type ButtonProps = React.ComponentProps<"button"> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
};

export function Button({
  variant,
  size,
  loading,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonClass(variant, size), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
