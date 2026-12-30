import type { ReactNode } from 'react';
import { StaffSessionGate } from '@/admin/components/StaffSessionGate';

export default function EcomdyLayout({ children }: { children: ReactNode }) {
  return <StaffSessionGate>{children}</StaffSessionGate>;
}
