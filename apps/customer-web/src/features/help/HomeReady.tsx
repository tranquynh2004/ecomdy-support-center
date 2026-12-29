'use client';

import { useEffect } from 'react';
import { markHelpHomeReady } from '../../lib/help-home-ready';

export function HomeReady() {
  useEffect(() => {
    markHelpHomeReady();
  }, []);

  return null;
}
