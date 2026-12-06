import { Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

/** What a menu page that is not built yet shows (Phase 2): one centred message in the space
 *  under the page's head, so the menu can already hold every page of the new version. */
export function UnderMaintenance({ className }: { className?: string }) {
  return (
    <section
      aria-labelledby="under-maintenance"
      className={cn(
        "grid min-h-[min(28rem,calc(100dvh-16rem))] animate-fade-in place-items-center px-4 text-center",
        className,
      )}
    >
      <div className="flex max-w-sm flex-col items-center gap-3">
        <span className="grid size-14 place-items-center rounded-full bg-accent-subtle text-accent">
          <Wrench size={26} aria-hidden />
        </span>
        <h2 id="under-maintenance" className="m-0 text-h2 font-semibold">
          Under Maintenance
        </h2>
        <p className="m-0 text-body text-balance text-text-secondary">
          หน้านี้กำลังปรับปรุง ยังใช้งานไม่ได้ในตอนนี้
        </p>
      </div>
    </section>
  );
}
