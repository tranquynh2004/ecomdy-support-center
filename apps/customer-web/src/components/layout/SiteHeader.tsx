'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import logo from '@/assets/ecomdy-media-logo.svg';
import { SITE_NAME } from '@/brand';
import { HidyMascot } from '@/components/mascot/HidyMascot';
import s from './site.module.css';

// Only links to sections that exist. "How it works" and "Why Ecomdy" return with the promo slice (U5).
const LINKS = [
  { href: '/help#popular', label: 'FAQ' },
  { href: '/help#new-here', label: 'New to Ecomdy' },
] as const;

/** Sticky top bar. Tinted on the help home, white (with a bottom line) once the page has scrolled. */
export function SiteHeader() {
  const pathname = usePathname();
  const onHome = pathname === '/help' || pathname === '/help/';
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    const frame = requestAnimationFrame(onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const close = () => setMenuOpen(false);
  const links = LINKS.map((link) => (
    <Link key={link.href} href={link.href} onClick={close}>
      {link.label}
    </Link>
  ));

  return (
    <header
      className={[s.header, onHome && s.headerTint, scrolled && s.headerScrolled]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={s.bar}>
        <Link
          href="/help"
          className={s.brand}
          aria-label={`${SITE_NAME}, Ecomdy Media Support Center home`}
        >
          {/* Ecomdy Media logo with "Support Center" small underneath | the help center's name (brand.ts) */}
          <span className={s.logoStack}>
            <Image src={logo} alt="" className={s.logo} priority />
            <span className={s.siteSub}>Support Center</span>
          </span>
          <span className={s.siteName}>
            <HidyMascot size={30} />
            {SITE_NAME}
          </span>
        </Link>
        <nav aria-label="Main" className={s.nav}>
          {links}
        </nav>
        <button
          type="button"
          className={s.menuButton}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? '×' : '☰'}
        </button>
      </div>
      {menuOpen && (
        <nav id="mobile-menu" aria-label="Main" className={s.mobileMenu}>
          {links}
        </nav>
      )}
    </header>
  );
}
