"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

/** A link within an artist's page. It only changes the address, so the page
 *  stays as it is and keeps its tab title (a full navigation resets it). */
export function StayLink({ href, onStay, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string; onStay?: () => void }) {
  return (
    <Link
      {...rest}
      href={href}
      onNavigate={(e) => {
        e.preventDefault();
        window.history.pushState(null, "", href);
        onStay?.();
      }}
    />
  );
}
