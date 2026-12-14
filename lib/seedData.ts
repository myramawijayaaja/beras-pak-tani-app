'use client';

import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { getTodayIsoDate } from './types';

export async function seedInitialWorkspaceData(actorUid: string): Promise<boolean> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'stores'), where('isActive', 'in', [true, false]), limit(1)),
    );
    if (!existingSnap.empty) {
      return false;
    }

    const today = getTodayIsoDate();
    const batch = writeBatch(db);
    const now = serverTimestamp();

    const stores = [
      {
        id: 'berkah',
        name: 'Toko Sembako Berkah',
        area: 'Pasar Baru Blok B',
        ownerName: 'Pak Hendra',
        stock10kg: 10,
        stock5kg: 12,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 112,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'maju',
        name: 'Toko Maju Jaya',
        area: 'Pasar Induk Timur',
        ownerName: 'Koh Rudi',
        stock10kg: 18,
        stock5kg: 14,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 148,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'siti',
        name: 'Warung Bu Siti',
        area: 'Jl. Melati Raya',
        ownerName: 'Ibu Siti Aminah',
        stock10kg: 8,
        stock5kg: 16,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 124,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rejeki',
        name: 'Toko Sumber Rejeki',
        area: 'Komplek Griya Asri',
        ownerName: 'Pak Slamet',
        stock10kg: 12,
        stock5kg: 10,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 96,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
    ];

    for (const store of stores) {
      batch.set(doc(db, 'stores', store.id), store);
    }

    const visits = [
      {
        id: 'seed_visit_berkah',
        storeId: 'berkah',
        storeName: 'Toko Sembako Berkah',
        driverUid: actorUid,
        driverName: 'Budi Santoso',
        visitDate: today,
        initialStock10kg: 14,
        remainingStock10kg: 4,
        newStock10kg: 6,
        sold10kg: 10,
        price10kg: 135000,
        initialStock5kg: 4,
        remainingStock5kg: 4,
        newStock5kg: 8,
        sold5kg: 0,
        price5kg: 65000,
        totalSacksSold: 10,
        expectedAmount: 1350000,
        receivedAmount: 1300000,
        discrepancyAmount: -50000,
        status: 'SELISIH_KURANG',
        paymentMethod: 'Tunai',
        note: 'Toko bayar sebagian tunai, sisa Rp 50.000 disusulkan kunjungan berikutnya',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed_visit_maju',
        storeId: 'maju',
        storeName: 'Toko Maju Jaya',
        driverUid: actorUid,
        driverName: 'Agus Pratama',
        visitDate: today,
        initialStock10kg: 23,
        remainingStock10kg: 8,
        newStock10kg: 10,
        sold10kg: 15,
        price10kg: 135000,
        initialStock5kg: 6,
        remainingStock5kg: 6,
        newStock5kg: 8,
        sold5kg: 0,
        price5kg: 65000,
        totalSacksSold: 15,
        expectedAmount: 2025000,
        receivedAmount: 2025000,
        discrepancyAmount: 0,
        status: 'SESUAI',
        paymentMethod: 'Transfer',
        note: '',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed_visit_siti',
        storeId: 'siti',
        storeName: 'Warung Bu Siti',
        driverUid: actorUid,
        driverName: 'Dedi Kurniawan',
        visitDate: today,
        initialStock10kg: 16,
        remainingStock10kg: 4,
        newStock10kg: 4,
        sold10kg: 12,
        price10kg: 135000,
        initialStock5kg: 8,
        remainingStock5kg: 8,
        newStock5kg: 8,
        sold5kg: 0,
        price5kg: 65000,
        totalSacksSold: 12,
        expectedAmount: 1620000,
        receivedAmount: 1620000,
        discrepancyAmount: 0,
        status: 'SESUAI',
        paymentMethod: 'Tunai',
        note: '',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed_visit_rejeki',
        storeId: 'rejeki',
        storeName: 'Toko Sumber Rejeki',
        driverUid: actorUid,
        driverName: 'Budi Santoso',
        visitDate: today,
        initialStock10kg: 14,
        remainingStock10kg: 6,
        newStock10kg: 6,
        sold10kg: 8,
        price10kg: 135000,
        initialStock5kg: 5,
        remainingStock5kg: 5,
        newStock5kg: 5,
        sold5kg: 0,
        price5kg: 65000,
        totalSacksSold: 8,
        expectedAmount: 1080000,
        receivedAmount: 1080000,
        discrepancyAmount: 0,
        status: 'SESUAI',
        paymentMethod: 'Tunai',
        note: '',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    for (const visit of visits) {
      const { id, ...payload } = visit;
      batch.set(doc(db, 'visits', id), payload);
    }

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stores/visits');
  }
}
