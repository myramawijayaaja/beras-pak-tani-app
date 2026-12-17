'use client';

import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Store as StoreIcon,
  ReceiptText,
  AlertCircle,
  CheckCircle2,
  Plus,
  Search,
  LogOut,
  Truck,
  Download,
  Edit3,
  X,
  Banknote,
  Landmark,
  Loader2,
  Database,
} from 'lucide-react';
import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { motion } from 'motion/react';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestoreErrors';
import { useFirebase } from '@/components/FirebaseProvider';
import { seedInitialWorkspaceData } from '@/lib/seedData';
import {
  StoreItem,
  VisitRecord,
  clampInt,
  formatIndonesianDate,
  formatPaymentBreakdown,
  formatRupiah,
  formatShortRupiah,
  getPaymentBreakdown,
  getTodayIsoDate,
  sanitizeId,
} from '@/lib/types';

type OwnerTab = 'ringkasan' | 'toko' | 'laporan';
type VisitFilter = 'semua' | 'selisih' | 'sesuai';
type ReportRange = 'hari_ini' | 'semua';

interface OwnerDashboardProps {
  stores: StoreItem[];
  visits: VisitRecord[];
  loadingData: boolean;
  onRefresh: () => Promise<void>;
  onGoToDriverVisit: (preselectedStoreId?: string) => void;
}

