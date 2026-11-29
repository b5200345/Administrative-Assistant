import { useState, useEffect, useCallback, useRef } from 'react';
import { GoogleAuthProvider, signInWithPopup, type User as FirebaseUser } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../utils/firebase';
import { ROLES } from '../utils/constants';
import { hasPermission } from '../utils/helpers';

export const BOOTSTRAP_ADMIN_EMAILS = ['b5200345@gmail.com', 'kankp726@gmail.com'];

export const DEFAULT_USERS = [
  { id: 'u0', name: '系統製作者', email: 'b5200345@gmail.com', role: ROLES.CREATOR },
  { id: 'u1', name: '管理員', email: 'kankp726@gmail.com', role: ROLES.ADMIN },
  { id: 'u2', name: '店長', email: 'manager@idiving.tw', role: ROLES.STORE_MANAGER },
  { id: 'u3', name: '阿甘', email: 'agan@idiving.tw', role: ROLES.STAFF },
  { id: 'u4', name: '小幫手', email: 'helper@idiving.tw', role: ROLES.HELPER },
];

export type AuthErrorCode = 'unauthorized' | 'rules_permission_denied' | 'network_error' | 'unknown';

export interface AuthErrorInfo {
  code: AuthErrorCode;
  email?: string;
  title: string;
  message: string;
  guidance: string[];
  canRetry: boolean;
}

const buildPermissionDeniedError = (email: string): AuthErrorInfo => ({
  code: 'rules_permission_denied',
  email,
  title: '白名單權限校驗失敗（規則尚未開放或權限不足）',
  message: `帳號 (${email}) 無法讀取 authorizedUsers 授權白名單，Firestore 規則已攔截此次存取。`,
  guidance: [
    '請管理員確認 Firebase Console → Firestore Database → 規則，已發布最新包含 authorizedUsers 讀取規則的版本。',
    '規則發布後，請先由管理員帳號登入一次以自動同步所有授權人員名單。',
    '確認完成後，請直接點擊下方「重新驗證權限」按鈕重新檢查。',
  ],
  canRetry: true,
});

const buildUnauthorizedError = (email: string): AuthErrorInfo => ({
  code: 'unauthorized',
  email,
  title: '此帳號尚未獲得系統授權',
  message: `帳號 (${email}) 目前不在 iDiving 系統授權白名單中。`,
  guidance: [
    '請聯絡管理員進入「系統權限管理」新增您的 Google 帳號。',
    '若管理員剛剛已新增完成，請點擊下方「重新驗證權限」重新檢查，或切換其他已授權帳號登入。',
  ],
  canRetry: true,
});

const buildNetworkError = (email?: string): AuthErrorInfo => ({
  code: 'network_error',
  email,
  title: '無法連線至雲端驗證服務',
  message: '讀取授權名單時發生網路異常，暫時無法確認您的系統權限。',
  guidance: [
    '請確認裝置的網路連線正常後，點擊下方「重新驗證權限」。',
  ],
  canRetry: true,
});

const isPermissionDeniedErr = (err: any): boolean => {
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions');
};

const isNetworkErr = (err: any): boolean => {
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();
  return code === 'unavailable' || msg.includes('offline') || msg.includes('network');
};

