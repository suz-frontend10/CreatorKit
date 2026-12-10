import React from "react";

export function EditorialPageHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DED8CD] pb-5">
      <div className="space-y-1.5">
        {eyebrow && (
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#77736C]">
            {eyebrow}
          </p>
        )}
        <h1
          className="font-editorial font-normal tracking-[-0.02em] text-[#292824]"
          style={{ fontSize: "clamp(2rem, 3.2vw, 2.75rem)", lineHeight: 1.12 }}
        >
          {title}
        </h1>
        {subtitle && (
          <p className="max-w-2xl text-[14px] leading-relaxed text-[#77736C]">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="w-full max-w-full sm:w-auto">{action}</div>}
    </header>
  );
}

export function SectionLabel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C] ${className}`}
    >
      {children}
    </p>
  );
}

export function StudioButton({
  variant = "primary",
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const styles =
    variant === "primary"
      ? "bg-[#843C48] text-[#FFFDF9] hover:bg-[#6B303A] border border-transparent"
      : variant === "secondary"
        ? "bg-[#FFFDF9] text-[#292824] border border-[#DED8CD] hover:bg-[#EAE4D8]/60"
        : variant === "danger"
          ? "bg-[#F7E8E8] text-[#822C2F] border border-[#E5C8C9] hover:bg-[#efe0e0]"
          : "bg-transparent text-[#77736C] border border-transparent hover:text-[#292824] hover:bg-[#EAE4D8]/50";

  return (
    <button
      {...props}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[7px] px-4 py-2 text-[13px] font-medium transition-colors duration-150 disabled:opacity-50 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function StatusIndicator({
  label,
  dotClass,
  badgeClass,
}: {
  label: string;
  dotClass?: string;
  badgeClass?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${
        badgeClass ?? "border-[#DED8CD] bg-[#FFFDF9] text-[#292824]"
      }`}
    >
      {dotClass && <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />}
      {label}
    </span>
  );
}

export function EmptyNotice({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-t border-b border-[#DED8CD] py-8 text-center">
      <p className="font-editorial text-[20px] text-[#292824]">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] text-[#77736C]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
