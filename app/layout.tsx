import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ServiceWorkerRegistration } from '@/components/system/ServiceWorkerRegistration';

export const metadata: Metadata = {
  title: 'wearIRL — Put the scroll on',
  description:
    'Search anywhere, select a product, and try clothes and accessories in a private motion mirror.',
};

export const viewport: Viewport = {
  themeColor: '#f7f5f2',
  // The mirror runs full-bleed; respect the notch and dynamic island.
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}<ServiceWorkerRegistration /></body>
    </html>
  );
}