export const useAuth = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isRechecking, setIsRechecking] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const [initialUsers, setInitialUsers] = useState<any[]>([]);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);

  const verificationSeqRef = useRef(0);

  const resetAuthState = useCallback(() => {
    setIsAuthenticated(false);
    setCurrentUser(null);
    setUserIsAdmin(false);
    setInitialUsers([]);
  }, []);

  const verifyFirebaseUser = useCallback(async (firebaseUser: FirebaseUser | null) => {
    const seq = ++verificationSeqRef.current;

    if (!isFirebaseConfigured || !auth || !db) {
      resetAuthState();
      setIsAuthLoading(false);
      return;
    }

    if (!firebaseUser || !firebaseUser.email) {
      resetAuthState();
      setIsAuthLoading(false);
      return;
    }

    const email = firebaseUser.email.trim().toLowerCase();
    const isBootstrapAdmin = BOOTSTRAP_ADMIN_EMAILS.includes(email);

    // 1. 先透過單筆 getDoc 校驗本人是否存在於 authorizedUsers 白名單
    if (!isBootstrapAdmin) {
      try {
        const authDocSnap = await getDoc(doc(db, 'authorizedUsers', email));
        if (seq !== verificationSeqRef.current) return;

        if (!authDocSnap.exists()) {
          try { await auth.signOut(); } catch (_) {}
          resetAuthState();
          setAuthError(buildUnauthorizedError(email));
          setIsAuthLoading(false);
          return;
        }
      } catch (err: any) {
        if (seq !== verificationSeqRef.current) return;
        console.warn('authorizedUsers check failed:', err?.code || err?.message);
        resetAuthState();
        if (isPermissionDeniedErr(err)) {
          setAuthError(buildPermissionDeniedError(email));
        } else if (isNetworkErr(err)) {
          setAuthError(buildNetworkError(email));
        } else {
          setAuthError({
            code: 'unknown',
            email,
            title: '授權驗證發生錯誤',
            message: err?.message || '讀取授權資料時發生未知錯誤。',
            guidance: ['請點擊下方「重新驗證權限」重試，或聯絡管理員檢查 Firestore 設定。'],
            canRetry: true,
          });
        }
        setIsAuthLoading(false);
        return;
      }
    }

    // 2. 載入 users 名單（若尚未初始化且為保底管理員則自動寫入預設名單與白名單索引）
    let loadedUsers: any[] = [];
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      if (seq !== verificationSeqRef.current) return;

      if (usersSnap.empty && isBootstrapAdmin) {
        const batch = writeBatch(db);
        DEFAULT_USERS.forEach((u) => {
          const normalized = u.email.trim().toLowerCase();
          batch.set(doc(db, 'users', u.id), { ...u, email: normalized });
          batch.set(doc(db, 'authorizedUsers', normalized), {
            email: normalized,
            roleId: u.role.id,
            name: u.name,
            userId: u.id,
          });
        });
        await batch.commit();
        loadedUsers = DEFAULT_USERS;
      } else {
        loadedUsers = usersSnap.docs.map((d) => d.data() as any);
      }
    } catch (err: any) {
      if (seq !== verificationSeqRef.current) return;
      console.warn('users collection read failed:', err?.code || err?.message);
      resetAuthState();
      if (isPermissionDeniedErr(err)) {
        setAuthError(buildPermissionDeniedError(email));
      } else if (isNetworkErr(err)) {
        setAuthError(buildNetworkError(email));
      } else {
        try { await auth.signOut(); } catch (_) {}
        setAuthError(buildUnauthorizedError(email));
      }
      setIsAuthLoading(false);
      return;
    }

    // 3. 比對使用者角色
    let resolvedUser = loadedUsers.find(
      (u) => (u.email || '').trim().toLowerCase() === email
    );

    if (!resolvedUser) {
      if (isBootstrapAdmin) {
        const bootstrapRole = email === 'b5200345@gmail.com' ? ROLES.CREATOR : ROLES.ADMIN;
        resolvedUser = {
          id: `u_${firebaseUser.uid}`,
          name: firebaseUser.displayName || (bootstrapRole === ROLES.CREATOR ? '系統製作者' : '管理員'),
          email,
          role: bootstrapRole,
        };
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'users', resolvedUser.id), resolvedUser);
          batch.set(doc(db, 'authorizedUsers', email), {
            email,
            roleId: bootstrapRole.id,
            name: resolvedUser.name,
            userId: resolvedUser.id,
          });
          await batch.commit();
          loadedUsers = [...loadedUsers, resolvedUser];
        } catch (syncErr: any) {
          console.warn('bootstrap admin sync notice:', syncErr?.message);
        }
      } else {
        try { await auth.signOut(); } catch (_) {}
        resetAuthState();
        setAuthError(buildUnauthorizedError(email));
        setIsAuthLoading(false);
        return;
      }
    }

    const isAdmin = isBootstrapAdmin || hasPermission(resolvedUser.role, ROLES.ADMIN);

    // 4. 管理員登入時自動同步 authorizedUsers 白名單索引與舊薪資 userEmail
    if (isAdmin && loadedUsers.length > 0) {
      try {
        const authSnap = await getDocs(collection(db, 'authorizedUsers'));
        const existingAuthMap = new Map<string, any>();
        authSnap.docs.forEach((d) => existingAuthMap.set(d.id.toLowerCase(), d.data()));

        const syncBatch = writeBatch(db);
        let hasChanges = false;
        loadedUsers.forEach((u) => {
          const uEmail = (u.email || '').trim().toLowerCase();
          if (!uEmail) return;
          const roleId = u.role?.id || ROLES.HELPER.id;
          const current = existingAuthMap.get(uEmail);
          if (!current || current.roleId !== roleId || current.name !== u.name) {
            syncBatch.set(doc(db, 'authorizedUsers', uEmail), {
              email: uEmail,
              roleId,
              name: u.name || '',
              userId: u.id || '',
            });
            hasChanges = true;
          }
        });
        if (hasChanges) {
          await syncBatch.commit();
        }

        const payrollSnap = await getDocs(collection(db, 'payrolls'));
        const userEmailById = new Map<string, string>();
        loadedUsers.forEach((u) => {
          if (u.id && u.email) {
            userEmailById.set(u.id, u.email.trim().toLowerCase());
          }
        });
        const payrollBatch = writeBatch(db);
        let hasPayrollUpdates = false;
        payrollSnap.docs.forEach((d) => {
          const data = d.data() as any;
          const mappedEmail = userEmailById.get(data.userId);
          if (mappedEmail && data.userEmail !== mappedEmail) {
            payrollBatch.update(doc(db, 'payrolls', d.id), { userEmail: mappedEmail });
            hasPayrollUpdates = true;
          }
        });
        if (hasPayrollUpdates) {
          await payrollBatch.commit();
        }
      } catch (syncErr: any) {
        console.warn('authorizedUsers / payroll sync notice:', syncErr?.message);
      }
    }

    if (seq !== verificationSeqRef.current) return;

    setAuthError(null);
    setInitialUsers(loadedUsers);
    setUserIsAdmin(isAdmin);
    setCurrentUser({ ...resolvedUser, roleLabel: resolvedUser.role?.label || '人員' });
    setIsAuthenticated(true);
    setIsAuthLoading(false);
  }, [resetAuthState]);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      setIsAuthLoading(false);
      return;
    }

    const unsubAuth = auth.onAuthStateChanged((firebaseUser) => {
      void verifyFirebaseUser(firebaseUser);
    });

    return () => {
      unsubAuth();
    };
  }, [verifyFirebaseUser]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  // 重新驗證目前帳號權限：若 Firebase Auth 仍在登入態則直接重新查表，否則引導重新登入並校驗
  const recheckAuth = useCallback(async () => {
    if (!isFirebaseConfigured || !auth) return;
    setIsRechecking(true);
    try {
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await verifyFirebaseUser(auth.currentUser);
      } else {
        const provider = new GoogleAuthProvider();
        if (authError?.email) {
          provider.setCustomParameters({ login_hint: authError.email });
        } else {
          provider.setCustomParameters({ prompt: 'select_account' });
        }
        const credential = await signInWithPopup(auth, provider);
        await verifyFirebaseUser(credential.user);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError({
          code: 'unknown',
          email: authError?.email,
          title: '重新驗證失敗',
          message: err?.message || '重新驗證時發生錯誤，請稍後再試。',
          guidance: ['請確認網路狀態或稍後再次點擊「重新驗證權限」。'],
          canRetry: true,
        });
      }
    } finally {
      setIsRechecking(false);
    }
  }, [authError?.email, verifyFirebaseUser]);

  // 切換其他 Google 帳號
  const switchAccount = useCallback(async () => {
    if (!isFirebaseConfigured || !auth) return;
    setIsRechecking(true);
    setAuthError(null);
    try {
      if (auth.currentUser) {
        await auth.signOut();
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      await verifyFirebaseUser(credential.user);
    } catch (err: any) {
      const code = err?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError({
          code: 'unknown',
          title: '切換帳號失敗',
          message: err?.message || '切換 Google 帳號時發生錯誤。',
          guidance: ['請允許彈出視窗後重試。'],
          canRetry: true,
        });
      }
    } finally {
      setIsRechecking(false);
    }
  }, [verifyFirebaseUser]);

  const logout = useCallback(async () => {
    try {
      if (auth) await auth.signOut();
    } catch (_) {}
    setAuthError(null);
    resetAuthState();
  }, [resetAuthState]);

  return {
    isAuthenticated,
    isAuthLoading,
    isRechecking,
    currentUser,
    setCurrentUser,
    userIsAdmin,
    initialUsers,
    authError,
    clearAuthError,
    recheckAuth,
    switchAccount,
    logout,
  };
};
