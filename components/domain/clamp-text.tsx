"use client";

/**
 * Text cut to a few lines; a click on it opens the rest in place, and closes it again. Where nothing is cut, a click
 * does `onClick` instead (a card's body opens what its header opens). The cards' bodies and the trade dialog's reason.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const CLAMP = { 2: "line-clamp-2", 4: "line-clamp-4" } as const;

export function ClampText({
  children,
  lines = 2,
  className,
  onClick,
}: {
  children: ReactNode;
  lines?: keyof typeof CLAMP;
  className?: string;
  onClick?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  // Whether the lines hide something.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const onText = cut || open ? () => setOpen((o) => !o) : onClick;
  return (
    <p ref={ref} className={cn(className, !open && CLAMP[lines], onText && "cursor-pointer")} onClick={onText}>
      {children}
    </p>
  );
}
