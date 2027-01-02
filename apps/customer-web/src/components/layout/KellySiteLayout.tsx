'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { env } from '../../lib/env';
import { HELP_HOME_READY, isHelpHomeReady } from '../../lib/help-home-ready';
import { HidyMascot } from '../mascot/HidyMascot';
import { KellyFooter } from './KellyFooter';
import s from './kelly-site-layout.module.css';

let homeScrollY = 0;
let restoringHomeAfterPop = false;

function ScrollToTop() {
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const saveHomeScroll = () => {
      if (/^\/help\/?$/.test(window.location.pathname)) homeScrollY = window.scrollY;
    };
    const notePop = () => {
      restoringHomeAfterPop =
        previousPath.current !== window.location.pathname &&
        /^\/help\/?$/.test(window.location.pathname);
    };
    window.addEventListener('scroll', saveHomeScroll, { passive: true });
    window.addEventListener('popstate', notePop);
    return () => {
      window.removeEventListener('scroll', saveHomeScroll);
      window.removeEventListener('popstate', notePop);
    };
  }, []);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (window.location.hash) {
      restoringHomeAfterPop = false;
      return;
    }

    if (/^\/help\/?$/.test(pathname) && restoringHomeAfterPop && homeScrollY > 0) {
      const target = homeScrollY;
      if (isHelpHomeReady()) {
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, target)));
      } else {
        let frame = 0;
        let done = false;
        const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
        const cleanup = () => {
          done = true;
          cancelAnimationFrame(frame);
          clearTimeout(timer);
          window.removeEventListener(HELP_HOME_READY, onReady);
          events.forEach((event) => window.removeEventListener(event, cleanup));
        };
        const onReady = () => {
          frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => {
              if (!done) window.scrollTo(0, target);
              cleanup();
            });
          });
        };
        const timer = window.setTimeout(cleanup, 5000);
        window.addEventListener(HELP_HOME_READY, onReady);
        events.forEach((event) => window.addEventListener(event, cleanup, { passive: true }));
        window.scrollTo(0, target);
      }
    } else {
      window.scrollTo(0, 0);
    }
    restoringHomeAfterPop = false;
  }, [pathname]);

  return null;
}

function Header() {
  const pathname = usePathname();
  const [menuState, setMenuState] = useState(() => ({ pathname, open: false }));
  if (menuState.pathname !== pathname) setMenuState({ pathname, open: false });
  const menuOpen = menuState.open;
  const setMenuOpen = (next: boolean | ((open: boolean) => boolean)) =>
    setMenuState((current) => ({
      ...current,
      open: typeof next === 'function' ? next(current.open) : next,
    }));
  const [scrolled, setScrolled] = useState(false);
  const onHome = pathname === '/help';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const links = () => (
    <>
      <Link href="/help#popular">FAQ</Link>
      <Link href="/help#video">How it works</Link>
      <Link href="/help#why">Why Ecomdy</Link>
      <Link href="/help#new-here">New to Ecomdy</Link>
    </>
  );

  return (
    <header
      className={[s.header, onHome && s.headerTint, scrolled && s.headerScrolled]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={s.bar}>
        <span id="nav-menu-slot" className={s.menuSlot} />
        <Link
          href="/help"
          className={s.brand}
          aria-label={`${env.NEXT_PUBLIC_ASSISTANT_NAME}, Ecomdy Media Support Center home`}
        >
          <span className={s.logoStack}>
            <img src="/ecomdy-media-logo.svg" alt="" className={s.logo} />
            <span className={s.siteSub}>Support Center</span>
          </span>
          <span className={s.siteName}>
            <HidyMascot size={30} />
            {env.NEXT_PUBLIC_ASSISTANT_NAME}
          </span>
        </Link>
        <nav aria-label="Main" className={s.nav}>
          {links()}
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
          {links()}
          <Link
            href="/help#chat"
            onClick={() => {
              setMenuOpen(false);
              document.querySelector<HTMLTextAreaElement>('#chat textarea')?.focus();
            }}
          >
            Chat with {env.NEXT_PUBLIC_ASSISTANT_NAME}
          </Link>
        </nav>
      )}
    </header>
  );
}

export function KellySiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className={s.site}>
      <a href="#main" className={s.skip}>
        Skip to content
      </a>
      <ScrollToTop />
      <Header />
      <main id="main" tabIndex={-1} className={s.main}>
        {children}
      </main>
      <KellyFooter />
    </div>
  );
}
