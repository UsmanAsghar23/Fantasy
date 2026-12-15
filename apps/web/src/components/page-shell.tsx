import { cn } from "@/lib/utils";

export function PageShell({
  children,
  className,
  narrow,
  hero,
}: {
  children: React.ReactNode;
  className?: string;
  narrow?: boolean;
  hero?: React.ReactNode;
}) {
  return (
    <>
      {hero}
      <main
        className={cn(
          "page-enter mx-auto w-full min-w-0 flex-1 px-4 py-10 sm:px-6 sm:py-12",
          narrow ? "max-w-3xl" : "max-w-6xl",
          className,
        )}
      >
        {children}
      </main>
    </>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-wrap items-start justify-between gap-5">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-subtitle">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
