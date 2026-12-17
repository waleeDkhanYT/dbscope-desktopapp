import * as React from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MobileSidebarTrigger({ sidebar }: { sidebar: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Open navigation menu"
            className="md:hidden"
          />
        }
      >
        <Menu className="size-4" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="left" className="w-64 p-0">
        <SheetHeader className="border-b border-border px-4 py-3">
          <SheetTitle className="font-mono text-sm">dbscope</SheetTitle>
        </SheetHeader>
        <div onClick={() => setOpen(false)} className="h-[calc(100%-3rem)]">
          {sidebar}
        </div>
      </SheetContent>
    </Sheet>
  );
}
