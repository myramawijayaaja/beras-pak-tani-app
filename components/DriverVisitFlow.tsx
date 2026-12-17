'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Banknote,
  Landmark,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LayoutDashboard,
  LogOut,
  History,
  Check,
  Wallet,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocFromServer,
  increment,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { motion } from 'motion/react';
import { db } from '@/lib/firebase';
import { useFirebase } from '@/components/FirebaseProvider';
import {
  PaymentMethod,
  StoreItem,
  VisitDraft,
  VisitRecord,
  VisitStatus,
  clampInt,
  formatPaymentBreakdown,
  formatRupiah,
  formatShortRupiah,
  getTodayIsoDate,
  parseRupiahInput,
} from '@/lib/types';

type DriverStep = 'visit' | 'deposit' | 'history' | 'success';

interface DriverVisitFlowProps {
  stores: StoreItem[];
  visits: VisitRecord[];
  initialStoreId?: string;
  onRefresh: () => Promise<void>;
}

export function DriverVisitFlow({
  stores,
  visits,
  initialStoreId,
  onRefresh,
}: DriverVisitFlowProps) {
  const { user, profile, switchViewRole, signOutUser } = useFirebase();

  const [step, setStep] = useState<DriverStep>('visit');
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    () => initialStoreId || stores[0]?.id || '',
  );
  const [freshStore, setFreshStore] = useState<StoreItem | null>(null);
  const [loadingStore, setLoadingStore] = useState<boolean>(false);
  const [storeFetchError, setStoreFetchError] = useState<string | null>(null);

  const [sisa10Str, setSisa10Str] = useState('0');
  const [baru10Str, setBaru10Str] = useState('0');
  const [sisa5Str, setSisa5Str] = useState('0');
  const [baru5Str, setBaru5Str] = useState('0');

  const [cashInput, setCashInput] = useState('Rp 0');
  const [transferInput, setTransferInput] = useState('Rp 0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastSavedVisit, setLastSavedVisit] = useState<{
    storeName: string;
    expected: number;
    received: number;
    cashAmount: number;
    transferAmount: number;
    paymentMethod: PaymentMethod;
    status: VisitStatus;
  } | null>(null);

  const loadFreshStore = useCallback(async (storeId: string) => {
    if (!storeId) {
      setFreshStore(null);
      setStoreFetchError(null);
      return;
    }
    setLoadingStore(true);
    setStoreFetchError(null);
    setFormError(null);
    try {
      const snap = await getDocFromServer(doc(db, 'stores', storeId));
      if (!snap.exists()) {
        setFreshStore(null);
        setStoreFetchError('Data toko tidak ditemukan. Muat ulang daftar toko.');
        return;
      }
      const data = snap.data() as Omit<StoreItem, 'id'>;
      if (!data.isActive) {
        setFreshStore(null);
        setStoreFetchError('Toko ini sudah dinonaktifkan dan tidak dapat dikunjungi.');
        return;
      }
      const loaded: StoreItem = { ...data, id: snap.id };
      setFreshStore(loaded);
      const defR10 = Math.min(4, loaded.stock10kg);
      const defR5 = Math.min(4, loaded.stock5kg);
      setSisa10Str(String(defR10));
      setBaru10Str(String(Math.max(0, loaded.stock10kg - defR10)));
      setSisa5Str(String(defR5));
      setBaru5Str(String(Math.max(0, loaded.stock5kg - defR5)));
    } catch {
      setFreshStore(null);
      setStoreFetchError('Gagal membaca data toko terbaru. Muat ulang lalu coba lagi.');
    } finally {
      setLoadingStore(false);
    }
  }, []);

  const effectiveStoreId = selectedStoreId || stores[0]?.id || '';

  useEffect(() => {
    if (!effectiveStoreId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadFreshStore(effectiveStoreId);
      }
    });
    return () => {
      active = false;
    };
  }, [effectiveStoreId, loadFreshStore]);

  const activeStore = freshStore;

  const handleSelectStore = (nextStoreId: string) => {
    setSelectedStoreId(nextStoreId);
  };

  const calculation: VisitDraft | null = useMemo(() => {
    if (!activeStore) return null;
    const init10 = activeStore.stock10kg;
    const init5 = activeStore.stock5kg;

    const r10 = clampInt(parseInt(sisa10Str, 10) || 0, 0, init10);
    const n10 = clampInt(parseInt(baru10Str, 10) || 0, 0, 10000);
    const r5 = clampInt(parseInt(sisa5Str, 10) || 0, 0, init5);
    const n5 = clampInt(parseInt(baru5Str, 10) || 0, 0, 10000);

    const sold10 = init10 - r10;
    const sold5 = init5 - r5;
    const expectedAmount =
      sold10 * activeStore.price10kg + sold5 * activeStore.price5kg;

    return {
      storeId: activeStore.id,
      storeName: activeStore.name,
      initialStock10kg: init10,
      remainingStock10kg: r10,
      newStock10kg: n10,
      sold10kg: sold10,
      price10kg: activeStore.price10kg,
      initialStock5kg: init5,
      remainingStock5kg: r5,
      newStock5kg: n5,
      sold5kg: sold5,
      price5kg: activeStore.price5kg,
      totalSacksSold: sold10 + sold5,
      expectedAmount,
    };
  }, [activeStore, sisa10Str, baru10Str, sisa5Str, baru5Str]);

  const cashAmount = useMemo(() => {
    if (paymentMethod === 'Transfer') return 0;
    return parseRupiahInput(cashInput);
  }, [cashInput, paymentMethod]);

  const transferAmount = useMemo(() => {
    if (paymentMethod === 'Tunai') return 0;
    return parseRupiahInput(transferInput);
  }, [transferInput, paymentMethod]);

  const receivedAmount = cashAmount + transferAmount;

  const discrepancy = calculation
    ? receivedAmount - calculation.expectedAmount
    : 0;

  const visitStatus: VisitStatus =
    discrepancy === 0
      ? 'SESUAI'
      : discrepancy < 0
        ? 'SELISIH_KURANG'
        : 'SELISIH_LEBIH';

  const handleProceedToDeposit = () => {
    if (!calculation) return;
    setFormError(null);
    const expectedText = formatRupiah(calculation.expectedAmount);
    if (paymentMethod === 'Transfer') {
      setCashInput('Rp 0');
      setTransferInput(expectedText);
    } else {
      setCashInput(expectedText);
      setTransferInput('Rp 0');
    }
    setNote('');
    setStep('deposit');
  };

  const formatAmountInput = (raw: string) => {
    const numeric = parseRupiahInput(raw);
    return numeric === 0 && raw.replace(/\D/g, '') === '' ? 'Rp 0' : formatRupiah(numeric);
  };

  const handleCashChange = (raw: string) => {
    setFormError(null);
    setCashInput(formatAmountInput(raw));
  };

  const handleTransferChange = (raw: string) => {
    setFormError(null);
    setTransferInput(formatAmountInput(raw));
  };

  const handlePaymentMethodChange = (next: PaymentMethod) => {
    setFormError(null);
    const currentCash = parseRupiahInput(cashInput);
    const currentTransfer = parseRupiahInput(transferInput);
    if (next === 'Tunai') {
      setCashInput(formatRupiah(receivedAmount));
      setTransferInput('Rp 0');
    } else if (next === 'Transfer') {
      setCashInput('Rp 0');
      setTransferInput(formatRupiah(receivedAmount));
    } else if (paymentMethod === 'Transfer') {
      // Campuran from Transfer: keep the amount in the transfer channel.
      setCashInput('Rp 0');
      setTransferInput(formatRupiah(currentTransfer));
    } else if (paymentMethod === 'Campuran') {
      // Already mixed; nothing to move.
    } else {
      // Campuran from Tunai: keep the amount in the cash channel.
      setCashInput(formatRupiah(currentCash));
      setTransferInput('Rp 0');
    }
    setPaymentMethod(next);
  };

  const handleMatchBill = () => {
    if (!calculation) return;
    setFormError(null);
    const expectedText = formatRupiah(calculation.expectedAmount);
    if (paymentMethod === 'Transfer') {
      setCashInput('Rp 0');
      setTransferInput(expectedText);
    } else {
      setCashInput(expectedText);
      setTransferInput('Rp 0');
    }
  };

  const handleSubmitVisit = async () => {
    if (!user || !profile || !calculation) return;
    const cleanNote = note.trim().slice(0, 500);

    if (paymentMethod === 'Campuran' && (cashAmount <= 0 || transferAmount <= 0)) {
      setFormError(
        'Pembayaran campuran wajib memiliki nominal Tunai dan Transfer masing-masing lebih dari Rp 0.',
      );
      return;
    }

    if (receivedAmount > 1000000000) {
      setFormError('Total setoran melebihi batas maksimal Rp 1.000.000.000.');
      return;
    }

    if (discrepancy !== 0 && cleanNote.length === 0) {
      setFormError(
        'Catatan selisih wajib diisi karena jumlah setoran berbeda dari total seharusnya.',
      );
      return;
    }

    setFormError(null);
    setSubmitting(true);

    const visitRef = doc(collection(db, 'visits'));
    const storeRef = doc(db, 'stores', calculation.storeId);
    const now = serverTimestamp();

    const finalStock10 =
      calculation.remainingStock10kg + calculation.newStock10kg;
    const finalStock5 =
      calculation.remainingStock5kg + calculation.newStock5kg;

    try {
      const batch = writeBatch(db);

      batch.set(visitRef, {
        storeId: calculation.storeId,
        storeName: calculation.storeName.slice(0, 120),
        driverUid: user.uid,
        driverName: profile.displayName.slice(0, 100),
        visitDate: getTodayIsoDate(),
        initialStock10kg: calculation.initialStock10kg,
        remainingStock10kg: calculation.remainingStock10kg,
        newStock10kg: calculation.newStock10kg,
        sold10kg: calculation.sold10kg,
        price10kg: calculation.price10kg,
        initialStock5kg: calculation.initialStock5kg,
        remainingStock5kg: calculation.remainingStock5kg,
        newStock5kg: calculation.newStock5kg,
        sold5kg: calculation.sold5kg,
        price5kg: calculation.price5kg,
        totalSacksSold: calculation.totalSacksSold,
        expectedAmount: calculation.expectedAmount,
        receivedAmount,
        cashAmount,
        transferAmount,
        discrepancyAmount: discrepancy,
        status: visitStatus,
        paymentMethod,
        note: cleanNote,
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      });

      batch.update(storeRef, {
        stock10kg: finalStock10,
        stock5kg: finalStock5,
        monthlySacks: increment(calculation.totalSacksSold),
        lastVisitId: visitRef.id,
        updatedAt: now,
      });

      await batch.commit();
      setLastSavedVisit({
        storeName: calculation.storeName,
        expected: calculation.expectedAmount,
        received: receivedAmount,
        cashAmount,
        transferAmount,
        paymentMethod,
        status: visitStatus,
      });
      await onRefresh();
      setStep('success');
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message = error instanceof Error ? error.message : '';
      if (
        code === 'permission-denied' ||
        message.includes('Missing or insufficient permissions')
      ) {
        setFormError(
          'Data toko berubah atau penulisan ditolak. Muat ulang data toko lalu coba lagi.',
        );
      } else {
        setFormError(
          'Gagal menyimpan kunjungan dan setoran. Periksa koneksi lalu coba lagi.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const myVisits = useMemo(
    () => visits.filter((v) => v.driverUid === user?.uid),
    [visits, user?.uid],
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#191D17] flex flex-col">
      <header className="sticky top-0 z-20 bg-white border-b border-[#C0C9BB]">
        <div className="max-w-5xl mx-auto px-2 sm:px-6 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {step === 'deposit' ? (
              <button
                type="button"
                onClick={() => setStep('visit')}
                aria-label="Kembali ke Catat Kunjungan"
                className="inline-flex items-center justify-center w-[44px] h-[44px] rounded-full text-[#191D17] hover:bg-[#E6E9E0] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-6 h-6" aria-hidden="true" />
              </button>
            ) : step === 'history' || step === 'success' ? (
              <button
                type="button"
                onClick={() => setStep('visit')}
                aria-label="Kembali ke Form Kunjungan"
                className="inline-flex items-center justify-center w-[44px] h-[44px] rounded-full text-[#191D17] hover:bg-[#E6E9E0] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-6 h-6" aria-hidden="true" />
              </button>
            ) : profile?.role === 'pemilik' ? (
              <button
                type="button"
                onClick={() => switchViewRole('pemilik')}
                aria-label="Kembali ke Ringkasan Pemilik"
                className="inline-flex items-center justify-center w-[44px] h-[44px] rounded-full text-[#191D17] hover:bg-[#E6E9E0] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-6 h-6" aria-hidden="true" />
              </button>
            ) : (
              <div className="w-3" />
            )}

            <h1 className="font-headline text-[20px] leading-[26px] font-bold text-[#191D17] truncate">
              {step === 'deposit'
                ? 'Input Setoran'
                : step === 'history'
                  ? 'Riwayat Kunjungan Saya'
                  : step === 'success'
                    ? 'Setoran Tersimpan'
                    : 'Catat Kunjungan Toko'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {step !== 'history' && (
              <button
                type="button"
                onClick={() => setStep('history')}
                className="min-h-[40px] px-3 rounded-[10px] text-[13px] font-semibold text-[#1B5E20] hover:bg-[#F2F5EC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <History className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Riwayat</span>
              </button>
            )}

            {profile?.role === 'pemilik' && (
              <button
                type="button"
                onClick={() => switchViewRole('pemilik')}
                className="min-h-[40px] px-3 rounded-[10px] bg-[#C8E6C9] text-[#002203] text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Mode Pemilik</span>
              </button>
            )}

            <button
              type="button"
              onClick={signOutUser}
              aria-label="Keluar"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-[10px] text-[#41493E] hover:bg-[#ECEFE6] inline-flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {step === 'visit' && (
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 pb-28 lg:pb-12">
          {stores.length === 0 ? (
            <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 text-center flex flex-col gap-3 max-w-md mx-auto mt-6">
              <p className="text-[15px] text-[#41493E]">
                Belum ada data toko aktif. Silakan minta Pemilik menambahkan toko terlebih dahulu.
              </p>
              {profile?.role === 'pemilik' && (
                <button
                  type="button"
                  onClick={() => switchViewRole('pemilik')}
                  className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[14px] cursor-pointer"
                >
                  Buka Ringkasan Pemilik
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 flex flex-col gap-4">
                <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-semibold text-[#191D17]">
                      Pilih Toko
                    </span>
                    <select
                      value={effectiveStoreId}
                      onChange={(e) => handleSelectStore(e.target.value)}
                      className="w-full min-h-[48px] px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] text-[16px] focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </article>

                {loadingStore && (
                  <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 flex items-center justify-center gap-2 text-[#41493E] text-[14px]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1B5E20]" aria-hidden="true" />
                    <span>Membaca stok dan harga terbaru dari server...</span>
                  </div>
                )}

                {storeFetchError && (
                  <div
                    role="alert"
                    className="p-4 rounded-[12px] bg-[#FFDAD6] border border-[#BA1A1A] text-[#93000A] text-[13px] font-semibold flex flex-col gap-2"
                  >
                    <span>{storeFetchError}</span>
                    <button
                      type="button"
                      onClick={() => void loadFreshStore(effectiveStoreId)}
                      className="self-start min-h-[36px] px-3 rounded-[8px] bg-[#93000A] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      Muat Ulang Data Toko
                    </button>
                  </div>
                )}

                {!loadingStore && activeStore && (
                  <>
                <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-3">
                  <header className="flex flex-col gap-2 border-b border-[#C0C9BB] pb-2.5">
                    <h2 className="font-headline text-[16px] font-semibold text-[#191D17]">
                      Beras 10 kg
                    </h2>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Stok Awal (Otomatis)
                        </span>
                        <input
                          type="text"
                          readOnly
                          aria-readonly="true"
                          value={`${activeStore.stock10kg} Sak`}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-[10px] border border-[#C0C9BB] bg-[#ECEFE6] text-[#1E361C] font-semibold text-[14px] tabular-nums cursor-default focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Harga / Sak (Otomatis)
                        </span>
                        <input
                          type="text"
                          readOnly
                          aria-readonly="true"
                          value={formatRupiah(activeStore.price10kg)}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-[10px] border border-[#C0C9BB] bg-[#ECEFE6] text-[#1E361C] font-semibold text-[14px] tabular-nums cursor-default focus:outline-none"
                        />
                      </label>
                    </div>
                  </header>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Sisa Stok Fisik
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={activeStore.stock10kg}
                          value={sisa10Str}
                          onChange={(e) => setSisa10Str(e.target.value)}
                          className="w-full min-h-[52px] px-3 pr-12 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                        />
                        <span className="absolute right-2.5 text-[11px] font-semibold text-[#41493E] pointer-events-none">
                          Sak
                        </span>
                      </div>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Stok Baru
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={baru10Str}
                          onChange={(e) => setBaru10Str(e.target.value)}
                          className="w-full min-h-[52px] px-3 pr-12 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                        />
                        <span className="absolute right-2.5 text-[11px] font-semibold text-[#41493E] pointer-events-none">
                          Sak
                        </span>
                      </div>
                    </label>
                  </div>
                </article>

                <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-3">
                  <header className="flex flex-col gap-2 border-b border-[#C0C9BB] pb-2.5">
                    <h2 className="font-headline text-[16px] font-semibold text-[#191D17]">
                      Beras 5 kg
                    </h2>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Stok Awal (Otomatis)
                        </span>
                        <input
                          type="text"
                          readOnly
                          aria-readonly="true"
                          value={`${activeStore.stock5kg} Sak`}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-[10px] border border-[#C0C9BB] bg-[#ECEFE6] text-[#1E361C] font-semibold text-[14px] tabular-nums cursor-default focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Harga / Sak (Otomatis)
                        </span>
                        <input
                          type="text"
                          readOnly
                          aria-readonly="true"
                          value={formatRupiah(activeStore.price5kg)}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-[10px] border border-[#C0C9BB] bg-[#ECEFE6] text-[#1E361C] font-semibold text-[14px] tabular-nums cursor-default focus:outline-none"
                        />
                      </label>
                    </div>
                  </header>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Sisa Stok Fisik
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={activeStore.stock5kg}
                          value={sisa5Str}
                          onChange={(e) => setSisa5Str(e.target.value)}
                          className="w-full min-h-[52px] px-3 pr-12 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                        />
                        <span className="absolute right-2.5 text-[11px] font-semibold text-[#41493E] pointer-events-none">
                          Sak
                        </span>
                      </div>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Stok Baru
                      </span>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={baru5Str}
                          onChange={(e) => setBaru5Str(e.target.value)}
                          className="w-full min-h-[52px] px-3 pr-12 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                        />
                        <span className="absolute right-2.5 text-[11px] font-semibold text-[#41493E] pointer-events-none">
                          Sak
                        </span>
                      </div>
                    </label>
                  </div>
                </article>
                  </>
                )}
              </div>

              {calculation && (
                <div className="lg:col-span-5 lg:sticky lg:top-20 flex flex-col gap-4">
                  <section
                    aria-label="Ringkasan Perhitungan Otomatis"
                    className="bg-[#C8E6C9] border border-[#1B5E20] rounded-[12px] p-4 sm:p-5 flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-2 text-[#002203]">
                      <Calculator className="w-5 h-5" aria-hidden="true" />
                      <span className="text-[13px] font-semibold">
                        Perhitungan Otomatis (Gabungan)
                      </span>
                    </div>

                    <div className="flex flex-col gap-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[14px] text-[#002203]">Beras 10 kg</span>
                        <span className="text-[15px] font-semibold text-[#002203] tabular-nums">
                          {calculation.sold10kg} sak ·{' '}
                          {formatRupiah(calculation.sold10kg * calculation.price10kg)}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[14px] text-[#002203]">Beras 5 kg</span>
                        <span className="text-[15px] font-semibold text-[#002203] tabular-nums">
                          {calculation.sold5kg} sak ·{' '}
                          {formatRupiah(calculation.sold5kg * calculation.price5kg)}
                        </span>
                      </div>
                      <div className="border-t border-[#1B5E20] pt-2.5 flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[#002203]">
                          Uang Seharusnya
                        </span>
                        <span className="font-headline text-[24px] font-bold text-[#002203] tabular-nums">
                          {formatRupiah(calculation.expectedAmount)}
                        </span>
                      </div>
                    </div>

                    <div className="text-[12px] text-[#002203]/80 pt-1 border-t border-[#1B5E20]/30 flex justify-between">
                      <span>Stok Baru di Toko Setelah Kunjungan</span>
                      <span className="font-semibold tabular-nums">
                        {calculation.remainingStock10kg + calculation.newStock10kg} (10kg) ·{' '}
                        {calculation.remainingStock5kg + calculation.newStock5kg} (5kg)
                      </span>
                    </div>
                  </section>

                  <button
                    type="button"
                    onClick={handleProceedToDeposit}
                    className="hidden lg:inline-flex w-full items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] hover:opacity-95 active:scale-[0.99] cursor-pointer"
                  >
                    <span>Lanjut ke Setoran</span>
                    <ArrowRight className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeStore && (
            <div className="lg:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[#C0C9BB] px-4 py-3">
              <div className="max-w-[390px] mx-auto">
                <button
                  type="button"
                  onClick={handleProceedToDeposit}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] hover:opacity-95 active:scale-[0.99] cursor-pointer"
                >
                  <span>Lanjut ke Setoran</span>
                  <ArrowRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {step === 'deposit' && calculation && (
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 pb-28 lg:pb-12">
          <div className="max-w-[540px] mx-auto flex flex-col gap-4">
            <article className="bg-[#1B5E20] text-white rounded-[12px] p-4 sm:p-5 shadow-sm flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-white/90">
                  {calculation.storeName}
                </span>
              </div>
              <div className="flex flex-col gap-1 pt-1">
                <span className="text-[14px] text-white/90">Total Seharusnya</span>
                <p className="font-headline text-[24px] leading-[30px] font-bold text-white tabular-nums">
                  {formatRupiah(calculation.expectedAmount)} ({calculation.totalSacksSold} Sak)
                </p>
                <span className="text-[13px] font-semibold text-white/90 tabular-nums">
                  {calculation.sold10kg} sak (10 kg) + {calculation.sold5kg} sak (5 kg)
                </span>
              </div>
            </article>

            <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 sm:p-5 shadow-sm flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-[#191D17]">
                  Metode Pembayaran
                </span>
                <div
                  className="grid grid-cols-3 gap-2"
                  role="group"
                  aria-label="Metode Pembayaran"
                >
                  <button
                    type="button"
                    aria-pressed={paymentMethod === 'Tunai'}
                    onClick={() => handlePaymentMethodChange('Tunai')}
                    className={`min-h-[44px] px-2 py-2 rounded-full font-semibold text-[14px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      paymentMethod === 'Tunai'
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#ECEFE6] text-[#41493E] border border-[#C0C9BB]'
                    }`}
                  >
                    <Banknote className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>Tunai</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={paymentMethod === 'Transfer'}
                    onClick={() => handlePaymentMethodChange('Transfer')}
                    className={`min-h-[44px] px-2 py-2 rounded-full font-semibold text-[14px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      paymentMethod === 'Transfer'
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#ECEFE6] text-[#41493E] border border-[#C0C9BB]'
                    }`}
                  >
                    <Landmark className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>Transfer</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={paymentMethod === 'Campuran'}
                    onClick={() => handlePaymentMethodChange('Campuran')}
                    className={`min-h-[44px] px-2 py-2 rounded-full font-semibold text-[14px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      paymentMethod === 'Campuran'
                        ? 'bg-[#1B5E20] text-white'
                        : 'bg-[#ECEFE6] text-[#41493E] border border-[#C0C9BB]'
                    }`}
                  >
                    <Wallet className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>Campuran</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#191D17]">
                    {paymentMethod === 'Tunai'
                      ? 'Uang Diterima dari Toko (Tunai)'
                      : paymentMethod === 'Transfer'
                        ? 'Uang Diterima dari Toko (Transfer)'
                        : 'Rincian Pembayaran Campuran'}
                  </span>
                  <button
                    type="button"
                    onClick={handleMatchBill}
                    className="text-[12px] font-semibold text-[#1B5E20] hover:underline cursor-pointer"
                  >
                    Samakan Tagihan
                  </button>
                </div>

                {paymentMethod === 'Tunai' && (
                  <input
                    id="uang-diterima"
                    type="text"
                    inputMode="numeric"
                    aria-label="Uang Diterima dari Toko (Tunai)"
                    value={cashInput}
                    onChange={(e) => handleCashChange(e.target.value)}
                    className="w-full min-h-[56px] px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[24px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                  />
                )}

                {paymentMethod === 'Transfer' && (
                  <input
                    id="uang-diterima"
                    type="text"
                    inputMode="numeric"
                    aria-label="Uang Diterima dari Toko (Transfer)"
                    value={transferInput}
                    onChange={(e) => handleTransferChange(e.target.value)}
                    className="w-full min-h-[56px] px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[24px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                  />
                )}

                {paymentMethod === 'Campuran' && (
                  <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Tunai (dibawa sopir)
                      </span>
                      <input
                        id="uang-tunai"
                        type="text"
                        inputMode="numeric"
                        value={cashInput}
                        onChange={(e) => handleCashChange(e.target.value)}
                        className="w-full min-h-[52px] px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-semibold text-[#191D17]">
                        Transfer (ke rekening pemilik)
                      </span>
                      <input
                        id="uang-transfer"
                        type="text"
                        inputMode="numeric"
                        value={transferInput}
                        onChange={(e) => handleTransferChange(e.target.value)}
                        className="w-full min-h-[52px] px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] font-headline text-[20px] font-bold tabular-nums focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                      />
                    </label>
                    <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[#F2F5EC] border border-[#C0C9BB] px-3 py-2.5">
                      <span className="text-[13px] font-semibold text-[#41493E]">
                        Total Diterima (Tunai + Transfer)
                      </span>
                      <span className="font-headline text-[20px] font-bold text-[#191D17] tabular-nums">
                        {formatRupiah(receivedAmount)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </article>

            <section className="flex flex-col gap-3">
              {discrepancy < 0 ? (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-4 rounded-[12px] bg-[#FFDAD6] border border-[#BA1A1A] text-[#93000A]"
                >
                  <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold tabular-nums">
                      Status: SELISIH KURANG {formatRupiah(discrepancy)}
                    </span>
                    <span className="text-[14px]">
                      Jumlah setoran lebih kecil dari total seharusnya. Catatan wajib diisi.
                    </span>
                  </div>
                </div>
              ) : discrepancy > 0 ? (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-4 rounded-[12px] bg-[#FFDBCA] border border-[#9B4500] text-[#331200]"
                >
                  <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold tabular-nums">
                      Status: SELISIH LEBIH +{formatRupiah(discrepancy)}
                    </span>
                    <span className="text-[14px]">
                      Jumlah setoran lebih besar dari total seharusnya. Catatan wajib diisi.
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  role="status"
                  className="flex items-start gap-3 p-4 rounded-[12px] bg-[#D8F5DE] border border-[#006D30] text-[#00210A]"
                >
                  <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">
                      Status: SESUAI
                    </span>
                    <span className="text-[14px]">
                      Jumlah setoran sama persis dengan total penjualan.
                    </span>
                  </div>
                </div>
              )}

              <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-1.5">
                <label
                  htmlFor="catatan-selisih"
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-[13px] font-semibold text-[#191D17]">
                    {discrepancy !== 0 ? 'Catatan Selisih' : 'Catatan Kunjungan (Opsional)'}
                  </span>
                  {discrepancy !== 0 && (
                    <span className="text-[11px] font-semibold text-[#BA1A1A]">
                      *Wajib diisi
                    </span>
                  )}
                </label>
                <textarea
                  id="catatan-selisih"
                  rows={3}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={
                    discrepancy !== 0
                      ? 'Contoh: Selisih hitung kembalian / konfirmasi ulang ke toko'
                      : 'Catatan tambahan jika diperlukan (mis. 1 sak bocor ditukar baru)'
                  }
                  className="w-full px-3 py-2 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] text-[15px] focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                />
              </article>

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-[10px] bg-[#FFDAD6] border border-[#BA1A1A] text-[#93000A] text-[13px] font-semibold flex flex-col gap-2"
                >
                  <span>{formError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('visit');
                      void loadFreshStore(effectiveStoreId);
                    }}
                    className="self-start min-h-[36px] px-3 rounded-[8px] bg-[#93000A] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Muat Ulang Data Toko
                  </button>
                </div>
              )}
            </section>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitVisit}
              className="hidden lg:inline-flex w-full items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              )}
              <span>
                {submitting ? 'Menyimpan...' : 'Simpan Kunjungan & Setoran'}
              </span>
            </button>
          </div>

          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[#C0C9BB] px-4 py-3">
            <div className="max-w-[390px] mx-auto">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitVisit}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-6 py-3 rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] hover:opacity-95 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                )}
                <span>
                  {submitting ? 'Menyimpan...' : 'Simpan Kunjungan & Setoran'}
                </span>
              </button>
            </div>
          </div>
        </main>
      )}

      {step === 'success' && lastSavedVisit && (
        <main className="flex-1 w-full max-w-md mx-auto px-4 py-10 flex flex-col justify-center">
          <motion.article
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white border border-[#C0C9BB] rounded-[16px] p-6 shadow-sm flex flex-col items-center text-center gap-4"
          >
            <div className="w-16 h-16 rounded-full bg-[#D8F5DE] text-[#006D30] flex items-center justify-center">
              <Check className="w-8 h-8" />
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[22px] font-bold text-[#191D17]">
                Kunjungan Berhasil Dicatat
              </h2>
              <p className="text-[14px] text-[#41493E]">
                Stok toko dan setoran untuk <strong>{lastSavedVisit.storeName}</strong> telah diperbarui di sistem.
              </p>
            </div>
            <div className="w-full bg-[#F2F5EC] rounded-[12px] p-4 flex flex-col gap-2 text-[14px]">
              <div className="flex justify-between">
                <span className="text-[#41493E]">Tagihan Seharusnya</span>
                <span className="font-semibold tabular-nums">
                  {formatRupiah(lastSavedVisit.expected)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#41493E]">Setoran Diterima</span>
                <span className="font-bold text-[#006D30] tabular-nums">
                  {formatRupiah(lastSavedVisit.received)}
                </span>
              </div>
              {lastSavedVisit.paymentMethod === 'Campuran' && (
                <>
                  <div className="flex justify-between text-[13px]">
                    <span className="text-[#41493E]">Tunai (dibawa sopir)</span>
                    <span className="font-semibold tabular-nums">
                      {formatRupiah(lastSavedVisit.cashAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[13px]">
                    <span className="text-[#41493E]">Transfer (rekening pemilik)</span>
                    <span className="font-semibold tabular-nums">
                      {formatRupiah(lastSavedVisit.transferAmount)}
                    </span>
                  </div>
                </>
              )}
            </div>
            <div className="w-full flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep('visit')}
                className="w-full min-h-[48px] rounded-[12px] bg-[#1B5E20] text-white font-semibold text-[15px] cursor-pointer"
              >
                Catat Kunjungan Toko Berikutnya
              </button>
              {profile?.role === 'pemilik' && (
                <button
                  type="button"
                  onClick={() => switchViewRole('pemilik')}
                  className="w-full min-h-[48px] rounded-[12px] border border-[#717A6D] bg-white text-[#191D17] font-semibold text-[15px] hover:bg-[#ECEFE6] cursor-pointer"
                >
                  Lihat di Ringkasan Pemilik
                </button>
              )}
            </div>
          </motion.article>
        </main>
      )}

      {step === 'history' && (
        <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
          {myVisits.length === 0 ? (
            <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-8 text-center flex flex-col gap-3">
              <p className="text-[14px] text-[#41493E]">
                Belum ada riwayat kunjungan yang Anda catat.
              </p>
              <button
                type="button"
                onClick={() => setStep('visit')}
                className="mx-auto min-h-[44px] px-5 rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[14px] cursor-pointer"
              >
                Catat Kunjungan Sekarang
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {myVisits.map((v) => (
                <article
                  key={v.id}
                  className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-headline text-[16px] font-semibold text-[#191D17]">
                        {v.storeName}
                      </h3>
                      <p className="text-[13px] text-[#41493E]">
                        {v.visitDate} · {formatPaymentBreakdown(v)}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[12px] font-semibold tabular-nums ${
                        v.discrepancyAmount < 0
                          ? 'bg-[#FFDAD6] text-[#93000A]'
                          : v.discrepancyAmount > 0
                            ? 'bg-[#FFDBCA] text-[#331200]'
                            : 'bg-[#D8F5DE] text-[#00210A]'
                      }`}
                    >
                      {v.discrepancyAmount === 0
                        ? 'SESUAI'
                        : `SELISIH ${formatShortRupiah(v.discrepancyAmount)}`}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#C0C9BB] text-[13px] tabular-nums">
                    <span className="font-semibold">{v.totalSacksSold} Sak Terjual</span>
                    <span>Setor {formatRupiah(v.receivedAmount)}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      )}
    </div>
  );
}
