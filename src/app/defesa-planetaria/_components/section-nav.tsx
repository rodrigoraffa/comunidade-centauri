"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Abas da Defesa Planetária; a atual fica marcada (aria-current). */
export function SectionNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = (href: string) =>
    href === "/defesa-planetaria" ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <nav aria-label="Defesa Planetária" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 border-b border-white/10 text-sm">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className="block whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-brand-100 hover:text-white aria-[current=page]:border-star-400 aria-[current=page]:font-semibold aria-[current=page]:text-white"
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
