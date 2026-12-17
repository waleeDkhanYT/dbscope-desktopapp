import { cn } from "@/lib/utils";

export type TypeBadgeCategory =
  | "text"
  | "number"
  | "boolean"
  | "temporal"
  | "json"
  | "binary"
  | "identifier"
  | "other";

function getCategoryStyle(category: TypeBadgeCategory): string {
  switch (category) {
    case "text":
      return "border-border bg-muted/60 text-foreground";
    case "number":
      return "border-accent/25 bg-accent/10 text-accent";
    case "boolean":
      return "border-warning/30 bg-warning/10 text-warning";
    case "temporal":
      return "border-border bg-muted text-foreground";
    case "json":
      return "border-accent/25 bg-accent/10 text-accent";
    case "binary":
      return "border-danger/30 bg-danger/10 text-danger";
    case "identifier":
      return "border-accent/35 bg-accent/15 text-accent";
    case "other":
      return "border-border bg-muted/40 text-muted-foreground";
  }
}

function inferCategory(typeName: string): TypeBadgeCategory {
  const normalized = typeName.toLowerCase();
  if (normalized.includes("uuid") || normalized.includes("objectid") || normalized === "oid") return "identifier";
  if (normalized.includes("int") || normalized.includes("num") || normalized.includes("dec") || normalized.includes("float") || normalized.includes("double") || normalized.includes("real")) return "number";
  if (normalized.includes("bool")) return "boolean";
  if (normalized.includes("date") || normalized.includes("time") || normalized.includes("interval")) return "temporal";
  if (normalized.includes("json") || normalized.includes("object")) return "json";
  if (normalized.includes("byte") || normalized.includes("bin")) return "binary";
  if (normalized.includes("char") || normalized.includes("text") || normalized.includes("string")) return "text";
  return "other";
}

export interface TypeBadgeProps {
  label: string;
  category?: TypeBadgeCategory;
  className?: string;
}

export function TypeBadge({ label, category, className }: TypeBadgeProps) {
  const resolvedCategory = category ?? inferCategory(label);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium",
        getCategoryStyle(resolvedCategory),
        className
      )}
    >
      {label}
    </span>
  );
}
