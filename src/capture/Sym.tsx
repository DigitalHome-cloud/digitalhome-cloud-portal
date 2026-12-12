import * as React from "react";
import { symbolById, twinOf, viewBoxOf } from "../labels/symbols";

/** A function's symbol, as the friendly icon when there is one. */
export const Sym: React.FC<{ id?: string; className?: string }> = ({ id, className = "cap-sym" }) => {
  const use = id ? (id.startsWith("nfc15100/") && twinOf(id)) || id : undefined;
  const x = use ? symbolById(use) : undefined;
  const vb = use ? viewBoxOf(use) : null;
  if (!x || !vb) return <span className={`${className} cap-sym--none`} aria-hidden="true" />;
  const sw = Math.max(vb[2], vb[3]) / 14;
  return (
    <svg className={className} viewBox={vb.join(" ")} aria-hidden="true">
      <path d={x.s.d} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
