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
        ownerName: 'Pemilik Berkah',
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
        ownerName: 'Pemilik Maju Jaya',
        stock10kg: 18,
        stock5kg: 16,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 142,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'siti',
        name: 'Warung Bu Siti',
        area: 'Jl. Melati Raya',
        ownerName: 'Ibu Siti (Contoh)',
        stock10kg: 12,
        stock5kg: 18,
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
        ownerName: 'Pemilik Sumber Rejeki',
        stock10kg: 11,
        stock5kg: 12,
        price10kg: 129000,
        price5kg: 65000,
        monthlySacks: 96,
        isActive: true,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Phase 1: stores must exist before visits can reference them
    // (the visits create rule uses exists()/get() against pre-batch state).
    const storeBatch = writeBatch(db);
    for (const store of stores) {
      storeBatch.set(doc(db, 'stores', store.id), store);
    }
    await storeBatch.commit();

    const visits = [
      {
        id: 'seed_visit_berkah',
        storeId: 'berkah',
        storeName: 'Toko Sembako Berkah',
        driverUid: actorUid,
        driverName: 'Sopir Utama',
        visitDate: today,
        initialStock10kg: 10,
        remainingStock10kg: 4,
        newStock10kg: 6,
        sold10kg: 6,
        price10kg: 129000,
        initialStock5kg: 12,
        remainingStock5kg: 4,
        newStock5kg: 8,
        sold5kg: 8,
        price5kg: 65000,
        totalSacksSold: 14,
        expectedAmount: 1294000,
        receivedAmount: 1250000,
        cashAmount: 1250000,
        transferAmount: 0,
        discrepancyAmount: -44000,
        status: 'SELISIH_KURANG',
        paymentMethod: 'Tunai',
        note: 'Selisih hitung kembalian / konfirmasi ulang ke toko',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed_visit_maju',
        storeId: 'maju',
        storeName: 'Toko Maju Jaya',
        driverUid: actorUid,
        driverName: 'Sopir Utama',
        visitDate: today,
        initialStock10kg: 18,
        remainingStock10kg: 8,
        newStock10kg: 10,
        sold10kg: 10,
        price10kg: 129000,
        initialStock5kg: 16,
        remainingStock5kg: 4,
        newStock5kg: 10,
        sold5kg: 12,
        price5kg: 65000,
        totalSacksSold: 22,
        expectedAmount: 2070000,
        receivedAmount: 2070000,
        cashAmount: 0,
        transferAmount: 2070000,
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
        driverName: 'Sopir Utama',
        visitDate: today,
        initialStock10kg: 12,
        remainingStock10kg: 4,
        newStock10kg: 4,
        sold10kg: 8,
        price10kg: 129000,
        initialStock5kg: 18,
        remainingStock5kg: 8,
        newStock5kg: 8,
        sold5kg: 10,
        price5kg: 65000,
        totalSacksSold: 18,
        expectedAmount: 1682000,
        receivedAmount: 1682000,
        cashAmount: 1682000,
        transferAmount: 0,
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
        driverName: 'Sopir Utama',
        visitDate: today,
        initialStock10kg: 11,
        remainingStock10kg: 6,
        newStock10kg: 6,
        sold10kg: 5,
        price10kg: 129000,
        initialStock5kg: 12,
        remainingStock5kg: 4,
        newStock5kg: 6,
        sold5kg: 8,
        price5kg: 65000,
        totalSacksSold: 13,
        expectedAmount: 1165000,
        receivedAmount: 1165000,
        cashAmount: 1165000,
        transferAmount: 0,
        discrepancyAmount: 0,
        status: 'SESUAI',
        paymentMethod: 'Tunai',
        note: '',
        reconciled: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Phase 2: visits create rule requires each visit's store to be updated in
    // the same batch (stock10kg/stock5kg = remaining + newStock, updatedAt = now).
    const visitBatch = writeBatch(db);
    for (const visit of visits) {
      const { id, ...payload } = visit;
      visitBatch.set(doc(db, 'visits', id), payload);
      visitBatch.update(doc(db, 'stores', visit.storeId), {
        stock10kg: visit.remainingStock10kg + visit.newStock10kg,
        stock5kg: visit.remainingStock5kg + visit.newStock5kg,
        updatedAt: serverTimestamp(),
      });
    }

    await visitBatch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stores/visits');
  }
}
