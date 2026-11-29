import React, { useState, useMemo, useEffect } from 'react';
import { Store, AlertCircle, FileText } from 'lucide-react';
import { generateId, formatCurrency } from './utils/helpers';
import { TABS, ROLES } from './utils/constants';
import { collection, doc, setDoc, deleteDoc, updateDoc, writeBatch, onSnapshot, getDocs } from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from './utils/firebase';

import { Sidebar } from './components/Sidebar';
import { StatCard, AlertModal } from './components/Shared';
import { POS } from './components/POS';
import { ExpensesManager } from './components/ExpensesManager';
import { BankImport } from './components/BankImport';
import { Reconciliation } from './components/Reconciliation';
import { Reports } from './components/Reports';
import { Payroll } from './components/Payroll';
import { AdminPage } from './components/AdminPage';
import { Login } from './components/Login';

const App = () => {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [activeTab, setActiveTab] = useState(TABS.DASHBOARD);
    const [expensesSubTab, setExpensesSubTab] = useState('list');
    const [expensesType, setExpensesType] = useState('reimbursement');
    const [expensesPrefill, setExpensesPrefill] = useState<any>(null);
    const [currentUser, setCurrentUser] = useState<any>(null); 
    
    const [transactions, setTransactions] = useState<any[]>([]);
    const [bankRecords, setBankRecords] = useState<any[]>([]);
    const [users, setUsers] = useState<any[]>([]);
    const [payrolls, setPayrolls] = useState<any[]>([]);
    const [isDataLoaded, setIsDataLoaded] = useState(false);
    const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string } | null>(null);

    useEffect(() => {
        if (!isFirebaseConfigured || !auth || !db) {
            setIsDataLoaded(true);
            return;
        }

        // 監聽 Firebase Auth 登入狀態
        let unsubTx: () => void = () => {};
        let unsubBank: () => void = () => {};
        let unsubUsers: () => void = () => {};
        let unsubPayroll: () => void = () => {};

        const unsubAuth = auth.onAuthStateChanged(async (firebaseUser) => {
            if (firebaseUser && firebaseUser.email) {
                const email = firebaseUser.email.toLowerCase();
                const fallbackUsers = [
                    { id: 'u0', name: '系統製作者', email: 'b5200345@gmail.com', role: ROLES.CREATOR },
                    { id: 'u1', name: '管理員', email: 'admin@idiving.tw', role: ROLES.ADMIN },
                    { id: 'u2', name: '店長', email: 'manager@idiving.tw', role: ROLES.STORE_MANAGER },
                    { id: 'u3', name: '阿甘', email: 'agan@idiving.tw', role: ROLES.STAFF },
                    { id: 'u4', name: '小幫手', email: 'helper@idiving.tw', role: ROLES.HELPER },
                ];
                
                const allUsers = users.length > 0 ? users : fallbackUsers;
                const user = allUsers.find(u => u.email.toLowerCase() === email) || {
                    id: firebaseUser.uid,
                    name: firebaseUser.displayName || email.split('@')[0],
                    email: email,
                    role: ROLES.ADMIN,
                    roleLabel: '管理員'
                };

                setCurrentUser({ ...user, roleLabel: user.role.label || '管理員' });
                setIsAuthenticated(true);

                // 認證通過後掛載監聽器
                try {
                    const usersSnap = await getDocs(collection(db, 'users'));
                    if (usersSnap.empty) {
                        const batch = writeBatch(db);
                        fallbackUsers.forEach(u => batch.set(doc(db, 'users', u.id), u));
                        await batch.commit();
                    }
                } catch (err: any) {
                    console.warn('init users notice:', err.message);
                }

                unsubTx = onSnapshot(
                    collection(db, 'transactions'), 
                    (snap) => setTransactions(snap.docs.map(d => d.data() as any)),
                    (err) => console.warn('transactions listener:', err.message)
                );
                unsubBank = onSnapshot(
                    collection(db, 'bankRecords'), 
                    (snap) => setBankRecords(snap.docs.map(d => d.data() as any)),
                    (err) => console.warn('bankRecords listener:', err.message)
                );
                unsubUsers = onSnapshot(
                    collection(db, 'users'), 
                    (snap) => setUsers(snap.docs.map(d => d.data() as any)),
                    (err) => console.warn('users listener:', err.message)
                );
                unsubPayroll = onSnapshot(
                    collection(db, 'payrolls'), 
                    (snap) => setPayrolls(snap.docs.map(d => d.data() as any)),
                    (err) => console.warn('payrolls listener:', err.message)
                );

                setIsDataLoaded(true);
            } else {
                setIsAuthenticated(false);
                setCurrentUser(null);
                setIsDataLoaded(true);
                unsubTx();
                unsubBank();
                unsubUsers();
                unsubPayroll();
            }
        });

        return () => {
            unsubAuth();
            unsubTx();
            unsubBank();
            unsubUsers();
            unsubPayroll();
        };
    }, []);

    const handleLogin = async (email: string) => {
      const fallbackUsers = [
        { id: 'u0', name: '系統製作者', email: 'b5200345@gmail.com', role: ROLES.CREATOR },
        { id: 'u1', name: '管理員', email: 'admin@idiving.tw', role: ROLES.ADMIN },
        { id: 'u2', name: '店長', email: 'manager@idiving.tw', role: ROLES.STORE_MANAGER },
        { id: 'u3', name: '阿甘', email: 'agan@idiving.tw', role: ROLES.STAFF },
        { id: 'u4', name: '小幫手', email: 'helper@idiving.tw', role: ROLES.HELPER },
      ];
      
      const allUsers = users.length > 0 ? users : fallbackUsers;
      const user = allUsers.find(u => u.email.toLowerCase() === email.toLowerCase());
      if (user) {
        setCurrentUser({ ...user, roleLabel: user.role.label || '管理員' });
        setIsAuthenticated(true);
      } else {
        setAlertModal({ isOpen: true, message: `登入失敗：帳號 (${email}) 不在系統授權名單中，請聯絡管理員。` });
      }
    };

    const handleLogout = async () => {
      try {
        if (auth) await auth.signOut();
      } catch (e) {}
      setIsAuthenticated(false);
      setCurrentUser(null);
      setActiveTab(TABS.DASHBOARD);
    };

    const handleAddTransaction = async (newTx: any) => {
        if (Array.isArray(newTx)) {
            const batch = writeBatch(db);
            newTx.forEach(tx => batch.set(doc(db, 'transactions', tx.id), tx));
            await batch.commit();
        } else {
            await setDoc(doc(db, 'transactions', newTx.id), newTx);
        }
    }; 
    const handleDeleteTransaction = async (id: any) => {
        await deleteDoc(doc(db, 'transactions', id));
    };
    
    const handleQuickCreateTransaction = async (
      bankRecord: any,
      overrides?: { location?: string; category?: string; customer?: string; description?: string }
    ) => {
      let normalizedDate = bankRecord.date;
      try {
        const d = new Date(bankRecord.date);
        if (!isNaN(d.getTime())) normalizedDate = d.toISOString().split('T')[0];
      } catch (e) {}
      const actor = currentUser ? (currentUser.role?.id === 'creator' ? '結帳人員' : currentUser.name) : '系統補登';
      const newTx = {
        id: generateId(),
        date: normalizedDate,
        type: bankRecord.amount > 0 ? 'income' : 'expense',
        category: overrides?.category || bankRecord.suggestedCategory || (bankRecord.amount > 0 ? '銷售' : '雜項支出'),
        amount: Math.abs(bankRecord.amount),
        method: 'transfer',
        payoutMethod: bankRecord.amount < 0 ? 'transfer' : undefined,
        customer: overrides?.customer || (bankRecord.amount > 0 ? '銀行入帳客戶' : '銀行扣款對象'),
        beneficiary: bankRecord.amount < 0 ? (overrides?.customer || '銀行自動扣款') : undefined,
        status: 'completed',
        reconciled: true,
        matchedBankIds: [bankRecord.id],
        reconciledAt: new Date().toISOString(),
        createdBy: actor,
        location: overrides?.location || 'qiangang',
        description: overrides?.description || `[銀行] ${bankRecord.description}`,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'transactions', newTx.id), newTx);
      batch.update(doc(db, 'bankRecords', bankRecord.id), {
        matchedTransactionId: newTx.id,
        matchedTransactionIds: [newTx.id],
        reconciledAt: new Date().toISOString(),
      });
      await batch.commit();
      setAlertModal({ isOpen: true, message: '已補登帳務並完成銀行勾稽！' });
    };

    const handleBatchQuickCreateTransactions = async (records: any[], location: string = 'qiangang') => {
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();
      const actor = currentUser ? (currentUser.role?.id === 'creator' ? '結帳人員' : currentUser.name) : '系統自動補登';
      records.forEach(bankRecord => {
        let normalizedDate = bankRecord.date;
        try {
          const d = new Date(bankRecord.date);
          if (!isNaN(d.getTime())) normalizedDate = d.toISOString().split('T')[0];
        } catch (e) {}
        const newTx = {
          id: generateId(),
          date: normalizedDate,
          type: bankRecord.amount > 0 ? 'income' : 'expense',
          category: bankRecord.suggestedCategory || (bankRecord.amount > 0 ? '銷售' : '雜項支出'),
          amount: Math.abs(bankRecord.amount),
          method: 'transfer',
          payoutMethod: bankRecord.amount < 0 ? 'transfer' : undefined,
          customer: '待確認',
          beneficiary: bankRecord.amount < 0 ? '待確認' : undefined,
          status: 'completed',
          reconciled: true,
          matchedBankIds: [bankRecord.id],
          reconciledAt: nowIso,
          createdBy: actor,
          location,
          description: `[銀行] ${bankRecord.description}`,
        };
        batch.set(doc(db, 'transactions', newTx.id), newTx);
        batch.update(doc(db, 'bankRecords', bankRecord.id), {
          matchedTransactionId: newTx.id,
          matchedTransactionIds: [newTx.id],
          reconciledAt: nowIso,
        });
      });
      await batch.commit();
      setAlertModal({ isOpen: true, message: `已成功批次補登並勾稽 ${records.length} 筆紀錄！` });
    };

    const handleBatchDisburse = async (ids: any[], last5: string, disburseDate?: string) => {
        const now = disburseDate ? new Date(disburseDate).toISOString() : new Date().toISOString();
        const batch = writeBatch(db);
        ids.forEach(id => {
            const t = transactions.find(tx => tx.id === id);
            if (t) {
                const isCash = t.payoutMethod === 'cash';
                const updateData: any = {
                    // 現金／零用金撥款不經由銀行帳戶，撥款後直接結案以免卡在銀行待勾稽清單
                    status: isCash ? 'completed' : 'pending_reconciliation',
                    reconciled: isCash ? true : false,
                    disbursementDate: now,
                };
                if (isCash) {
                    updateData.reconciledAt = now;
                    updateData.reconcileNote = '現金撥款結案';
                } else {
                    updateData.outgoingAccountLast5 = last5 || '';
                }
                batch.update(doc(db, 'transactions', id), updateData);
            }
        });
        await batch.commit();
    };

    const handleExecuteReconcile = async (params: {
      systemIds: string[];
      bankIds: string[];
      feeAdjustment?: {
        amount: number;
        category: string;
        description: string;
        location?: string;
        date?: string;
      } | null;
    }) => {
        const { systemIds, bankIds, feeAdjustment } = params;
        if (systemIds.length === 0 || bankIds.length === 0) return;

        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        const allTxIds = [...systemIds];
        const actor = currentUser ? (currentUser.role?.id === 'creator' ? '結帳人員' : currentUser.name) : '對帳人員';

        if (feeAdjustment && feeAdjustment.amount !== 0) {
            const adjId = generateId();
            allTxIds.push(adjId);
            const adjTx = {
                id: adjId,
                date: feeAdjustment.date || nowIso,
                type: feeAdjustment.amount > 0 ? 'expense' : 'income',
                category: feeAdjustment.category || '金流手續費',
                amount: Math.abs(feeAdjustment.amount),
                method: 'transfer',
                payoutMethod: feeAdjustment.amount > 0 ? 'transfer' : undefined,
                customer: feeAdjustment.amount < 0 ? '銀行差異調整' : undefined,
                beneficiary: feeAdjustment.amount > 0 ? '銀行匯費／手續費' : undefined,
                status: 'completed',
                reconciled: true,
                matchedBankIds: bankIds,
                reconciledAt: nowIso,
                createdBy: actor,
                location: feeAdjustment.location || 'qiangang',
                description: feeAdjustment.description,
            };
            batch.set(doc(db, 'transactions', adjId), adjTx);
        }

        systemIds.forEach(sId => {
            batch.update(doc(db, 'transactions', sId), {
                reconciled: true,
                status: 'completed',
                matchedBankIds: bankIds,
                reconciledAt: nowIso,
            });
        });

        bankIds.forEach(bId => {
            batch.update(doc(db, 'bankRecords', bId), {
                matchedTransactionId: allTxIds[0],
                matchedTransactionIds: allTxIds,
                reconciledAt: nowIso,
            });
        });

        await batch.commit();
    };

    const handleBatchAutoReconcile = async (pairs: { systemId: string; bankId: string }[]) => {
        if (!pairs || pairs.length === 0) return;
        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();

        pairs.forEach(({ systemId, bankId }) => {
            batch.update(doc(db, 'transactions', systemId), {
                reconciled: true,
                status: 'completed',
                matchedBankIds: [bankId],
                reconciledAt: nowIso,
            });
            batch.update(doc(db, 'bankRecords', bankId), {
                matchedTransactionId: systemId,
                matchedTransactionIds: [systemId],
                reconciledAt: nowIso,
            });
        });

        await batch.commit();
        setAlertModal({ isOpen: true, message: `智慧自動勾稽已完成！共成功配對 ${pairs.length} 組帳務與銀行明細。` });
    };

    const handleLinePayReconcile = async (params: {
      posIds: string[];
      bankRecordId: string;
      feeDelta: number;
      actualBankAmount: number;
      grossPosAmount: number;
      date: string;
      location: string;
    }) => {
        const { posIds, bankRecordId, feeDelta, actualBankAmount, grossPosAmount, date, location } = params;
        if (posIds.length === 0 || !bankRecordId) return;

        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        const allTxIds = [...posIds];
        const actor = currentUser ? (currentUser.role?.id === 'creator' ? '結帳人員' : currentUser.name) : '對帳人員';

        // POS 在結帳時已預扣 fee(2.2%) + businessTax(5%)；此處僅在「預期實收淨額 ≠ 銀行實收金額」時補記尾差調整，避免手續費被重複扣除
        if (feeDelta !== 0) {
            const adjId = generateId();
            allTxIds.push(adjId);
            const adjTx = {
                id: adjId,
                date: date || nowIso,
                type: feeDelta > 0 ? 'expense' : 'income',
                category: feeDelta > 0 ? '金流手續費' : '特殊',
                amount: Math.abs(feeDelta),
                method: 'transfer',
                payoutMethod: feeDelta > 0 ? 'transfer' : undefined,
                beneficiary: feeDelta > 0 ? 'Line Pay 手續費尾差調整' : undefined,
                customer: feeDelta < 0 ? 'Line Pay 撥款溢收尾差' : undefined,
                status: 'completed',
                reconciled: true,
                matchedBankIds: [bankRecordId],
                reconciledAt: nowIso,
                createdBy: actor,
                location: location || 'qiangang',
                description: `[Line Pay 對帳尾差] POS總額 ${grossPosAmount} / 銀行實收 ${actualBankAmount}`,
            };
            batch.set(doc(db, 'transactions', adjId), adjTx);
        }

        posIds.forEach(pId => {
            batch.update(doc(db, 'transactions', pId), {
                reconciled: true,
                status: 'completed',
                matchedBankIds: [bankRecordId],
                reconciledAt: nowIso,
            });
        });

        batch.update(doc(db, 'bankRecords', bankRecordId), {
            matchedTransactionId: allTxIds[0],
            matchedTransactionIds: allTxIds,
            reconciledAt: nowIso,
        });

        await batch.commit();
        setAlertModal({
            isOpen: true,
            message:
              feeDelta !== 0
                ? `已完成 ${posIds.length} 筆 Line Pay 對帳，並同步登錄 $${Math.abs(feeDelta)} 尾差調整。`
                : `已完成 ${posIds.length} 筆 Line Pay 對帳，銀行實收與系統預估淨額完全相符！`,
        });
    };

    const handleUnreconcile = async (tx: any) => {
        const linkedBankIds: string[] = Array.isArray(tx.matchedBankIds) && tx.matchedBankIds.length > 0
          ? tx.matchedBankIds
          : bankRecords.filter(b => b.matchedTransactionId === tx.id || b.matchedTransactionIds?.includes(tx.id)).map(b => b.id);

        const batch = writeBatch(db);

        // 找出這批銀行明細共關聯了哪些系統交易，並全部退回待勾稽狀態，避免半殘配對
        const relatedTxIds = new Set<string>([tx.id]);
        linkedBankIds.forEach(bId => {
            const bRec = bankRecords.find(b => b.id === bId);
            if (bRec?.matchedTransactionId) relatedTxIds.add(bRec.matchedTransactionId);
            if (Array.isArray(bRec?.matchedTransactionIds)) {
                bRec.matchedTransactionIds.forEach((id: string) => relatedTxIds.add(id));
            }
        });

        relatedTxIds.forEach(id => {
            const target = transactions.find(t => t.id === id);
            if (!target) return;
            batch.update(doc(db, 'transactions', id), {
                reconciled: false,
                status: target.type === 'expense' ? 'pending_reconciliation' : (target.method === 'cash' ? 'completed' : 'pending_reconciliation'),
                matchedBankIds: [],
                reconciledAt: null,
            });
        });

        linkedBankIds.forEach(bId => {
            batch.update(doc(db, 'bankRecords', bId), {
                matchedTransactionId: null,
                matchedTransactionIds: [],
                reconciledAt: null,
            });
        });

        await batch.commit();
        setAlertModal({
            isOpen: true,
            message:
              relatedTxIds.size > 1
                ? `已將關聯群組（${relatedTxIds.size} 筆帳務與 ${linkedBankIds.length} 筆銀行明細）退回待勾稽狀態。`
                : '已取消該筆勾稽紀錄，系統帳務與銀行明細均已退回待勾稽列表。',
        });
    };

    const handleDeleteBankRecord = async (bankRecordId: string) => {
        try {
            await deleteDoc(doc(db, 'bankRecords', bankRecordId));
            setAlertModal({ isOpen: true, message: '已刪除該筆未勾稽銀行明細。' });
        } catch (err: any) {
            setAlertModal({
                isOpen: true,
                message: '無法刪除銀行明細（依系統安全規則，僅管理員帳號可刪除已匯入的銀行流水）。',
            });
        }
    };

    const handleUpdateBankRecordCategory = async (bankRecordId: string, newCategory: string) => {
        await updateDoc(doc(db, 'bankRecords', bankRecordId), { suggestedCategory: newCategory });
    };

    const handleImportBankRecords = async (recs: any[]) => {
        const batch = writeBatch(db);
        recs.forEach(r => batch.set(doc(db, 'bankRecords', r.id), r));
        await batch.commit();
        setActiveTab(TABS.BANK);
    };
    
    const handleUpdateRole = async (userId: string, newRole: any) => {
        await updateDoc(doc(db, 'users', userId), { role: newRole });
        if (currentUser.email === users.find(u => u.id === userId)?.email) {
             setCurrentUser(prev => ({...prev, role: newRole, roleLabel: newRole.label}));
        }
    };

    const handleDeleteUser = async (userId: string) => {
        await deleteDoc(doc(db, 'users', userId));
    };

    const handleUpdatePayroll = async (payrollData: any) => {
        await setDoc(doc(db, 'payrolls', payrollData.id), payrollData);
    };

    const handleVoidInvoice = async (invoiceNumber: string, reason: string) => {
        const matching = transactions.filter((t) => t.invoiceNumber === invoiceNumber);
        if (matching.length === 0) return;
        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        const actor = currentUser ? (currentUser.role.id === 'creator' ? '結帳人員' : currentUser.name) : '系統';
        matching.forEach((t) => {
            batch.update(doc(db, 'transactions', t.id), {
                invoiceStatus: 'voided',
                invoiceVoidReason: reason || '作廢重開／退換貨',
                invoiceVoidedAt: nowIso,
                invoiceVoidedBy: actor,
            });
        });
        await batch.commit();
    };

    const handleUpdateInvoiceStatus = async (invoiceNumber: string, status: string, extra?: Record<string, any>) => {
        const matching = transactions.filter((t) => t.invoiceNumber === invoiceNumber);
        if (matching.length === 0) return;
        const batch = writeBatch(db);
        matching.forEach((t) => {
            batch.update(doc(db, 'transactions', t.id), {
                invoiceStatus: status,
                ...(extra || {}),
            });
        });
        await batch.commit();
    };

    const stats = useMemo(() => {
        const today = new Date().toISOString().split('T')[0];
        const income = transactions.filter(t => t.type === 'income' && t.date.startsWith(today)).reduce((a, b) => a + b.amount, 0);
        return {
          todaySales: income,
          pendingReconcile: transactions.filter(t => !t.reconciled && t.status === 'pending_reconciliation').length,
          pendingExpense: transactions.filter(t => t.type === 'expense' && t.status === 'pending_approval').length,
        };
    }, [transactions]);

    if (!isFirebaseConfigured) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-lg w-full bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-700">
              <AlertCircle size={20} className="shrink-0" />
              <h1 className="text-base font-bold text-slate-900">尚未設定 Firebase 環境變數</h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              為確保程式碼可安全上傳至 GitHub，所有 Firebase API 金鑰已移出程式碼。請於部署環境的 Secrets 或本機 <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.local</code> 中設定以下環境變數（詳見 <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.example</code>）：
            </p>
            <ul className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <li>VITE_FIREBASE_API_KEY</li>
              <li>VITE_FIREBASE_AUTH_DOMAIN</li>
              <li>VITE_FIREBASE_PROJECT_ID</li>
              <li>VITE_FIREBASE_STORAGE_BUCKET</li>
              <li>VITE_FIREBASE_MESSAGING_SENDER_ID</li>
              <li>VITE_FIREBASE_APP_ID</li>
            </ul>
          </div>
        </div>
      );
    }

    if (!isDataLoaded) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
          <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-4"></div>
          <div className="text-slate-500 font-bold tracking-widest">載入資料庫中...</div>
        </div>
      );
    }

    const handleNavigateToExpenses = (transaction: any) => {
        setActiveTab(TABS.EXPENSES);
        setExpensesSubTab('form');
        setExpensesType('reimbursement');
        setExpensesPrefill({
            amount: transaction.amount,
            description: `[退款] ${transaction.description || transaction.item || ''}`,
            beneficiary: transaction.customer || transaction.beneficiary || '',
        });
    };

    if (!isAuthenticated) {
      return (
        <>
          <Login onLogin={handleLogin} />
          {alertModal && <AlertModal isOpen={alertModal.isOpen} message={alertModal.message} onClose={() => setAlertModal(null)} />}
        </>
      );
    }

    const TAB_TITLES: Record<string, string> = {
      [TABS.DASHBOARD]: '總覽儀表板',
      [TABS.POS]: '櫃台結帳',
      [TABS.EXPENSES]: '費用管理中心',
      [TABS.BANK_IMPORT]: '銀行匯入',
      [TABS.BANK]: '銀行與勾稽',
      [TABS.REPORTS]: '財務報表',
      [TABS.PAYROLL]: '員工薪資',
      [TABS.ADMIN_PAGE]: '系統權限管理',
    };

    return (
        <div className="flex h-screen bg-slate-100/70 font-sans text-slate-900">
            <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} currentUser={currentUser} onLogout={handleLogout} />
            <main className="flex-1 ml-16 lg:ml-64 p-3 lg:p-4 h-screen overflow-hidden flex flex-col">
                <header className="mb-2.5 flex justify-between items-center shrink-0 bg-white px-4 py-2 rounded-lg border border-slate-200">
                    <div className="flex items-center gap-2 text-xs overflow-hidden whitespace-nowrap">
                        <span className="font-semibold text-slate-500">iDiving 行政財務系統</span>
                        <span className="text-slate-300" aria-hidden="true">/</span>
                        <h1 className="text-sm font-bold text-slate-800 truncate">{TAB_TITLES[activeTab] || '工作區'}</h1>
                        <span className="hidden md:inline text-slate-300" aria-hidden="true">·</span>
                        <span className="hidden md:inline text-slate-400">前港 · 龍洞</span>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 shrink-0 whitespace-nowrap">
                        <span>營業日</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-700">
                            {new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' })}
                        </span>
                    </div>
                </header>
                <div className="flex-1 overflow-y-auto min-h-0">
                    {activeTab === TABS.DASHBOARD && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <StatCard title="今日營收" value={formatCurrency(stats.todaySales)} icon={Store} color="bg-blue-500" />
                                <StatCard title="待勾稽帳款" value={`${stats.pendingReconcile} 筆`} subtext="含匯款與支出" icon={AlertCircle} color="bg-amber-500" />
                                <StatCard title="待審核支出" value={`${stats.pendingExpense} 筆`} icon={FileText} color="bg-purple-500" />
                            </div>
                        </div>
                    )}
                    {activeTab === TABS.POS && <POS onAddTransaction={handleAddTransaction} onVoidInvoice={handleVoidInvoice} onUpdateInvoiceStatus={handleUpdateInvoiceStatus} currentUser={currentUser} />}
                    {activeTab === TABS.EXPENSES && <ExpensesManager transactions={transactions} onAddTransaction={handleAddTransaction} onBatchDisburse={handleBatchDisburse} onDelete={handleDeleteTransaction} currentUser={currentUser} activeSubTab={expensesSubTab} onSubTabChange={setExpensesSubTab} activeType={expensesType} onTypeChange={setExpensesType} prefillData={expensesPrefill} />}
                    {activeTab === TABS.BANK_IMPORT && <BankImport onImport={handleImportBankRecords} existingBankRecords={bankRecords} currentUser={currentUser} />}
                    {activeTab === TABS.BANK && (
                      <Reconciliation
                        transactions={transactions}
                        bankRecords={bankRecords}
                        onExecuteReconcile={handleExecuteReconcile}
                        onLinePayReconcile={handleLinePayReconcile}
                        onAutoReconcileBatch={handleBatchAutoReconcile}
                        onUnreconcile={handleUnreconcile}
                        onAddBankRecord={handleQuickCreateTransaction}
                        onBatchAddBankRecords={handleBatchQuickCreateTransactions}
                        onDeleteBankRecord={handleDeleteBankRecord}
                        onUpdateBankRecordCategory={handleUpdateBankRecordCategory}
                        currentUser={currentUser}
                      />
                    )}
                    {activeTab === TABS.REPORTS && (
                      <Reports
                        transactions={transactions}
                        bankRecords={bankRecords}
                        payrolls={payrolls}
                        currentUser={currentUser}
                        onAddTransaction={handleAddTransaction}
                        onNavigateToExpenses={handleNavigateToExpenses}
                        onVoidInvoice={handleVoidInvoice}
                        onGoToReconcile={() => setActiveTab(TABS.BANK)}
                      />
                    )}
                    {activeTab === TABS.PAYROLL && <Payroll users={users} payrolls={payrolls} onUpdatePayroll={handleUpdatePayroll} currentUser={currentUser} />}
                    {activeTab === TABS.ADMIN_PAGE && (
                      <AdminPage 
                        users={users} 
                        transactions={transactions}
                        onUpdateRole={handleUpdateRole} 
                        onDeleteUser={handleDeleteUser}
                        onAddUser={async (newUser: any) => { await setDoc(doc(db, 'users', newUser.id), newUser); }} 
                        currentUser={currentUser} 
                      />
                    )}
                </div>
            </main>
            {alertModal && <AlertModal isOpen={alertModal.isOpen} message={alertModal.message} onClose={() => setAlertModal(null)} />}
        </div>
    );
};

export default App;
