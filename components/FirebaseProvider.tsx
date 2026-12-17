'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestoreErrors';
import { OWNER_BOOTSTRAP_EMAIL, UserProfile, UserRole } from '@/lib/types';
import { seedInitialWorkspaceData } from '@/lib/seedData';

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  authError: string | null;
  isSigningIn: boolean;
  signInWithGoogle: (preferredName?: string, preferredView?: UserRole) => Promise<void>;
  signOutUser: () => Promise<void>;
  switchViewRole: (nextRole: UserRole) => Promise<void>;
  updateDisplayName: (nextName: string) => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const pendingPrefsRef = useRef<{ name?: string; view?: UserRole } | null>(null);
  const inFlightProfileRef = useRef<Promise<void> | null>(null);

  const ensureUserProfile = useCallback(
    async (firebaseUser: User, preferredName?: string, preferredView?: UserRole) => {
      if (inFlightProfileRef.current) {
        await inFlightProfileRef.current;
        return;
      }

      const task = (async () => {
        const userPath = `users/${firebaseUser.uid}`;
        const userRef = doc(db, 'users', firebaseUser.uid);
        const isBootstrapOwner =
          firebaseUser.email?.toLowerCase() === OWNER_BOOTSTRAP_EMAIL &&
          firebaseUser.emailVerified;

        const effectiveName = preferredName ?? pendingPrefsRef.current?.name;
        const effectiveView = preferredView ?? pendingPrefsRef.current?.view;
        pendingPrefsRef.current = null;

        let createdOwnerProfile = false;
        try {
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const existing = snap.data() as UserProfile;
            if (
              existing.role === 'pemilik' &&
              effectiveView &&
              existing.activeViewRole !== effectiveView
            ) {
              await updateDoc(userRef, {
                activeViewRole: effectiveView,
                updatedAt: serverTimestamp(),
              });
              setProfile({ ...existing, activeViewRole: effectiveView });
            } else {
              setProfile(existing);
            }
          } else {
            const role: UserRole = isBootstrapOwner ? 'pemilik' : 'sopir';
            const activeViewRole: UserRole =
              isBootstrapOwner && effectiveView ? effectiveView : role;
            const cleanName = (
              effectiveName?.trim() ||
              firebaseUser.displayName?.trim() ||
              firebaseUser.email?.split('@')[0] ||
              'Pengguna'
            ).slice(0, 100);

            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              displayName: cleanName,
              email: (firebaseUser.email || '').slice(0, 150),
              role,
              activeViewRole,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };

            try {
              await setDoc(userRef, newProfile);
              setProfile(newProfile);
              createdOwnerProfile = role === 'pemilik';
            } catch (writeError) {
              const code = (writeError as { code?: string })?.code;
              const message = writeError instanceof Error ? writeError.message : '';
              if (
                code === 'permission-denied' ||
                message.includes('Missing or insufficient permissions')
              ) {
                setAuthError('Akun belum terdaftar. Hubungi pemilik.');
                await signOut(auth);
                setUser(null);
                setProfile(null);
                return;
              }
              throw writeError;
            }
          }
        } catch (error) {
          const code = (error as { code?: string })?.code;
          const message = error instanceof Error ? error.message : '';
          if (
            code === 'permission-denied' ||
            message.includes('Missing or insufficient permissions')
          ) {
            setAuthError('Akun belum terdaftar. Hubungi pemilik.');
            await signOut(auth);
            setUser(null);
            setProfile(null);
            return;
          }
          handleFirestoreError(error, OperationType.WRITE, userPath);
        }

        if (createdOwnerProfile) {
          await seedInitialWorkspaceData(firebaseUser.uid);
        }
      })();

      inFlightProfileRef.current = task;
      try {
        await task;
      } finally {
        inFlightProfileRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        setProfileLoading(false);
        return;
      }

      setProfileLoading(true);
      try {
        await ensureUserProfile(firebaseUser);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [ensureUserProfile]);

  const signInWithGoogle = useCallback(
    async (preferredName?: string, preferredView?: UserRole) => {
      setIsSigningIn(true);
      setAuthError(null);
      pendingPrefsRef.current = { name: preferredName, view: preferredView };
      try {
        const result = await signInWithPopup(auth, googleProvider);
        if (result.user) {
          setProfileLoading(true);
          await ensureUserProfile(result.user, preferredName, preferredView);
        }
      } catch (error) {
        pendingPrefsRef.current = null;
        const code = (error as { code?: string })?.code;
        if (code === 'auth/popup-closed-by-user') {
          setAuthError('Proses masuk dibatalkan. Silakan coba lagi.');
        } else if (code === 'auth/popup-blocked') {
          setAuthError('Popup diblokir browser. Izinkan popup untuk masuk dengan Google.');
        } else {
          setAuthError(
            error instanceof Error ? error.message : 'Gagal masuk ke sistem.',
          );
        }
      } finally {
        setProfileLoading(false);
        setIsSigningIn(false);
      }
    },
    [ensureUserProfile],
  );

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
    setProfile(null);
  }, []);

  const switchViewRole = useCallback(
    async (nextRole: UserRole) => {
      if (!user || !profile || profile.role !== 'pemilik') return;
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          activeViewRole: nextRole,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, activeViewRole: nextRole } : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    [user, profile],
  );

  const updateDisplayName = useCallback(
    async (nextName: string) => {
      if (!user || !profile) return;
      const trimmed = nextName.trim().slice(0, 100);
      if (!trimmed) return;
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: trimmed,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, displayName: trimmed } : prev));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    [user, profile],
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        authReady,
        profileLoading,
        authError,
        isSigningIn,
        signInWithGoogle,
        signOutUser,
        switchViewRole,
        updateDisplayName,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