export function OwnerDashboard({
  stores,
  visits,
  loadingData,
  onRefresh,
  onGoToDriverVisit,
}: OwnerDashboardProps) {
  const { profile, user, signOutUser, switchViewRole } = useFirebase();

  const [activeTab, setActiveTab] = useState<OwnerTab>('ringkasan');
  const [visitFilter, setVisitFilter] = useState<VisitFilter>('semua');
  const [storeSearch, setStoreSearch] = useState('');
  const [reportRange, setReportRange] = useState<ReportRange>('hari_ini');
  const [selectedVisit, setSelectedVisit] = useState<VisitRecord | null>(null);

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formArea, setFormArea] = useState('');
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formStock10, setFormStock10] = useState('10');
  const [formStock5, setFormStock5] = useState('12');
  const [formPrice10, setFormPrice10] = useState('129000');
  const [formPrice5, setFormPrice5] = useState('65000');
  const [savingStore, setSavingStore] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [reconcileNote, setReconcileNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const todayIso = getTodayIsoDate();

  const todayVisits = useMemo(() => {
    const todays = visits.filter((v) => v.visitDate === todayIso);
    return todays.length > 0 ? todays : visits;
  }, [visits, todayIso]);

  const kpi = useMemo(() => {
    return todayVisits.reduce(
      (acc, v) => {
        acc.sold += v.totalSacksSold;
        acc.expected += v.expectedAmount;
        acc.received += v.receivedAmount;
        acc.discrepancy += v.discrepancyAmount;
        return acc;
      },
      { sold: 0, expected: 0, received: 0, discrepancy: 0 },
    );
  }, [todayVisits]);

  const topStores = useMemo(() => {
    const sorted = [...stores].sort((a, b) => b.monthlySacks - a.monthlySacks);
    const maxVal = sorted[0]?.monthlySacks || 1;
    return sorted.slice(0, 6).map((s) => ({
      ...s,
      pct: Math.max(8, Math.round((s.monthlySacks / maxVal) * 100)),
    }));
  }, [stores]);

  const filteredVisits = useMemo(() => {
    return todayVisits.filter((v) => {
      if (visitFilter === 'selisih') return v.discrepancyAmount !== 0;
      if (visitFilter === 'sesuai') return v.discrepancyAmount === 0;
      return true;
    });
  }, [todayVisits, visitFilter]);

  const filteredStores = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q),
    );
  }, [stores, storeSearch]);

  const reportVisits = useMemo(() => {
    if (reportRange === 'hari_ini') {
      return visits.filter((v) => v.visitDate === todayIso);
    }
    return visits;
  }, [visits, reportRange, todayIso]);

  const reportSummary = useMemo(() => {
    return reportVisits.reduce(
      (acc, v) => {
        acc.totalSacks += v.totalSacksSold;
        acc.expected += v.expectedAmount;
        acc.received += v.receivedAmount;
        acc.discrepancy += v.discrepancyAmount;
        const { cash, transfer } = getPaymentBreakdown(v);
        acc.tunai += cash;
        acc.transfer += transfer;
        if (v.discrepancyAmount !== 0 && !v.reconciled) acc.openDiscrepancyCount += 1;
        return acc;
      },
      {
        totalSacks: 0,
        expected: 0,
        received: 0,
        discrepancy: 0,
        tunai: 0,
        transfer: 0,
        openDiscrepancyCount: 0,
      },
    );
  }, [reportVisits]);

  const openAddStoreModal = () => {
    setEditingStore(null);
    setFormName('');
    setFormArea('');
    setFormOwnerName('');
    setFormStock10('10');
    setFormStock5('12');
    setFormPrice10('129000');
    setFormPrice5('65000');
    setStoreModalOpen(true);
  };

  const openEditStoreModal = (store: StoreItem) => {
    setEditingStore(store);
    setFormName(store.name);
    setFormArea(store.area);
    setFormOwnerName(store.ownerName);
    setFormStock10(String(store.stock10kg));
    setFormStock5(String(store.stock5kg));
    setFormPrice10(String(store.price10kg));
    setFormPrice5(String(store.price5kg));
    setStoreModalOpen(true);
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanName = formName.trim().slice(0, 120);
    const cleanArea = formArea.trim().slice(0, 120) || 'Area Pasar';
    const cleanOwner = formOwnerName.trim().slice(0, 100) || 'Pemilik Toko';
    if (!cleanName) return;

    const stock10kg = clampInt(parseInt(formStock10, 10) || 0, 0, 10000);
    const stock5kg = clampInt(parseInt(formStock5, 10) || 0, 0, 10000);
    const price10kg = clampInt(parseInt(formPrice10, 10) || 129000, 1000, 10000000);
    const price5kg = clampInt(parseInt(formPrice5, 10) || 65000, 1000, 10000000);

    setSavingStore(true);
    setActionError(null);
    try {
      if (editingStore) {
        await updateDoc(doc(db, 'stores', editingStore.id), {
          name: cleanName,
          area: cleanArea,
          ownerName: cleanOwner,
          stock10kg,
          stock5kg,
          price10kg,
          price5kg,
          updatedAt: serverTimestamp(),
        });
      } else {
        const baseSlug = sanitizeId(cleanName) || 'toko';
        const storeId = `${baseSlug}_${Date.now().toString(36)}`.slice(0, 64);
        await setDoc(doc(db, 'stores', storeId), {
          id: storeId,
          name: cleanName,
          area: cleanArea,
          ownerName: cleanOwner,
          stock10kg,
          stock5kg,
          price10kg,
          price5kg,
          monthlySacks: 0,
          isActive: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setStoreModalOpen(false);
      await onRefresh();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message = error instanceof Error ? error.message : '';
      if (
        code === 'permission-denied' ||
        message.includes('Missing or insufficient permissions')
      ) {
        setActionError(
          'Akses ditolak atau data toko berubah. Muat ulang halaman lalu coba lagi.',
        );
      } else {
        handleFirestoreError(
          error,
          editingStore ? OperationType.UPDATE : OperationType.CREATE,
          'stores',
        );
      }
    } finally {
      setSavingStore(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedInitialWorkspaceData(user.uid);
      await onRefresh();
    } finally {
      setSeeding(false);
    }
  };

  const handleReconcileVisit = async (visit: VisitRecord) => {
    setReconcilingId(visit.id);
    setActionError(null);
    try {
      const nextNote = (
        reconcileNote.trim() ||
        visit.note ||
        'Diselesaikan dan diverifikasi oleh Pemilik'
      ).slice(0, 500);
      await updateDoc(doc(db, 'visits', visit.id), {
        reconciled: true,
        note: nextNote,
        updatedAt: serverTimestamp(),
      });
      setSelectedVisit(null);
      setReconcileNote('');
      await onRefresh();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message = error instanceof Error ? error.message : '';
      if (
        code === 'permission-denied' ||
        message.includes('Missing or insufficient permissions')
      ) {
        setActionError(
          'Kunjungan tidak dapat diubah (mungkin sudah diselesaikan). Muat ulang data.',
        );
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `visits/${visit.id}`);
      }
    } finally {
      setReconcilingId(null);
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Tanggal',
      'Toko',
      'Sopir',
      'Terjual 10kg (Sak)',
      'Terjual 5kg (Sak)',
      'Total Sak',
      'Seharusnya (Rp)',
      'Diterima (Rp)',
      'Tunai (Rp)',
      'Transfer (Rp)',
      'Selisih (Rp)',
      'Metode',
      'Status',
      'Catatan',
      'Rekonsiliasi',
    ];
    const rows = reportVisits.map((v) => {
      const { cash, transfer } = getPaymentBreakdown(v);
      return [
        v.visitDate,
        `"${v.storeName.replace(/"/g, '""')}"`,
        `"${v.driverName.replace(/"/g, '""')}"`,
        v.sold10kg,
        v.sold5kg,
        v.totalSacksSold,
        v.expectedAmount,
        v.receivedAmount,
        cash,
        transfer,
        v.discrepancyAmount,
        v.paymentMethod,
        v.status,
        `"${(v.note || '').replace(/"/g, '""')}"`,
        v.reconciled ? 'Selesai' : 'Terbuka',
      ];
    });
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-beras-pak-tani-${todayIso}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const headerTitle =
    activeTab === 'ringkasan'
      ? 'Ringkasan Hari Ini'
      : activeTab === 'toko'
        ? 'Daftar Toko Mitra'
        : 'Laporan Setoran';

  if (profile?.role !== 'pemilik') {
    return (
      <div className="min-h-screen bg-[#F8F9FA] text-[#191D17] flex items-center justify-center p-4">
        <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 max-w-md text-center flex flex-col gap-3">
          <p className="text-[15px] font-semibold text-[#93000A]">
            Akses ditolak. Halaman ini hanya untuk Pemilik.
          </p>
          <button
            type="button"
            onClick={signOutUser}
            className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[14px] cursor-pointer"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#191D17] flex flex-col">
      {actionError && (
        <div
          role="alert"
          className="bg-[#FFDAD6] border-b border-[#BA1A1A] text-[#93000A] px-4 py-2.5 text-[13px] font-semibold flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
      {/* Emerald Green Header */}
      <header className="bg-[#1B5E20] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="font-headline text-[24px] leading-[30px] tracking-[-0.25px] font-bold text-white">
                {headerTitle}
              </h1>
              <p className="text-[14px] leading-[20px] text-white/90">
                {formatIndonesianDate(todayIso)} · Beras Pak Tani
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <nav
                aria-label="Navigasi Desktop Pemilik"
                className="hidden lg:flex items-center gap-1 bg-white/10 p-1 rounded-[10px]"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('ringkasan')}
                  className={`min-h-[38px] px-4 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'ringkasan'
                      ? 'bg-white text-[#1B5E20]'
                      : 'text-white hover:bg-white/15'
                  }`}
                >
                  Ringkasan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('toko')}
                  className={`min-h-[38px] px-4 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'toko'
                      ? 'bg-white text-[#1B5E20]'
                      : 'text-white hover:bg-white/15'
                  }`}
                >
                  Daftar Toko
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('laporan')}
                  className={`min-h-[38px] px-4 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'laporan'
                      ? 'bg-white text-[#1B5E20]'
                      : 'text-white hover:bg-white/15'
                  }`}
                >
                  Laporan
                </button>
              </nav>

              {profile?.role === 'pemilik' && (
                <button
                  type="button"
                  onClick={() => switchViewRole('sopir')}
                  className="min-h-[44px] px-3 sm:px-4 rounded-[10px] bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Truck className="w-4 h-4" aria-hidden="true" />
                  <span>Mode Sopir</span>
                </button>
              )}

              <button
                type="button"
                onClick={signOutUser}
                aria-label="Keluar dari akun"
                className="min-h-[44px] min-w-[44px] px-3 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pb-24 lg:pb-12 flex flex-col gap-6">
        {activeTab === 'ringkasan' && (
          <>
            <section
              aria-label="Metrik Utama Hari Ini"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 -mt-4 items-stretch"
            >
              <article className="h-full bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col justify-between gap-1">
                <span className="text-[13px] font-semibold text-[#41493E]">Terjual</span>
                <p className="font-headline text-[18px] sm:text-[20px] font-bold text-[#191D17] tabular-nums">
                  {kpi.sold} Sak
                </p>
              </article>

              <article className="h-full bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col justify-between gap-1">
                <span className="text-[13px] font-semibold text-[#41493E]">Seharusnya</span>
                <p className="font-headline text-[18px] sm:text-[20px] font-bold text-[#191D17] tabular-nums">
                  {formatRupiah(kpi.expected)}
                </p>
              </article>

              <article className="h-full bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col justify-between gap-1">
                <span className="text-[13px] font-semibold text-[#41493E]">
                  Setoran Masuk
                </span>
                <p className="font-headline text-[18px] sm:text-[20px] font-bold text-[#006D30] tabular-nums">
                  {formatRupiah(kpi.received)}
                </p>
              </article>

              <article
                className={`h-full rounded-[12px] p-4 shadow-sm flex flex-col justify-between gap-1 border ${
                  kpi.discrepancy < 0
                    ? 'bg-[#FFDAD6] border-[#BA1A1A] text-[#93000A]'
                    : kpi.discrepancy > 0
                      ? 'bg-[#FFDBCA] border-[#9B4500] text-[#331200]'
                      : 'bg-[#D8F5DE] border-[#006D30] text-[#00210A]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[13px] font-semibold">Total Selisih</span>
                  {kpi.discrepancy === 0 ? (
                    <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  )}
                </div>
                <p className="font-headline text-[18px] sm:text-[20px] font-bold tabular-nums">
                  {kpi.discrepancy > 0
                    ? `+${formatRupiah(kpi.discrepancy)}`
                    : formatRupiah(kpi.discrepancy)}
                </p>
              </article>
            </section>

            {!loadingData && stores.length === 0 && (
              <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-[18px] font-bold text-[#191D17]">
                    Belum Ada Data Toko
                  </h2>
                  <p className="text-[14px] text-[#41493E]">
                    Muat 4 toko mitra &amp; riwayat setoran awal sesuai contoh, atau tambahkan toko baru secara manual.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedDemo}
                    className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {seeding ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Database className="w-4 h-4" />
                    )}
                    <span>Muat Data Contoh</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddStoreModal}
                    className="min-h-[44px] px-4 rounded-[10px] border border-[#717A6D] bg-white text-[#191D17] text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#ECEFE6] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Toko</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <article className="lg:col-span-5 bg-white border border-[#C0C9BB] rounded-[12px] p-4 sm:p-5 shadow-sm flex flex-col gap-4">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-[16px] font-semibold text-[#191D17]">
                    Toko Terlancar (Bulan Ini)
                  </h2>
                  <span className="text-[12px] font-semibold text-[#41493E]">Sak</span>
                </header>

                {loadingData ? (
                  <div className="py-8 flex items-center justify-center text-[#41493E] text-[14px]">
                    Memuat peringkat toko...
                  </div>
                ) : topStores.length === 0 ? (
                  <div className="py-6 text-[14px] text-[#41493E]">
                    Belum ada penjualan tercatat bulan ini.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {topStores.map((store) => (
                      <div key={store.id} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] text-[#191D17] truncate">
                            {store.name}
                          </span>
                          <span className="text-[13px] font-semibold text-[#191D17] tabular-nums shrink-0">
                            {store.monthlySacks}
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-[#ECEFE6] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1B5E20] transition-all duration-300"
                            style={{ width: `${store.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>

              <section className="lg:col-span-7 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-headline text-[20px] font-bold text-[#191D17]">
                    Riwayat Kunjungan &amp; Setoran
                  </h2>
                  <div className="flex items-center gap-1 p-1 bg-[#ECEFE6] rounded-[10px]">
                    {(['semua', 'selisih', 'sesuai'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setVisitFilter(f)}
                        className={`min-h-[34px] px-3 rounded-[8px] text-[12px] font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          visitFilter === f
                            ? 'bg-white text-[#1B5E20] shadow-sm'
                            : 'text-[#41493E] hover:text-[#191D17]'
                        }`}
                      >
                        {f === 'semua' ? 'Semua' : f === 'selisih' ? 'Selisih' : 'Sesuai'}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingData ? (
                  <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-8 text-center text-[14px] text-[#41493E]">
                    Memuat riwayat setoran...
                  </div>
                ) : filteredVisits.length === 0 ? (
                  <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-6 text-center text-[14px] text-[#41493E]">
                    Tidak ada catatan kunjungan untuk filter ini.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {filteredVisits.map((visit) => {
                      const isShort = visit.discrepancyAmount < 0;
                      const isOver = visit.discrepancyAmount > 0;
                      return (
                        <motion.article
                          key={visit.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.16 }}
                          onClick={() => {
                            setSelectedVisit(visit);
                            setReconcileNote(visit.note || '');
                          }}
                          className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-3 hover:border-[#1B5E20] transition-colors cursor-pointer"
                        >
                          <header className="flex items-start justify-between gap-2">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <h3 className="font-headline text-[16px] font-semibold text-[#191D17] truncate">
                                {visit.storeName}
                              </h3>
                              <p className="text-[14px] text-[#41493E]">
                                Sopir: {visit.driverName} · {formatPaymentBreakdown(visit)}
                              </p>
                            </div>

                            {isShort ? (
                              <span
                                role="status"
                                className="inline-flex items-center shrink-0 px-3 py-1 rounded-full bg-[#FFDAD6] text-[#93000A] text-[13px] font-semibold tabular-nums"
                              >
                                SELISIH {formatShortRupiah(visit.discrepancyAmount)}
                              </span>
                            ) : isOver ? (
                              <span
                                role="status"
                                className="inline-flex items-center shrink-0 px-3 py-1 rounded-full bg-[#FFDBCA] text-[#331200] text-[13px] font-semibold tabular-nums"
                              >
                                LEBIH {formatShortRupiah(visit.discrepancyAmount)}
                              </span>
                            ) : (
                              <span
                                role="status"
                                className="inline-flex items-center shrink-0 px-3 py-1 rounded-full bg-[#D8F5DE] text-[#00210A] text-[13px] font-semibold"
                              >
                                SESUAI
                              </span>
                            )}
                          </header>

                          {visit.note && (
                            <p className="text-[13px] text-[#41493E] bg-[#F2F5EC] rounded-[8px] px-3 py-2">
                              Catatan: {visit.note}
                              {visit.reconciled ? ' (Selesai direkonsiliasi)' : ''}
                            </p>
                          )}

                          <footer className="flex items-center justify-between gap-2 pt-2 border-t border-[#C0C9BB]">
                            <span className="text-[13px] font-semibold text-[#191D17] tabular-nums">
                              {visit.totalSacksSold} Sak Terjual
                            </span>
                            <span className="text-[14px] text-[#41493E] tabular-nums">
                              Setor {formatRupiah(visit.receivedAmount)}
                            </span>
                          </footer>
                        </motion.article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {activeTab === 'toko' && (
          <section className="flex flex-col gap-4 pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#41493E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                  placeholder="Cari nama toko, area, atau pemilik..."
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-[10px] border border-[#717A6D] bg-white text-[14px] focus:border-[#1B5E20] focus:ring-1 focus:ring-[#1B5E20] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                {stores.length === 0 && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedDemo}
                    className="min-h-[44px] px-4 rounded-[10px] border border-[#1B5E20] text-[#1B5E20] bg-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#F2F5EC] cursor-pointer whitespace-nowrap"
                  >
                    <Database className="w-4 h-4" />
                    <span>Muat Data Contoh</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={openAddStoreModal}
                  className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:opacity-95 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Toko</span>
                </button>
              </div>
            </div>

            {filteredStores.length === 0 ? (
              <div className="bg-white border border-[#C0C9BB] rounded-[12px] p-8 text-center text-[14px] text-[#41493E]">
                Belum ada toko yang cocok. Klik &ldquo;Tambah Toko&rdquo; untuk mendaftarkan mitra baru.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredStores.map((store) => (
                  <article
                    key={store.id}
                    className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <h3 className="font-headline text-[17px] font-bold text-[#191D17]">
                          {store.name}
                        </h3>
                        <p className="text-[13px] text-[#41493E]">
                          {store.area} · PIC: {store.ownerName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditStoreModal(store)}
                        aria-label={`Ubah ${store.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-[8px] border border-[#C0C9BB] inline-flex items-center justify-center text-[#191D17] hover:bg-[#ECEFE6] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 bg-[#F2F5EC] rounded-[10px] p-3">
                      <div className="flex flex-col">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Stok Beras 10 kg
                        </span>
                        <span className="font-headline text-[18px] font-bold text-[#191D17] tabular-nums">
                          {store.stock10kg} Sak
                        </span>
                        <span className="text-[12px] text-[#41493E] tabular-nums">
                          {formatRupiah(store.price10kg)}/sak
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[12px] font-semibold text-[#41493E]">
                          Stok Beras 5 kg
                        </span>
                        <span className="font-headline text-[18px] font-bold text-[#191D17] tabular-nums">
                          {store.stock5kg} Sak
                        </span>
                        <span className="text-[12px] text-[#41493E] tabular-nums">
                          {formatRupiah(store.price5kg)}/sak
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#C0C9BB]">
                      <span className="text-[13px] text-[#41493E] tabular-nums">
                        Bulan ini: <strong className="text-[#191D17]">{store.monthlySacks} sak</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => onGoToDriverVisit(store.id)}
                        className="min-h-[40px] px-3 rounded-[8px] bg-[#C8E6C9] text-[#002203] text-[13px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Catat Kunjungan
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'laporan' && (
          <section className="flex flex-col gap-5 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#ECEFE6] rounded-[10px]">
                <button
                  type="button"
                  onClick={() => setReportRange('hari_ini')}
                  className={`min-h-[38px] px-4 rounded-[8px] text-[13px] font-semibold cursor-pointer ${
                    reportRange === 'hari_ini'
                      ? 'bg-white text-[#1B5E20] shadow-sm'
                      : 'text-[#41493E]'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setReportRange('semua')}
                  className={`min-h-[38px] px-4 rounded-[8px] text-[13px] font-semibold cursor-pointer ${
                    reportRange === 'semua'
                      ? 'bg-white text-[#1B5E20] shadow-sm'
                      : 'text-[#41493E]'
                  }`}
                >
                  Semua Riwayat
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={reportVisits.length === 0}
                className="min-h-[44px] px-4 rounded-[10px] bg-[#1B5E20] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Unduh CSV</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-1">
                <div className="flex items-center justify-between text-[#41493E]">
                  <span className="text-[13px] font-semibold">Setoran Tunai</span>
                  <Banknote className="w-4 h-4" />
                </div>
                <p className="font-headline text-[20px] font-bold text-[#191D17] tabular-nums">
                  {formatRupiah(reportSummary.tunai)}
                </p>
              </article>

              <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-1">
                <div className="flex items-center justify-between text-[#41493E]">
                  <span className="text-[13px] font-semibold">Setoran Transfer</span>
                  <Landmark className="w-4 h-4" />
                </div>
                <p className="font-headline text-[20px] font-bold text-[#191D17] tabular-nums">
                  {formatRupiah(reportSummary.transfer)}
                </p>
              </article>

              <article className="bg-white border border-[#C0C9BB] rounded-[12px] p-4 shadow-sm flex flex-col gap-1">
                <div className="flex items-center justify-between text-[#41493E]">
                  <span className="text-[13px] font-semibold">Selisih Belum Dikonfirmasi</span>
                  <AlertCircle className="w-4 h-4 text-[#BA1A1A]" />
                </div>
                <p className="font-headline text-[20px] font-bold text-[#BA1A1A] tabular-nums">
                  {reportSummary.openDiscrepancyCount} Kunjungan
                </p>
              </article>
            </div>

            <article className="bg-white border border-[#C0C9BB] rounded-[12px] overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F2F5EC] border-b border-[#C0C9BB] text-[12px] font-semibold text-[#41493E]">
                      <th className="py-3 px-4">Tanggal &amp; Toko</th>
                      <th className="py-3 px-4">Sopir</th>
                      <th className="py-3 px-4 text-right">Terjual</th>
                      <th className="py-3 px-4 text-right">Seharusnya</th>
                      <th className="py-3 px-4 text-right">Diterima</th>
                      <th className="py-3 px-4 text-right">Selisih</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEFE6] text-[13px]">
                    {reportVisits.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#41493E]">
                          Belum ada transaksi setoran pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      reportVisits.map((v) => (
                        <tr
                          key={v.id}
                          onClick={() => {
                            setSelectedVisit(v);
                            setReconcileNote(v.note || '');
                          }}
                          className="hover:bg-[#F8F9FA] cursor-pointer"
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#191D17]">{v.storeName}</div>
                            <div className="text-[12px] text-[#41493E]">{v.visitDate}</div>
                          </td>
                          <td className="py-3 px-4 text-[#41493E]">
                            {v.driverName} · {formatPaymentBreakdown(v)}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {v.totalSacksSold} sak
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {formatRupiah(v.expectedAmount)}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold tabular-nums">
                            {formatRupiah(v.receivedAmount)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-semibold tabular-nums ${
                              v.discrepancyAmount < 0
                                ? 'text-[#BA1A1A]'
                                : v.discrepancyAmount > 0
                                  ? 'text-[#9B4500]'
                                  : 'text-[#006D30]'
                            }`}
                          >
                            {v.discrepancyAmount > 0
                              ? `+${formatRupiah(v.discrepancyAmount)}`
                              : formatRupiah(v.discrepancyAmount)}
                          </td>
                          <td className="py-3 px-4">
                            {v.reconciled ? (
                              <span className="text-[#006D30] font-semibold">Selesai</span>
                            ) : v.discrepancyAmount !== 0 ? (
                              <span className="text-[#BA1A1A] font-semibold">Perlu Cek</span>
                            ) : (
                              <span className="text-[#006D30] font-semibold">Sesuai</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        )}
      </main>

      {/* Bottom Navigation Bar (3 Tabs on Mobile) */}
      <nav
        aria-label="Navigasi Utama"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[#C0C9BB] grid grid-cols-3"
      >
        <button
          type="button"
          onClick={() => setActiveTab('ringkasan')}
          aria-current={activeTab === 'ringkasan' ? 'page' : undefined}
          className={`min-h-[56px] py-2 flex flex-col items-center justify-center gap-1 cursor-pointer ${
            activeTab === 'ringkasan'
              ? 'text-[#1B5E20]'
              : 'text-[#41493E] hover:text-[#191D17]'
          }`}
        >
          <LayoutDashboard className="w-6 h-6" aria-hidden="true" />
          <span className="text-[12px] font-semibold">Ringkasan</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('toko')}
          aria-current={activeTab === 'toko' ? 'page' : undefined}
          className={`min-h-[56px] py-2 flex flex-col items-center justify-center gap-1 cursor-pointer ${
            activeTab === 'toko'
              ? 'text-[#1B5E20]'
              : 'text-[#41493E] hover:text-[#191D17]'
          }`}
        >
          <StoreIcon className="w-6 h-6" aria-hidden="true" />
          <span className="text-[12px] font-semibold">Daftar Toko</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('laporan')}
          aria-current={activeTab === 'laporan' ? 'page' : undefined}
          className={`min-h-[56px] py-2 flex flex-col items-center justify-center gap-1 cursor-pointer ${
            activeTab === 'laporan'
              ? 'text-[#1B5E20]'
              : 'text-[#41493E] hover:text-[#191D17]'
          }`}
        >
          <ReceiptText className="w-6 h-6" aria-hidden="true" />
          <span className="text-[12px] font-semibold">Laporan</span>
        </button>
      </nav>

      {/* Visit Detail & Reconciliation Modal */}
      {selectedVisit && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-white rounded-t-[20px] sm:rounded-[16px] p-5 shadow-xl flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-headline text-[18px] font-bold text-[#191D17]">
                  {selectedVisit.storeName}
                </h3>
                <p className="text-[13px] text-[#41493E]">
                  {selectedVisit.visitDate} · Sopir: {selectedVisit.driverName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVisit(null)}
                aria-label="Tutup detail"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-[#ECEFE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#F2F5EC] rounded-[10px] p-3 flex flex-col gap-1.5 text-[13px]">
              <div className="flex justify-between">
                <span>Beras 10 kg terjual</span>
                <span className="font-semibold tabular-nums">
                  {selectedVisit.sold10kg} sak ·{' '}
                  {formatRupiah(selectedVisit.sold10kg * selectedVisit.price10kg)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Beras 5 kg terjual</span>
                <span className="font-semibold tabular-nums">
                  {selectedVisit.sold5kg} sak ·{' '}
                  {formatRupiah(selectedVisit.sold5kg * selectedVisit.price5kg)}
                </span>
              </div>
              <div className="border-t border-[#C0C9BB] pt-1.5 flex justify-between font-semibold">
                <span>Total Seharusnya</span>
                <span className="tabular-nums">{formatRupiah(selectedVisit.expectedAmount)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Diterima ({selectedVisit.paymentMethod})</span>
                <span className="tabular-nums text-[#006D30]">
                  {formatRupiah(selectedVisit.receivedAmount)}
                </span>
              </div>
              {(() => {
                const { cash, transfer } = getPaymentBreakdown(selectedVisit);
                if (selectedVisit.paymentMethod !== 'Campuran' && !(cash > 0 && transfer > 0)) {
                  return null;
                }
                return (
                  <>
                    <div className="flex justify-between text-[12px] text-[#41493E]">
                      <span className="pl-3">· Tunai (dibawa sopir)</span>
                      <span className="tabular-nums">{formatRupiah(cash)}</span>
                    </div>
                    <div className="flex justify-between text-[12px] text-[#41493E]">
                      <span className="pl-3">· Transfer (rekening pemilik)</span>
                      <span className="tabular-nums">{formatRupiah(transfer)}</span>
                    </div>
                  </>
                );
              })()}
              <div className="flex justify-between font-bold">
                <span>Selisih</span>
                <span
                  className={`tabular-nums ${
                    selectedVisit.discrepancyAmount < 0
                      ? 'text-[#BA1A1A]'
                      : selectedVisit.discrepancyAmount > 0
                        ? 'text-[#9B4500]'
                        : 'text-[#006D30]'
                  }`}
                >
                  {formatRupiah(selectedVisit.discrepancyAmount)}
                </span>
              </div>
            </div>

            {!selectedVisit.reconciled && (
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">
                  Catatan Verifikasi Pemilik
                </span>
                <textarea
                  rows={2}
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  placeholder="Contoh: Selisih sudah dikonfirmasi ulang ke toko"
                  className="w-full px-3 py-2 rounded-[10px] border border-[#717A6D] text-[14px] focus:border-[#1B5E20] focus:outline-none"
                />
              </label>
            )}

            <div className="flex items-center gap-2">
              {!selectedVisit.reconciled && (
                <button
                  type="button"
                  disabled={reconcilingId === selectedVisit.id}
                  onClick={() => handleReconcileVisit(selectedVisit)}
                  className="flex-1 min-h-[46px] rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  {reconcilingId === selectedVisit.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>Tandai Selesai / Terkonfirmasi</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedVisit(null)}
                className="min-h-[46px] px-4 rounded-[10px] border border-[#717A6D] font-semibold text-[14px] hover:bg-[#ECEFE6] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Store Modal */}
      {storeModalOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveStore}
            className="w-full max-w-md bg-white rounded-t-[20px] sm:rounded-[16px] p-5 shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[18px] font-bold text-[#191D17]">
                {editingStore ? 'Ubah Data Toko' : 'Tambah Toko Mitra Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setStoreModalOpen(false)}
                aria-label="Tutup form toko"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-[#ECEFE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold text-[#191D17]">Nama Toko</span>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Contoh: Toko Sembako Berkah"
                className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[15px] focus:border-[#1B5E20] focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Area / Pasar</span>
                <input
                  type="text"
                  required
                  value={formArea}
                  onChange={(e) => setFormArea(e.target.value)}
                  placeholder="Pasar Baru"
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[14px] focus:border-[#1B5E20] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Nama Pemilik</span>
                <input
                  type="text"
                  required
                  value={formOwnerName}
                  onChange={(e) => setFormOwnerName(e.target.value)}
                  placeholder="Pemilik Toko"
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[14px] focus:border-[#1B5E20] focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Stok 10 kg (Sak)</span>
                <input
                  type="number"
                  min="0"
                  required
                  value={formStock10}
                  onChange={(e) => setFormStock10(e.target.value)}
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[15px] tabular-nums focus:border-[#1B5E20] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Harga 10 kg (Rp)</span>
                <input
                  type="number"
                  min="1000"
                  required
                  value={formPrice10}
                  onChange={(e) => setFormPrice10(e.target.value)}
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[15px] tabular-nums focus:border-[#1B5E20] focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Stok 5 kg (Sak)</span>
                <input
                  type="number"
                  min="0"
                  required
                  value={formStock5}
                  onChange={(e) => setFormStock5(e.target.value)}
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[15px] tabular-nums focus:border-[#1B5E20] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#191D17]">Harga 5 kg (Rp)</span>
                <input
                  type="number"
                  min="1000"
                  required
                  value={formPrice5}
                  onChange={(e) => setFormPrice5(e.target.value)}
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#717A6D] text-[15px] tabular-nums focus:border-[#1B5E20] focus:outline-none"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={savingStore}
                className="flex-1 min-h-[48px] rounded-[10px] bg-[#1B5E20] text-white font-semibold text-[15px] inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {savingStore && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editingStore ? 'Simpan Perubahan' : 'Simpan Toko'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStoreModalOpen(false)}
                className="min-h-[48px] px-4 rounded-[10px] border border-[#717A6D] font-semibold text-[14px] hover:bg-[#ECEFE6] cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
