"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function ActionButton({ busy, children }: { busy: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="pill">
      {pending ? busy : children}
    </button>
  );
}
