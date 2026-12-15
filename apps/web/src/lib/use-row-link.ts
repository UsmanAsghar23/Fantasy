"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

/** Row click handler that navigates unless the click landed on a nested control. */
export function useRowLink() {
  const router = useRouter();
  return useCallback(
    (href: string) => (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest("a, button, input, select, label, textarea")) return;
      if (window.getSelection()?.toString()) return;
      if (e.metaKey || e.ctrlKey) {
        window.open(href, "_blank");
        return;
      }
      router.push(href);
    },
    [router],
  );
}
