import * as React from "react";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

export function BrandLogoMark({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const id = React.useId();
  const gradId = `dbscope-grad-${id.replace(/:/g, "")}`;
  const sizeClass =
    size === "sm" ? "size-7" : size === "lg" ? "size-10" : "size-8";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(sizeClass, "shrink-0", className)}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="0"
          y1="0"
          x2="32"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${gradId})`} />
      <ellipse cx="13.5" cy="9.5" rx="6.5" ry="2.5" stroke="#ffffff" strokeWidth="1.8" />
      <path d="M7 9.5v4.5c0 1.25 2.45 2.28 5.65 2.46" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7 14v4.5c0 1.25 2.45 2.28 5.65 2.46" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 9.5v3.2" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="19.5" cy="19.5" r="4.5" fill="#0f766e" stroke="#99f6e4" strokeWidth="1.8" />
      <circle cx="19.5" cy="19.5" r="1.4" fill="#ffffff" />
      <path d="M23 23l3 3" stroke="#99f6e4" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function BrandLogo({
  size = "md",
  showWordmark = true,
  subtitle,
  className,
}: BrandLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandLogoMark size={size} />
      {showWordmark ? (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "font-mono font-semibold tracking-tight text-foreground",
              size === "lg" ? "text-base" : "text-sm"
            )}
          >
            dbscope
          </span>
          {subtitle ? (
            <span className="mt-0.5 text-[11px] font-medium text-muted-foreground">
              {subtitle}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
