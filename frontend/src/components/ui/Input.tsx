import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

export const fieldClass =
  "w-full rounded-lg border border-border-strong bg-surface text-body text-text shadow-1 placeholder:text-subtle transition-[border-color,box-shadow] duration-200 hover:border-primary/50 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 disabled:bg-surface-muted aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:ring-danger/15";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(fieldClass, "h-10 px-3", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(fieldClass, "px-3 py-2 leading-6", className)} {...props} />;
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full sm:w-80">
      <Search
        className="text-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        aria-hidden
      />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(fieldClass, "h-10 pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden")}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="text-subtle hover:bg-surface-muted hover:text-text absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-sm"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

type SelectProps = Omit<React.ComponentProps<"select">, "onChange"> & {
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

export function Select({ options, onChange, className, ...props }: SelectProps) {
  return (
    <div className={cn("relative", className)}>
      <select
        className={cn(fieldClass, "h-10 appearance-none pr-9 pl-3")}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="text-subtle pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
        aria-hidden
      />
    </div>
  );
}
