import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'beras-pak-tani-rules-test';
const OWNER_UID = 'owner_1';
const OWNER_EMAIL = 'myramawijaya@gmail.com';
const DRIVER_UID = 'sopir_1';
const DRIVER_EMAIL = 'sopir1@example.com';
const OTHER_DRIVER_UID = 'sopir_2';
const OTHER_DRIVER_EMAIL = 'sopir2@example.com';
const STORE_ID = 'berkah';

let testEnv: RulesTestEnvironment;

function ownerCtx() {
  return testEnv.authenticatedContext(OWNER_UID, {
    email: OWNER_EMAIL,
    email_verified: true,
  });
}

function driverCtx(uid = DRIVER_UID, email = DRIVER_EMAIL) {
  return testEnv.authenticatedContext(uid, {
    email,
    email_verified: true,
  });
}

async function seedBaseData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = serverTimestamp();

    await setDoc(doc(db, 'users', OWNER_UID), {
      uid: OWNER_UID,
      displayName: 'Pemilik',
      email: OWNER_EMAIL,
      role: 'pemilik',
      activeViewRole: 'pemilik',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'allowedDrivers', DRIVER_EMAIL), {
      email: DRIVER_EMAIL,
      addedBy: OWNER_UID,
      createdAt: now,
    });

    await setDoc(doc(db, 'users', DRIVER_UID), {
      uid: DRIVER_UID,
      displayName: 'Budi Sopir',
      email: DRIVER_EMAIL,
      role: 'sopir',
      activeViewRole: 'sopir',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'stores', STORE_ID), {
      id: STORE_ID,
      name: 'Toko Sembako Berkah',
      area: 'Pasar Baru Blok B',
      ownerName: 'Pak Hendra',
      stock10kg: 10,
      stock5kg: 12,
      price10kg: 129000,
      price5kg: 65000,
      monthlySacks: 100,
      isActive: true,
      createdBy: OWNER_UID,
      createdAt: now,
      updatedAt: now,
    });
  });
}

