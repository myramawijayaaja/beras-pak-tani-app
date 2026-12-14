'use client';

import React, { useState } from 'react';
import {
  Wheat,
  User,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useFirebase } from '@/components/FirebaseProvider';
import { UserRole } from '@/lib/types';

export function LoginScreen() {
  const { signInWithGoogle, isSigningIn, authError, clearAuthError } = useFirebase();

  const [emailInput, setEmailInput] = useState('budi.sopir@beraspaktani.id');
  const [passwordInput, setPasswordInput] = useState('••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>('pemilik');

  const handleRolePreset = (role: UserRole) => {
    setSelectedRole(role);
    clearAuthError();
    if (role === 'sopir') {
      setEmailInput('budi.sopir@beraspaktani.id');
    } else {
      setEmailInput('pemilik@beraspaktani.id');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const inferredName =
      selectedRole === 'sopir' && emailInput.includes('budi')
        ? 'Budi Santoso'
        : undefined;
    await signInWithGoogle(inferredName, selectedRole);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#191D17] flex flex-col justify-between">
      <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-12 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Desktop Editorial Context Column */}
          <div className="hidden lg:flex lg:col-span-6 flex-col gap-6 pr-4">
            <div className="w-14 h-14 rounded-[16px] bg-[#1B5E20] text-white flex items-center justify-center shadow-sm">
              <Wheat className="w-8 h-8" />
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="font-headline text-[36px] leading-[44px] tracking-[-0.5px] font-bold text-[#191D17] text-balance">
                Kontrol Titip Jual &amp; Setoran Beras dalam Satu Tempat
              </h2>
              <p className="text-[16px] leading-[24px] text-[#41493E] text-pretty max-w-lg">
                Pantau stok karung 10 kg dan 5 kg di setiap toko mitra, hitung setoran otomatis saat kunjungan sopir, dan deteksi selisih uang secara langsung.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#C0C9BB]">
              <div className="flex flex-col gap-1">
                <span className="font-headline text-[20px] font-bold text-[#1B5E20]">
                  Peran Pemilik
                </span>
                <span className="text-[14px] text-[#41493E]">
                  Ringkasan harian, daftar toko, rekonsiliasi selisih &amp; laporan bulanan.
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-headline text-[20px] font-bold text-[#1B5E20]">
                  Peran Sopir
                </span>
                <span className="text-[14px] text-[#41493E]">
                  Cek stok awal otomatis, input sisa fisik &amp; stok baru, lalu catat setoran.
                </span>
              </div>
            </div>
          </div>

          {/* Stitch Mobile-Fidelity Login Column */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="w-full max-w-[390px] mx-auto lg:col-span-6 flex flex-col gap-6"
          >
            {/* Brand Header */}
            <header className="flex flex-col items-center text-center gap-3">
              <div
                className="w-16 h-16 rounded-[16px] bg-[#1B5E20] text-white flex items-center justify-center shadow-sm lg:hidden"
                aria-hidden="true"
              >
                <Wheat className="w-9 h-9" />
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="font-headline text-[28px] leading-[34px] tracking-[-0.25px] font-bold text-[#191D17] text-balance">
                  Beras Pak Tani
                </h1>
                <p className="text-[16px] leading-[24px] text-[#41493E] text-pretty">
                  Pencatatan Titip Jual &amp; Setoran
                </p>
              </div>
            </header>

            {/* Login Card */}
            <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 shadow-sm flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-[#41493E]">
                  Pilih Tampilan Akses
                </span>
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#ECEFE6] rounded-[10px]">
                  <button
                    type="button"
                    onClick={() => handleRolePreset('pemilik')}
                    className={`min-h-[40px] px-3 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      selectedRole === 'pemilik'
                        ? 'bg-white text-[#1B5E20] shadow-sm'
                        : 'text-[#41493E] hover:text-[#191D17]'
                    }`}
                  >
                    Pemilik
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRolePreset('sopir')}
                    className={`min-h-[40px] px-3 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      selectedRole === 'sopir'
                        ? 'bg-white text-[#1B5E20] shadow-sm'
                        : 'text-[#41493E] hover:text-[#191D17]'
                    }`}
                  >
                    Sopir
                  </button>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-[13px] font-semibold text-[#191D17]">
                    Email / Username
                  </span>
                  <div className="relative flex items-center">
                    <User
                      aria-hidden="true"
                      className="w-5 h-5 absolute left-3 text-[#41493E] pointer-events-none"
                    />
                    <input
                      type="text"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="Masukkan email atau username"
                      autoComplete="username"
                      className="w-full min-h-[48px] pl-10 pr-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] text-[16px] placeholder:text-[#41493E] focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                    />
                  </div>
                </label>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="password-input"
                    className="text-[13px] font-semibold text-[#191D17]"
                  >
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock
                      aria-hidden="true"
                      className="w-5 h-5 absolute left-3 text-[#41493E] pointer-events-none"
                    />
                    <input
                      id="password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Masukkan password"
                      autoComplete="current-password"
                      className="w-full min-h-[48px] pl-10 pr-12 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] text-[16px] placeholder:text-[#41493E] focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-1 inline-flex items-center justify-center w-[40px] h-[40px] rounded-full text-[#191D17] hover:bg-[#ECEFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E20] transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-5 h-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#FFDAD6] border border-[#BA1A1A] text-[#93000A] text-[13px]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSigningIn}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] hover:opacity-95 active:scale-[0.99] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E20] focus-visible:ring-offset-2 transition-all cursor-pointer"
                >
                  {isSigningIn ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      <span>Menghubungkan Akun Google...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                      <span>Masuk dengan Google</span>
                    </>
                  )}
                </button>
              </form>
            </article>

            <footer className="flex items-center justify-center gap-2 py-2 text-[#41493E]">
              <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="text-[13px] font-semibold">
                Akses untuk Pemilik &amp; Sopir
              </span>
            </footer>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
