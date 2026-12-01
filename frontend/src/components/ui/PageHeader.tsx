interface PageHeaderProps {
  title: string;
  description?: string;
  extra?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, extra, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="max-w-[65ch] min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h2 text-text max-sm:text-h3">{title}</h1>
          {extra}
        </div>
        <span
          aria-hidden
          className="from-primary to-accent mt-2 block h-1 w-14 rounded-full bg-linear-90"
        />
        {description && <p className="text-body text-muted mt-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
