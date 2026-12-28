'use client';

import { Button } from '@ecomdy/ui';
import { useRouter } from 'next/navigation';
import { startTransition } from 'react';

export default function HelpError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <div className="page-message" role="alert">
      <h1>Couldn’t load help articles</h1>
      <Button
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        Retry
      </Button>
    </div>
  );
}