function buildValidVisitPayload(overrides: Record<string, unknown> = {}) {
  const now = serverTimestamp();
  return {
    storeId: STORE_ID,
    storeName: 'Toko Sembako Berkah',
    driverUid: DRIVER_UID,
    driverName: 'Budi Sopir',
    visitDate: '2026-12-16',
    initialStock10kg: 10,
    remainingStock10kg: 6,
    newStock10kg: 4,
    sold10kg: 4,
    price10kg: 129000,
    initialStock5kg: 12,
    remainingStock5kg: 8,
    newStock5kg: 4,
    sold5kg: 4,
    price5kg: 65000,
    totalSacksSold: 8,
    expectedAmount: 776000,
    receivedAmount: 776000,
    discrepancyAmount: 0,
    status: 'SESUAI',
    paymentMethod: 'Tunai',
    note: '',
    reconciled: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Firestore Security Rules - Beras Pak Tani', () => {
  before(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedBaseData();
  });

  it('01. kunjungan valid diterima', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_valid_1',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'visits', 'visit_valid_1'), buildValidVisitPayload());
    await assertSucceeds(batch.commit());
  });

  it('02. selisih tanpa catatan ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_no_note',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_no_note'),
      buildValidVisitPayload({
        receivedAmount: 700000,
        discrepancyAmount: -76000,
        status: 'SELISIH_KURANG',
        note: '',
      }),
    );
    await assertFails(batch.commit());
  });

  it('03. sisa fisik > stok awal ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 15,
      stock5kg: 12,
      monthlySacks: 104,
      lastVisitId: 'visit_over_stock',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_over_stock'),
      buildValidVisitPayload({
        remainingStock10kg: 11,
        sold10kg: -1,
        totalSacksSold: 3,
        expectedAmount: 131000,
        receivedAmount: 131000,
      }),
    );
    await assertFails(batch.commit());
  });

  it('04. nilai negatif ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 5,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_negative',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_negative'),
      buildValidVisitPayload({
        newStock10kg: -1,
      }),
    );
    await assertFails(batch.commit());
  });

  it('05. harga kunjungan != harga toko ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_wrong_price',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_wrong_price'),
      buildValidVisitPayload({
        price10kg: 100000,
        expectedAmount: 660000,
        receivedAmount: 660000,
      }),
    );
    await assertFails(batch.commit());
  });

  it('06. stok awal != stok toko ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 19,
      stock5kg: 12,
      monthlySacks: 109,
      lastVisitId: 'visit_wrong_initial',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_wrong_initial'),
      buildValidVisitPayload({
        initialStock10kg: 20,
        remainingStock10kg: 15,
        sold10kg: 5,
        totalSacksSold: 9,
        expectedAmount: 905000,
        receivedAmount: 905000,
      }),
    );
    await assertFails(batch.commit());
  });

  it('07. status tidak sesuai tanda selisih ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_wrong_status',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_wrong_status'),
      buildValidVisitPayload({
        receivedAmount: 700000,
        discrepancyAmount: -76000,
        status: 'SELISIH_LEBIH',
        note: 'Salah status',
      }),
    );
    await assertFails(batch.commit());
  });

  it('08. sopir mengubah harga toko ditolak', async () => {
    const db = driverCtx().firestore();
    await assertFails(
      updateDoc(doc(db, 'stores', STORE_ID), {
        price10kg: 1000,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('09. sopir membaca kunjungan sopir lain ditolak', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'visits', 'visit_other_driver'),
        buildValidVisitPayload({
          driverUid: OTHER_DRIVER_UID,
          driverName: 'Sopir Lain',
        }),
      );
    });

    const db = driverCtx().firestore();
    await assertFails(getDoc(doc(db, 'visits', 'visit_other_driver')));
    await assertFails(getDocs(collection(db, 'visits')));
  });

  it('10. ubah kunjungan reconciled ditolak', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'visits', 'visit_reconciled'),
        buildValidVisitPayload({
          reconciled: true,
        }),
      );
    });

    const ownerDb = ownerCtx().firestore();
    await assertFails(
      updateDoc(doc(ownerDb, 'visits', 'visit_reconciled'), {
        note: 'Ubah setelah reconciled',
        updatedAt: serverTimestamp(),
      }),
    );

    const driverDb = driverCtx().firestore();
    await assertFails(
      updateDoc(doc(driverDb, 'visits', 'visit_reconciled'), {
        reconciled: false,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('11. email yang tidak ada di allowedDrivers mendaftar sebagai sopir ditolak', async () => {
    const outsiderDb = driverCtx('outsider_uid', 'outsider@example.com').firestore();
    const now = serverTimestamp();
    await assertFails(
      setDoc(doc(outsiderDb, 'users', 'outsider_uid'), {
        uid: 'outsider_uid',
        displayName: 'Orang Luar',
        email: 'outsider@example.com',
        role: 'sopir',
        activeViewRole: 'sopir',
        createdAt: now,
        updatedAt: now,
      }),
    );
  });

  it('12. hapus kunjungan dan hapus toko ditolak', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'visits', 'visit_to_delete'), buildValidVisitPayload());
    });

    const ownerDb = ownerCtx().firestore();
    await assertFails(deleteDoc(doc(ownerDb, 'visits', 'visit_to_delete')));
    await assertFails(deleteDoc(doc(ownerDb, 'stores', STORE_ID)));
  });

  it('13. sopir mengubah stok atau monthlySacks toko di luar kunjungan ditolak', async () => {
    const db = driverCtx().firestore();
    await assertFails(
      updateDoc(doc(db, 'stores', STORE_ID), {
        stock10kg: 99,
        monthlySacks: 999,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('14. (ekstra) sopir terdaftar di allowedDrivers (case-insensitive) dapat mendaftar', async () => {
    const ownerDb = ownerCtx().firestore();
    await assertSucceeds(
      setDoc(doc(ownerDb, 'allowedDrivers', OTHER_DRIVER_EMAIL), {
        email: OTHER_DRIVER_EMAIL,
        createdAt: serverTimestamp(),
      }),
    );

    const allowedDriverDb = driverCtx(OTHER_DRIVER_UID, 'Sopir2@Example.com').firestore();
    const now = serverTimestamp();
    await assertSucceeds(
      setDoc(doc(allowedDriverDb, 'users', OTHER_DRIVER_UID), {
        uid: OTHER_DRIVER_UID,
        displayName: 'Sopir Dua',
        email: 'Sopir2@Example.com',
        role: 'sopir',
        activeViewRole: 'sopir',
        createdAt: now,
        updatedAt: now,
      }),
    );
  });

  it('15. (ekstra) kunjungan ke toko tidak aktif (isActive == false) ditolak', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'stores', STORE_ID), { isActive: false });
    });

    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_inactive_store',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'visits', 'visit_inactive_store'), buildValidVisitPayload());
    await assertFails(batch.commit());
  });

  it('16. kunjungan dengan pembayaran campuran (Tunai + Transfer) diterima', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_mixed_valid',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_mixed_valid'),
      buildValidVisitPayload({
        paymentMethod: 'Campuran',
        cashAmount: 300000,
        transferAmount: 476000,
      }),
    );
    await assertSucceeds(batch.commit());
  });

  it('17. nominal cashAmount negatif ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_mixed_negative',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_mixed_negative'),
      buildValidVisitPayload({
        paymentMethod: 'Campuran',
        cashAmount: -1,
        transferAmount: 776001,
      }),
    );
    await assertFails(batch.commit());
  });

  it('18. nominal transferAmount bukan integer ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_mixed_string',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_mixed_string'),
      buildValidVisitPayload({
        paymentMethod: 'Campuran',
        cashAmount: 300000,
        transferAmount: '476000',
      }),
    );
    await assertFails(batch.commit());
  });

  it('19. cashAmount + transferAmount tidak sama dengan receivedAmount ditolak', async () => {
    const db = driverCtx().firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', STORE_ID), {
      stock10kg: 10,
      stock5kg: 12,
      monthlySacks: 108,
      lastVisitId: 'visit_mixed_mismatch',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'visits', 'visit_mixed_mismatch'),
      buildValidVisitPayload({
        paymentMethod: 'Campuran',
        cashAmount: 300000,
        transferAmount: 400000,
      }),
    );
    await assertFails(batch.commit());
  });
});
