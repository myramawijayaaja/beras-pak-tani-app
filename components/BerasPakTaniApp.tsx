'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Loader2, Wheat } from 'lucide-react';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestoreErrors';
import { useFirebase } from '@/components/FirebaseProvider';
import { LoginScreen } from '@/components/LoginScreen';
import { OwnerDashboard } from '@/components/OwnerDashboard';
import { DriverVisitFlow } from '@/components/DriverVisitFlow';
import { StoreItem, VisitRecord } from '@/lib/types';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function BerasPakTaniApp() {
  const { user, profile, authReady, profileLoading, switchViewRole } = useFirebase();

  const [stores, setStores] = useState<StoreItem[]>([]);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [preselectedStoreId, setPreselectedStoreId] = useState<string | undefined>(
    undefined,
  );

  const uid = user?.uid;
  const userRole = profile?.role;

  const fetchWorkspaceData = useCallback(async () => {
    if (!uid || !userRole) return;
    setLoadingData(true);
    try {
      const storesQuery = query(
        collection(db, 'stores'),
        where('isActive', '==', true),
        limit(50),
      );
      const storesSnap = await getDocs(storesQuery);
      const loadedStores: StoreItem[] = storesSnap.docs.map((d) => ({
        ...(d.data() as Omit<StoreItem, 'id'>),
        id: d.id,
      }));
      loadedStores.sort((a, b) => a.name.localeCompare(b.name));
      setStores(loadedStores);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'stores');
    }

    try {
      const visitsQuery =
        userRole === 'pemilik'
          ? query(collection(db, 'visits'), limit(50))
          : query(
              collection(db, 'visits'),
              where('driverUid', '==', uid),
              limit(50),
            );
      const visitsSnap = await getDocs(visitsQuery);
      const loadedVisits: VisitRecord[] = visitsSnap.docs.map((d) => ({
        ...(d.data() as Omit<VisitRecord, 'id'>),
        id: d.id,
      }));
      loadedVisits.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      setVisits(loadedVisits);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'visits');
    } finally {
      setLoadingData(false);
    }
  }, [uid, userRole]);

  useEffect(() => {
    if (!authReady || !uid || !userRole) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void fetchWorkspaceData();
      }
    });
    return () => {
      active = false;
    };
  }, [authReady, uid, userRole, fetchWorkspaceData]);

  const handleGoToDriverVisit = useCallback(
    async (storeId?: string) => {
      setPreselectedStoreId(storeId);
      if (profile?.role === 'pemilik' && profile.activeViewRole !== 'sopir') {
        await switchViewRole('sopir');
      }
    },
    [profile, switchViewRole],
  );

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center gap-4 p-4">
        <div className="w-14 h-14 rounded-[16px] bg-[#1B5E20] text-white flex items-center justify-center shadow-sm">
          <Wheat className="w-8 h-8" />
        </div>
        <div className="flex items-center gap-2 text-[#41493E] text-[15px] font-medium">
          <Loader2 className="w-4 h-4 animate-spin text-[#1B5E20]" />
          <span>Memuat Beras Pak Tani...</span>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return <LoginScreen />;
  }

  const effectiveView =
    profile.role === 'pemilik' ? profile.activeViewRole : 'sopir';

  if (effectiveView === 'pemilik') {
    return (
      <OwnerDashboard
        stores={stores}
        visits={visits}
        loadingData={loadingData}
        onRefresh={fetchWorkspaceData}
        onGoToDriverVisit={handleGoToDriverVisit}
      />
    );
  }

  return (
    <DriverVisitFlow
      key={preselectedStoreId || 'default'}
      stores={stores}
      visits={visits}
      initialStoreId={preselectedStoreId}
      onRefresh={fetchWorkspaceData}
    />
  );
}
