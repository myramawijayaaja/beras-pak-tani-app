import type { Metadata } from 'next';
import './globals.css';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';

export const metadata: Metadata = {
  title: 'Beras Pak Tani — Pencatatan Titip Jual & Setoran',
  description:
    'Aplikasi pencatatan titip jual, stok karung beras, dan setoran kunjungan toko untuk Pemilik dan Sopir.',
  openGraph: {
    title: 'Beras Pak Tani — Pencatatan Titip Jual & Setoran',
    description:
      'Aplikasi pencatatan titip jual, stok karung beras, dan setoran kunjungan toko untuk Pemilik dan Sopir.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Beras Pak Tani — Pencatatan Titip Jual & Setoran',
    description:
      'Aplikasi pencatatan titip jual, stok karung beras, dan setoran kunjungan toko untuk Pemilik dan Sopir.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body suppressHydrationWarning className="min-h-screen bg-[#F8F9FA] text-[#191D17] antialiased">
        <AppErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </AppErrorBoundary>
      </body>
    </html>
  );
}
