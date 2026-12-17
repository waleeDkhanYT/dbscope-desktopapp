"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyIdentButton({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }, [value]);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      onClick={handleCopy}
      aria-label={label ?? `Copy ${value}`}
      title={copied ? "Copied" : `Copy ${value}`}
    >
      {copied ? (
        <Check className="text-accent" aria-hidden="true" />
      ) : (
        <Copy className="text-muted-foreground" aria-hidden="true" />
      )}
    </Button>
  );
}
