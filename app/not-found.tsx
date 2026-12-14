import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[#F8F9FA] text-[#191D17] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-[#C0C9BB] rounded-[12px] p-6 shadow-sm text-center flex flex-col gap-4">
        <h1 className="font-headline text-[24px] font-bold text-[#191D17]">
          Halaman Tidak Ditemukan
        </h1>
        <p className="text-[14px] text-[#41493E]">
          Halaman yang Anda cari tidak tersedia di Beras Pak Tani.
        </p>
        <Link
          href="/"
          className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[14px] inline-flex items-center justify-center hover:opacity-95"
        >
          Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
