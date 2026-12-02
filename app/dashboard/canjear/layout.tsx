import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Mis créditos',
};

export default function CanjearLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
