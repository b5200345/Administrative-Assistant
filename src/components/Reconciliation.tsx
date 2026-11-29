import React, { useState, useMemo, useEffect } from 'react';
import {
  Smartphone,
  Zap,
  CheckCircle2,
  Link as LinkIcon,
  ArrowRightLeft,
  FilePlus,
  AlertCircle,
  ArrowUpDown,
  Search,
  Trash2,
  Undo2,
  X,
  Check,
  Building2,
} from 'lucide-react';
import { formatDate, formatCurrency } from '../utils/helpers';
import { BANK_ACCOUNTS, LOCATIONS, INCOME_CATEGORIES, EXPENSE_CATEGORIES } from '../utils/constants';

const normalizeDateDay = (dateStr?: string) => {
  if (!dateStr) return '';
  return dateStr.replace(/\//g, '-').slice(0, 10);
};

const getDayDiff = (d1?: string, d2?: string) => {
  const s1 = normalizeDateDay(d1);
  const s2 = normalizeDateDay(d2);
  if (!s1 || !s2) return 999;
  const t1 = Date.parse(`${s1}T12:00:00Z`);
  const t2 = Date.parse(`${s2}T12:00:00Z`);
  if (isNaN(t1) || isNaN(t2)) return 999;
  return Math.round(Math.abs(t1 - t2) / (1000 * 60 * 60 * 24));
};

interface SmartMatchCandidate {
  id: string;
  system: any;
  bank: any;
  daysDiff: number;
  hasLast5Match: boolean;
  score: number;
  reason: string;
}

export const Reconciliation = ({
  transactions,
  bankRecords,
  onExecuteReconcile,
  onLinePayReconcile,
  onAutoReconcileBatch,
  onUnreconcile,
  onAddBankRecord,
  onBatchAddBankRecords,
  onDeleteBankRecord,
  onUpdateBankRecordCategory,
  currentUser,
}: any) => {
  const [tab, setTab] = useState<'pending' | 'linepay' | 'matched'>('pending');

  const [selectedSystemIds, setSelectedSystemIds] = useState<string[]>([]);
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);
  const [lastSelectedSystemIndex, setLastSelectedSystemIndex] = useState<number | null>(null);
  const [lastSelectedBankIndex, setLastSelectedBankIndex] = useState<number | null>(null);

  // 一般對帳篩選條件
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [filterLocation, setFilterLocation] = useState<string>('');
  const [filterBankAccount, setFilterBankAccount] = useState<string>('');
  const [filterMonth, setFilterMonth] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [systemSortOrder, setSystemSortOrder] = useState<'asc' | 'desc'>('desc');
  const [bankSortOrder, setBankSortOrder] = useState<'asc' | 'desc'>('desc');

  // Line Pay 篩選與勾選
  const [linePayDateFilter, setLinePayDateFilter] = useState('');
  const [selectedPosLpIds, setSelectedPosLpIds] = useState<string[]>([]);
  const [selectedBankLpId, setSelectedBankLpId] = useState<string | null>(null);

  // 已完成紀錄搜尋與篩選
  const [matchedSearch, setMatchedSearch] = useState('');
  const [matchedMonth, setMatchedMonth] = useState('');

  // Modal 狀態
  const [confirmModal, setConfirmModal] = useState<{ isOpen: boolean; message: string; onConfirm: () => void } | null>(
    null
  );
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string } | null>(null);

  // 智慧自動勾稽預覽 Modal
  const [autoMatchModal, setAutoMatchModal] = useState<{
    candidates: SmartMatchCandidate[];
    checkedIds: string[];
  } | null>(null);

  // 差額平帳確認 Modal
  const [diffMatchModal, setDiffMatchModal] = useState<{
    systemItems: any[];
    bankItems: any[];
    systemSignedTotal: number;
    bankSignedTotal: number;
    feeAdjustmentAmount: number;
    recordFeeAsExpense: boolean;
  } | null>(null);

  // 單筆補登 Modal
  const [quickAddModal, setQuickAddModal] = useState<{
    bankRecord: any;
    location: string;
    category: string;
    customer: string;
    description: string;
  } | null>(null);

  // 批次補登分店選擇 Modal
  const [batchAddModal, setBatchAddModal] = useState<{
    bankItems: any[];
    location: string;
  } | null>(null);

  const isAdminUser =
    currentUser?.role?.id === 'admin' ||
    currentUser?.role?.id === 'creator' ||
    currentUser?.email?.toLowerCase() === 'b5200345@gmail.com' ||
    currentUser?.email?.toLowerCase() === 'admin@idiving.tw';

  // 未勾稽的公司系統帳務（排除現金與 Line Pay 專用分頁項目）
  const baseUnmatchedSystem = useMemo(
    () =>
      transactions.filter(
        (t: any) =>
          !t.reconciled &&
          t.status === 'pending_reconciliation' &&
          t.method !== 'cash' &&
          t.method !== 'line_pay' &&
          t.payoutMethod !== 'cash'
      ),
    [transactions]
  );

  // 未勾稽的銀行明細（排除 Line Pay 撥款專用分頁項目）
  const baseUnmatchedBank = useMemo(
    () => bankRecords.filter((r: any) => !r.matchedTransactionId && r.suggestedCategory !== 'Line Pay 撥款'),
    [bankRecords]
  );

  // 全域統計摘要（不受列表篩選隱藏）
  const globalSummary = useMemo(() => {
    const sysIn = baseUnmatchedSystem.filter((t: any) => t.type === 'income');
    const sysOut = baseUnmatchedSystem.filter((t: any) => t.type === 'expense');
    const bankIn = baseUnmatchedBank.filter((b: any) => b.amount > 0);
    const bankOut = baseUnmatchedBank.filter((b: any) => b.amount < 0);
    return {
      sysIncomeCount: sysIn.length,
      sysIncomeTotal: sysIn.reduce((s: number, t: any) => s + (t.amount || 0), 0),
      sysExpenseCount: sysOut.length,
      sysExpenseTotal: sysOut.reduce((s: number, t: any) => s + (t.amount || 0), 0),
      bankInCount: bankIn.length,
      bankInTotal: bankIn.reduce((s: number, b: any) => s + (b.amount || 0), 0),
      bankOutCount: bankOut.length,
      bankOutTotal: bankOut.reduce((s: number, b: any) => s + Math.abs(b.amount || 0), 0),
    };
  }, [baseUnmatchedSystem, baseUnmatchedBank]);

  const unmatchedSystem = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseUnmatchedSystem
      .filter((t: any) => {
        if (filterType === 'income' && t.type !== 'income') return false;
        if (filterType === 'expense' && t.type !== 'expense') return false;
        if (filterLocation && (t.location || 'qiangang') !== filterLocation) return false;
        const refDate = normalizeDateDay(t.disbursementDate || t.date);
        if (filterMonth && !refDate.startsWith(filterMonth)) return false;
        if (q) {
          const hay = [
            t.category,
            t.beneficiary,
            t.customer,
            t.applicant,
            t.description,
            t.note,
            t.remittanceLast5,
            t.outgoingAccountLast5,
            String(t.amount),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a: any, b: any) => {
        const dateA = new Date(a.disbursementDate || a.date).getTime();
        const dateB = new Date(b.disbursementDate || b.date).getTime();
        return systemSortOrder === 'desc' ? dateB - dateA : dateA - dateB;
      });
  }, [baseUnmatchedSystem, filterType, filterLocation, filterMonth, searchQuery, systemSortOrder]);

  const unmatchedBank = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseUnmatchedBank
      .filter((r: any) => {
        if (filterType === 'income' && r.amount <= 0) return false;
        if (filterType === 'expense' && r.amount >= 0) return false;
        if (filterBankAccount && r.source !== filterBankAccount) return false;
        const refDate = normalizeDateDay(r.date);
        if (filterMonth && !refDate.startsWith(filterMonth)) return false;
        if (q) {
          const bankName = BANK_ACCOUNTS.find((a) => a.id === r.source)?.name || '';
          const hay = [r.description, r.suggestedCategory, r.accountInfo, r.accountLast5, bankName, String(Math.abs(r.amount))]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a: any, b: any) => {
        const dateA = new Date(normalizeDateDay(a.date)).getTime();
        const dateB = new Date(normalizeDateDay(b.date)).getTime();
        return bankSortOrder === 'desc' ? dateB - dateA : dateA - dateB;
      });
  }, [baseUnmatchedBank, filterType, filterBankAccount, filterMonth, searchQuery, bankSortOrder]);

  // 清除已不存在待勾稽清單的勾選 ID
  useEffect(() => {
    const sysSet = new Set(baseUnmatchedSystem.map((t: any) => t.id));
    setSelectedSystemIds((prev) => prev.filter((id) => sysSet.has(id)));
    const bankSet = new Set(baseUnmatchedBank.map((b: any) => b.id));
    setSelectedBankIds((prev) => prev.filter((id) => bankSet.has(id)));
  }, [baseUnmatchedSystem, baseUnmatchedBank]);

  // Line Pay 清單
  const unmatchedPosLinePay = useMemo(
    () =>
      transactions
        .filter(
          (t: any) =>
            !t.reconciled &&
            t.method === 'line_pay' &&
            (!linePayDateFilter || normalizeDateDay(t.date).startsWith(linePayDateFilter))
        )
        .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [transactions, linePayDateFilter]
  );

  const unmatchedBankLinePay = useMemo(
    () =>
      bankRecords
        .filter((r: any) => !r.matchedTransactionId && r.suggestedCategory === 'Line Pay 撥款')
        .sort((a: any, b: any) => new Date(normalizeDateDay(b.date)).getTime() - new Date(normalizeDateDay(a.date)).getTime()),
    [bankRecords]
  );

  // 已完成紀錄（含多對多銀行明細對應）
  const matchedHistory = useMemo(() => {
    const q = matchedSearch.trim().toLowerCase();
    return transactions
      .filter((t: any) => t.reconciled)
      .map((t: any) => {
        const linkedBanks = bankRecords.filter(
          (b: any) =>
            b.matchedTransactionId === t.id ||
            (Array.isArray(b.matchedTransactionIds) && b.matchedTransactionIds.includes(t.id)) ||
            (Array.isArray(t.matchedBankIds) && t.matchedBankIds.includes(b.id))
        );
        return { ...t, linkedBanks };
      })
      .filter((t: any) => {
        const refDate = normalizeDateDay(t.disbursementDate || t.date);
        if (matchedMonth && !refDate.startsWith(matchedMonth)) return false;
        if (q) {
          const bankText = t.linkedBanks.map((b: any) => `${b.description} ${b.date}`).join(' ');
          const hay = [
            t.category,
            t.beneficiary,
            t.customer,
            t.description,
            t.invoiceNumber,
            t.remittanceLast5,
            t.outgoingAccountLast5,
            bankText,
            String(t.amount),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a: any, b: any) => new Date(b.reconciledAt || b.date).getTime() - new Date(a.reconciledAt || a.date).getTime());
  }, [transactions, bankRecords, matchedSearch, matchedMonth]);

  // 計算勾選統計與即時差額
  const selectionTotals = useMemo(() => {
    const sysItems = baseUnmatchedSystem.filter((t: any) => selectedSystemIds.includes(t.id));
    const bankItems = baseUnmatchedBank.filter((b: any) => selectedBankIds.includes(b.id));

    const sysSigned = sysItems.reduce((sum: number, t: any) => {
      return sum + (t.type === 'expense' ? -Math.abs(t.amount || 0) : Number(t.amount || 0));
    }, 0);
    const bankSigned = bankItems.reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);

    // 差額定義：系統應計方向減銀行實際方向；正數代表有手續費/短少支出，負數代表溢收/廠商少扣
    const feeAdjustmentAmount = Math.round(sysSigned - bankSigned);

    return {
      sysItems,
      bankItems,
      sysSigned,
      bankSigned,
      feeAdjustmentAmount,
      absDiff: Math.abs(feeAdjustmentAmount),
    };
  }, [baseUnmatchedSystem, baseUnmatchedBank, selectedSystemIds, selectedBankIds]);

  const handleManualMatch = () => {
    const { sysItems, bankItems, sysSigned, bankSigned, feeAdjustmentAmount, absDiff } = selectionTotals;
    if (sysItems.length === 0 || bankItems.length === 0) return;

    const isSystemIncome = sysItems.every((t: any) => t.type === 'income');
    const isSystemExpense = sysItems.every((t: any) => t.type === 'expense');
    const isBankDeposit = bankItems.every((b: any) => b.amount > 0);
    const isBankWithdrawal = bankItems.every((b: any) => b.amount < 0);

    if ((isSystemIncome && !isBankDeposit) || (isSystemExpense && !isBankWithdrawal)) {
      setAlertModal({
        isOpen: true,
        message: '警告：選擇的系統項目類型（收入 / 支出）與銀行明細金額方向（存入 / 提出）不符，請重新確認。',
      });
      return;
    }

    if (absDiff === 0) {
      const executeExact = async () => {
        await onExecuteReconcile({
          systemIds: sysItems.map((t: any) => t.id),
          bankIds: bankItems.map((b: any) => b.id),
          feeAdjustment: null,
        });
        setSelectedSystemIds([]);
        setSelectedBankIds([]);
      };

      if (sysItems.length > 1 || bankItems.length > 1) {
        setConfirmModal({
          isOpen: true,
          message: `金額完全相符（${formatCurrency(Math.abs(bankSigned))}）。\n確認將 ${sysItems.length} 筆公司帳務與 ${bankItems.length} 筆銀行明細完成勾稽嗎？`,
          onConfirm: executeExact,
        });
        return;
      }

      executeExact();
      return;
    }

    // 若金額有差異，開啟差額平帳確認視窗
    setDiffMatchModal({
      systemItems: sysItems,
      bankItems,
      systemSignedTotal: sysSigned,
      bankSignedTotal: bankSigned,
      feeAdjustmentAmount,
      recordFeeAsExpense: absDiff <= 100 && feeAdjustmentAmount > 0,
    });
  };

  const confirmDiffMatch = async () => {
    if (!diffMatchModal) return;
    const { systemItems, bankItems, feeAdjustmentAmount, recordFeeAsExpense } = diffMatchModal;
    const firstSys = systemItems[0];
    const firstBank = bankItems[0];

    await onExecuteReconcile({
      systemIds: systemItems.map((t: any) => t.id),
      bankIds: bankItems.map((b: any) => b.id),
      feeAdjustment: recordFeeAsExpense
        ? {
            amount: feeAdjustmentAmount,
            category: feeAdjustmentAmount > 0 ? '金流手續費' : '特殊',
            location: firstSys?.location || 'qiangang',
            date: normalizeDateDay(firstBank?.date) || new Date().toISOString(),
            description: `[對帳匯費差額] ${firstSys?.beneficiary || firstSys?.customer || firstSys?.category || ''} (${firstBank?.description || ''})`,
          }
        : null,
    });

    setDiffMatchModal(null);
    setSelectedSystemIds([]);
    setSelectedBankIds([]);
  };

  // 智慧自動勾稽掃描
  const handleOpenAutoMatch = () => {
    const candidates: SmartMatchCandidate[] = [];

    baseUnmatchedSystem.forEach((sys: any) => {
      const sysSigned = sys.type === 'expense' ? -Math.abs(sys.amount || 0) : Number(sys.amount || 0);
      const sysDate = sys.disbursementDate || sys.date;
      const sysLast5 = (sys.remittanceLast5 || sys.outgoingAccountLast5 || '').trim();

      baseUnmatchedBank.forEach((bank: any) => {
        if (Math.abs(sysSigned - Number(bank.amount || 0)) >= 0.01) return;

        const daysDiff = getDayDiff(sysDate, bank.date);
        const hasLast5Match =
          sysLast5.length >= 4 &&
          ((bank.accountLast5 && bank.accountLast5 === sysLast5) ||
            (bank.description || '').toLowerCase().includes(sysLast5.toLowerCase()));

        // 無末五碼時限制日期在 ±7 天內；有末五碼放寬至 ±14 天
        if (!hasLast5Match && daysDiff > 7) return;
        if (hasLast5Match && daysDiff > 14) return;

        const score = (hasLast5Match ? 1000 : 0) + Math.max(0, 100 - daysDiff * 10);
        const reason = hasLast5Match
          ? `末五碼 ${sysLast5} 與金額相符${daysDiff === 0 ? ' · 同日' : ` · 相差 ${daysDiff} 天`}`
          : daysDiff === 0
          ? '同日且金額完全相符'
          : `金額相符 · 日期相差 ${daysDiff} 天`;

        candidates.push({
          id: `${sys.id}__${bank.id}`,
          system: sys,
          bank,
          daysDiff,
          hasLast5Match,
          score,
          reason,
        });
      });
    });

    // 依信心分數與日期接近度做 1 對 1 貪婪配對
    candidates.sort((a, b) => b.score - a.score || a.daysDiff - b.daysDiff);
    const usedSys = new Set<string>();
    const usedBank = new Set<string>();
    const finalMatches: SmartMatchCandidate[] = [];

    candidates.forEach((c) => {
      if (!usedSys.has(c.system.id) && !usedBank.has(c.bank.id)) {
        usedSys.add(c.system.id);
        usedBank.add(c.bank.id);
        finalMatches.push(c);
      }
    });

    if (finalMatches.length === 0) {
      setAlertModal({
        isOpen: true,
        message: '目前沒有符合條件的自動配對項目（需滿足：收支方向一致、金額完全相符，且日期在 7 天內或具備相同末五碼）。\n請改以手動勾稽或補登處理。',
      });
      return;
    }

    setAutoMatchModal({
      candidates: finalMatches,
      checkedIds: finalMatches.map((m) => m.id),
    });
  };

  const handleConfirmAutoMatch = async () => {
    if (!autoMatchModal || !onAutoReconcileBatch) return;
    const selectedPairs = autoMatchModal.candidates
      .filter((c) => autoMatchModal.checkedIds.includes(c.id))
      .map((c) => ({ systemId: c.system.id, bankId: c.bank.id }));

    if (selectedPairs.length === 0) return;
    await onAutoReconcileBatch(selectedPairs);
    setAutoMatchModal(null);
    setSelectedSystemIds([]);
    setSelectedBankIds([]);
  };

  // 補登開啟 Modal（不再盲目塞入前港店）
  const handleOpenQuickAdd = (bankRecord: any) => {
    const isIncome = bankRecord.amount > 0;
    const fallbackCat = isIncome ? '銷售' : '雜項支出';
    const validCats = isIncome ? INCOME_CATEGORIES.filter((c) => c !== '待確認') : EXPENSE_CATEGORIES;
    const initialCat = validCats.includes(bankRecord.suggestedCategory) ? bankRecord.suggestedCategory : fallbackCat;

    setQuickAddModal({
      bankRecord,
      location: filterLocation || 'qiangang',
      category: initialCat,
      customer: isIncome ? '銀行入帳客戶' : '銀行自動扣款',
      description: `[銀行] ${bankRecord.description}`,
    });
  };

  const handleConfirmQuickAdd = async () => {
    if (!quickAddModal || !onAddBankRecord) return;
    await onAddBankRecord(quickAddModal.bankRecord, {
      location: quickAddModal.location,
      category: quickAddModal.category,
      customer: quickAddModal.customer.trim() || '待確認',
      description: quickAddModal.description.trim() || `[銀行] ${quickAddModal.bankRecord.description}`,
    });
    setQuickAddModal(null);
  };

  const handleOpenBatchQuickAdd = () => {
    if (selectedBankIds.length === 0) return;
    const bankItems = baseUnmatchedBank.filter((b: any) => selectedBankIds.includes(b.id));
    setBatchAddModal({
      bankItems,
      location: filterLocation || 'qiangang',
    });
  };

  const handleConfirmBatchQuickAdd = async () => {
    if (!batchAddModal || !onBatchAddBankRecords) return;
    await onBatchAddBankRecords(batchAddModal.bankItems, batchAddModal.location);
    setBatchAddModal(null);
    setSelectedBankIds([]);
  };

  // Line Pay 試算（精確區分 POS 已預扣費稅 vs 實收尾差）
  const lpMetrics = useMemo(() => {
    const selectedItems = unmatchedPosLinePay.filter((t: any) => selectedPosLpIds.includes(t.id));
    const grossTotal = selectedItems.reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
    const estFeeAndTax = selectedItems.reduce((sum: number, item: any) => {
      const fee = item.fee !== undefined ? item.fee : Math.round((item.amount || 0) * 0.022);
      const tax = item.businessTax !== undefined ? item.businessTax : Math.round(fee * 0.05);
      return sum + fee + tax;
    }, 0);
    const expectedNet = grossTotal - estFeeAndTax;
    const bankItem = selectedBankLpId ? unmatchedBankLinePay.find((b: any) => b.id === selectedBankLpId) : null;
    const bankTotal = bankItem ? Number(bankItem.amount || 0) : 0;
    const totalFeeAndTax = grossTotal - bankTotal;
    const delta = expectedNet - bankTotal;

    return {
      selectedItems,
      grossTotal,
      estFeeAndTax,
      expectedNet,
      bankItem,
      bankTotal,
      totalFeeAndTax,
      delta,
    };
  }, [unmatchedPosLinePay, unmatchedBankLinePay, selectedPosLpIds, selectedBankLpId]);

  const handleLinePayMatch = () => {
    if (lpMetrics.selectedItems.length === 0 || !lpMetrics.bankItem || !onLinePayReconcile) return;
    const firstPos = lpMetrics.selectedItems[0];

    setConfirmModal({
      isOpen: true,
      message:
        `確認完成 Line Pay 對帳並結案？\n\n` +
        `• POS 應收總額：${formatCurrency(lpMetrics.grossTotal)}（${lpMetrics.selectedItems.length} 筆）\n` +
        `• POS 已預估手續費＋稅：${formatCurrency(lpMetrics.estFeeAndTax)}\n` +
        `• 預期銀行入帳淨額：${formatCurrency(lpMetrics.expectedNet)}\n` +
        `• 銀行實際入帳金額：${formatCurrency(lpMetrics.bankTotal)}\n` +
        `• 實收尾差調整：${formatCurrency(lpMetrics.delta)}` +
        (lpMetrics.delta !== 0 ? '\n（僅補記尾差調整，不重複扣除已預估之手續費）' : '\n（與預估淨額完全相符，直接結案）'),
      onConfirm: async () => {
        await onLinePayReconcile({
          posIds: lpMetrics.selectedItems.map((t: any) => t.id),
          bankRecordId: lpMetrics.bankItem.id,
          feeDelta: lpMetrics.delta,
          actualBankAmount: lpMetrics.bankTotal,
          grossPosAmount: lpMetrics.grossTotal,
          date: normalizeDateDay(lpMetrics.bankItem.date) || new Date().toISOString(),
          location: firstPos?.location || 'qiangang',
        });
        setSelectedPosLpIds([]);
        setSelectedBankLpId(null);
      },
    });
  };

  const toggleAllPosSelection = () => {
    if (selectedPosLpIds.length === unmatchedPosLinePay.length) {
      setSelectedPosLpIds([]);
    } else {
      setSelectedPosLpIds(unmatchedPosLinePay.map((t: any) => t.id));
    }
  };

  const togglePosSelection = (id: string) => {
    setSelectedPosLpIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const toggleSystemSelection = (id: string, index: number, event: React.MouseEvent) => {
    if (event.shiftKey && lastSelectedSystemIndex !== null) {
      const start = Math.min(lastSelectedSystemIndex, index);
      const end = Math.max(lastSelectedSystemIndex, index);
      const rangeIds = unmatchedSystem.slice(start, end + 1).map((item: any) => item.id);
      setSelectedSystemIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedSystemIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
    }
    setLastSelectedSystemIndex(index);
  };

  const toggleBankSelection = (id: string, index: number, event: React.MouseEvent) => {
    if (event.shiftKey && lastSelectedBankIndex !== null) {
      const start = Math.min(lastSelectedBankIndex, index);
      const end = Math.max(lastSelectedBankIndex, index);
      const rangeIds = unmatchedBank.slice(start, end + 1).map((item: any) => item.id);
      setSelectedBankIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedBankIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
    }
    setLastSelectedBankIndex(index);
  };

  // 單選時高亮對側可能配對的 ID 集合（優先末五碼，其次同金額）
  const suggestedCounterpartIds = useMemo(() => {
    const sysHighlighted = new Set<string>();
    const bankHighlighted = new Set<string>();

    if (selectedSystemIds.length === 1 && selectedBankIds.length === 0) {
      const sys = baseUnmatchedSystem.find((i: any) => i.id === selectedSystemIds[0]);
      if (sys) {
        const targetAmt = sys.type === 'expense' ? -Math.abs(sys.amount || 0) : Number(sys.amount || 0);
        baseUnmatchedBank.forEach((b: any) => {
          if (Math.abs(Number(b.amount || 0) - targetAmt) < 1) {
            bankHighlighted.add(b.id);
          }
        });
      }
    } else if (selectedBankIds.length === 1 && selectedSystemIds.length === 0) {
      const bank = baseUnmatchedBank.find((i: any) => i.id === selectedBankIds[0]);
      if (bank) {
        const isDeposit = bank.amount > 0;
        const targetAmt = Math.abs(bank.amount);
        baseUnmatchedSystem.forEach((s: any) => {
          if (s.amount === targetAmt && ((isDeposit && s.type === 'income') || (!isDeposit && s.type === 'expense'))) {
            sysHighlighted.add(s.id);
          }
        });
      }
    }

    return { sysHighlighted, bankHighlighted };
  }, [selectedSystemIds, selectedBankIds, baseUnmatchedSystem, baseUnmatchedBank]);

  const hasActiveFilters = Boolean(
    filterType !== 'all' || filterLocation || filterBankAccount || filterMonth || searchQuery.trim()
  );

  if (currentUser.role.id === 'helper') {
    return (
      <div className="h-full bg-slate-50 p-4 md:p-8 flex items-center justify-center">
        <div className="text-center text-slate-500">您沒有權限存取此頁面。</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-3 text-slate-800">
      {/* 頂部切換分頁與智慧自動勾稽按鈕 */}
      <div className="flex flex-wrap justify-between items-center gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => setTab('pending')}
            className={`px-3.5 py-1.5 rounded-md font-bold text-xs transition-colors whitespace-nowrap shrink-0 ${
              tab === 'pending' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            一般對帳 ({baseUnmatchedSystem.length} / {baseUnmatchedBank.length})
          </button>
          <button
            onClick={() => setTab('linepay')}
            className={`px-3.5 py-1.5 rounded-md font-bold text-xs transition-colors flex items-center whitespace-nowrap shrink-0 ${
              tab === 'linepay' ? 'bg-green-600 text-white' : 'text-green-700 hover:bg-green-50'
            }`}
          >
            <Smartphone size={14} className="mr-1.5" />
            Line Pay 對帳 ({unmatchedPosLinePay.length})
          </button>
          <button
            onClick={() => setTab('matched')}
            className={`px-3.5 py-1.5 rounded-md font-bold text-xs transition-colors whitespace-nowrap shrink-0 ${
              tab === 'matched' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            已完成紀錄 ({matchedHistory.length})
          </button>
        </div>

        {tab === 'pending' && (
          <button
            onClick={handleOpenAutoMatch}
            className="flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <Zap size={14} className="mr-1.5" />
            智慧自動勾稽
          </button>
        )}
      </div>

      {/* 一般對帳：4 格待處理摘要 + 篩選工具列 + 雙欄列表 + 底部差額運算列 */}
      {tab === 'pending' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">待勾稽系統收入</span>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-bold text-emerald-700">{formatCurrency(globalSummary.sysIncomeTotal)}</div>
                <div className="text-[11px] text-slate-400">{globalSummary.sysIncomeCount} 筆</div>
              </div>
            </div>
            <div className="bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">待勾稽系統支出</span>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-bold text-rose-600">{formatCurrency(globalSummary.sysExpenseTotal)}</div>
                <div className="text-[11px] text-slate-400">{globalSummary.sysExpenseCount} 筆</div>
              </div>
            </div>
            <div className="bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">未歸戶銀行存入</span>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-bold text-blue-700">{formatCurrency(globalSummary.bankInTotal)}</div>
                <div className="text-[11px] text-slate-400">{globalSummary.bankInCount} 筆</div>
              </div>
            </div>
            <div className="bg-white px-3.5 py-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">未歸戶銀行提出</span>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-bold text-slate-700">{formatCurrency(globalSummary.bankOutTotal)}</div>
                <div className="text-[11px] text-slate-400">{globalSummary.bankOutCount} 筆</div>
              </div>
            </div>
          </div>

          <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative flex-1 min-w-[180px]">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋對象、末五碼、摘要或金額..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              {(['all', 'income', 'expense'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    filterType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t === 'all' ? '全部' : t === 'income' ? '收入' : '支出'}
                </button>
              ))}
            </div>

            <select
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none"
              title="篩選公司帳務分店"
            >
              <option value="">全部分店 (系統)</option>
              {LOCATIONS.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>

            <select
              value={filterBankAccount}
              onChange={(e) => setFilterBankAccount(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none"
              title="篩選銀行帳戶"
            >
              <option value="">全部銀行 (明細)</option>
              {BANK_ACCOUNTS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <input
              type="month"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 outline-none"
              title="依月份篩選"
            />

            {hasActiveFilters && (
              <button
                onClick={() => {
                  setFilterType('all');
                  setFilterLocation('');
                  setFilterBankAccount('');
                  setFilterMonth('');
                  setSearchQuery('');
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg whitespace-nowrap"
              >
                清除篩選
              </button>
            )}
          </div>

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-3 min-h-0">
            {/* 左欄：公司帳務 */}
            <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden min-h-[280px]">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex justify-between items-center text-sm shrink-0">
                <span>公司帳務 (POS匯款 / 費用匯出)</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSystemSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="p-1 hover:bg-slate-200 rounded transition-colors text-slate-500 flex items-center gap-1"
                    title={systemSortOrder === 'desc' ? '目前：新到舊' : '目前：舊到新'}
                  >
                    <ArrowUpDown size={13} />
                    <span className="text-[11px] font-normal">{systemSortOrder === 'desc' ? '新→舊' : '舊→新'}</span>
                  </button>
                  <span className="text-xs font-mono tabular-nums text-slate-500">{unmatchedSystem.length} 筆</span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {unmatchedSystem.map((t: any, index: number) => {
                  const isSelected = selectedSystemIds.includes(t.id);
                  const isSuggested = suggestedCounterpartIds.sysHighlighted.has(t.id);
                  const last5 = t.remittanceLast5 || t.outgoingAccountLast5;
                  const locName = LOCATIONS.find((l) => l.id === (t.location || 'qiangang'))?.name || '前港店';

                  return (
                    <div
                      key={t.id}
                      onClick={(e) => toggleSystemSelection(t.id, index, e)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-500'
                          : isSuggested
                          ? 'border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-300'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1 gap-2">
                        <div className="flex items-center gap-1.5 text-xs overflow-hidden">
                          <span
                            className={`font-bold shrink-0 ${
                              t.type === 'income' && t.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {t.type === 'income' ? (t.amount < 0 ? '退款' : '收入') : '支出'}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500 shrink-0">{locName}</span>
                          {last5 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums font-semibold text-blue-700 shrink-0">
                                末五碼 {last5}
                              </span>
                            </>
                          )}
                          {isSuggested && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-indigo-700 font-bold shrink-0">金額相符</span>
                            </>
                          )}
                        </div>
                        <span
                          className={`font-mono tabular-nums font-bold text-sm shrink-0 ${
                            t.type === 'income' && t.amount >= 0 ? 'text-slate-900' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(t.type === 'expense' ? -t.amount : t.amount)}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {t.category} · {t.beneficiary || t.customer || '未填寫對象'}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 gap-2">
                        <span className="truncate">{t.description || t.note || '-'}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatDate(t.disbursementDate || t.date)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {unmatchedSystem.length === 0 && (
                  <div className="text-center text-slate-400 py-12 text-xs">無待勾稽的公司帳務</div>
                )}
              </div>
            </div>

            {/* 右欄：銀行明細 */}
            <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden min-h-[280px]">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex justify-between items-center text-sm shrink-0">
                <span>銀行明細 (匯入流水)</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setBankSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="p-1 hover:bg-slate-200 rounded transition-colors text-slate-500 flex items-center gap-1"
                    title={bankSortOrder === 'desc' ? '目前：新到舊' : '目前：舊到新'}
                  >
                    <ArrowUpDown size={13} />
                    <span className="text-[11px] font-normal">{bankSortOrder === 'desc' ? '新→舊' : '舊→新'}</span>
                  </button>
                  <span className="text-xs font-mono tabular-nums text-slate-500">{unmatchedBank.length} 筆</span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {unmatchedBank.map((b: any, index: number) => {
                  const isSelected = selectedBankIds.includes(b.id);
                  const isSuggested = suggestedCounterpartIds.bankHighlighted.has(b.id);
                  const bankName = BANK_ACCOUNTS.find((a) => a.id === b.source)?.name || '銀行帳戶';

                  return (
                    <div
                      key={b.id}
                      onClick={(e) => toggleBankSelection(b.id, index, e)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500'
                          : isSuggested
                          ? 'border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-300'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1 gap-2">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 overflow-hidden">
                          <span className="font-mono tabular-nums font-semibold text-slate-600 shrink-0">
                            {formatDate(b.date)}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="truncate">{bankName}</span>
                          {b.accountLast5 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-blue-700 font-semibold shrink-0">
                                帳號 {b.accountLast5}
                              </span>
                            </>
                          )}
                          {isSuggested && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-indigo-700 font-bold shrink-0">金額相符</span>
                            </>
                          )}
                        </div>
                        <span
                          className={`font-mono tabular-nums font-bold text-sm shrink-0 ${
                            b.amount > 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(b.amount)}
                        </span>
                      </div>

                      <div className="text-xs font-medium text-slate-800 mb-2">{b.description}</div>

                      <div
                        className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={b.suggestedCategory || '待確認'}
                          onChange={(e) => onUpdateBankRecordCategory && onUpdateBankRecordCategory(b.id, e.target.value)}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold outline-none ${
                            b.suggestedCategory === '待確認'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                          title="快速修改銀行摘要分類"
                        >
                          <option value="待確認">待確認</option>
                          <optgroup label="收入類別">
                            {INCOME_CATEGORIES.filter((c) => c !== '待確認').map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="支出類別">
                            {EXPENSE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </optgroup>
                        </select>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleOpenQuickAdd(b)}
                            className="bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold px-2.5 py-1 rounded inline-flex items-center whitespace-nowrap"
                          >
                            <FilePlus size={12} className="mr-1" />
                            補登
                          </button>
                          {isAdminUser && onDeleteBankRecord && (
                            <button
                              onClick={() =>
                                setConfirmModal({
                                  isOpen: true,
                                  message: `確定要刪除這筆尚未勾稽的銀行明細嗎？\n${formatDate(b.date)} · ${b.description} · ${formatCurrency(b.amount)}`,
                                  onConfirm: () => onDeleteBankRecord(b.id),
                                })
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                              title="刪除此筆未勾稽銀行明細"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {unmatchedBank.length === 0 && (
                  <div className="text-center text-slate-400 py-12 text-xs">無未歸戶銀行明細</div>
                )}
              </div>
            </div>
          </div>

          {/* 底部即時試算與執行列 */}
          <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex flex-wrap justify-between items-center gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              {selectedSystemIds.length === 0 && selectedBankIds.length === 0 ? (
                <span className="text-slate-400">請從左右列表點選項目進行對帳（按住 Shift 可連續複選）</span>
              ) : (
                <>
                  <div>
                    <span className="text-slate-400">系統勾選 ({selectedSystemIds.length} 筆)：</span>
                    <span className="font-mono tabular-nums font-bold text-blue-300">
                      {formatCurrency(selectionTotals.sysSigned)}
                    </span>
                  </div>
                  <span className="text-slate-600" aria-hidden="true">|</span>
                  <div>
                    <span className="text-slate-400">銀行勾選 ({selectedBankIds.length} 筆)：</span>
                    <span className="font-mono tabular-nums font-bold text-emerald-300">
                      {formatCurrency(selectionTotals.bankSigned)}
                    </span>
                  </div>
                  {selectedSystemIds.length > 0 && selectedBankIds.length > 0 && (
                    <>
                      <span className="text-slate-600" aria-hidden="true">|</span>
                      <div>
                        <span className="text-slate-400">差額：</span>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            selectionTotals.absDiff === 0 ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {selectionTotals.absDiff === 0
                            ? '$0（完全相符）'
                            : formatCurrency(selectionTotals.absDiff)}
                        </span>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(selectedSystemIds.length > 0 || selectedBankIds.length > 0) && (
                <button
                  onClick={() => {
                    setSelectedSystemIds([]);
                    setSelectedBankIds([]);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  取消勾選
                </button>
              )}

              {selectedBankIds.length > 0 && selectedSystemIds.length === 0 && (
                <button
                  onClick={handleOpenBatchQuickAdd}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center whitespace-nowrap"
                >
                  <Zap size={14} className="mr-1.5" />
                  批次補登 ({selectedBankIds.length})
                </button>
              )}

              <button
                onClick={handleManualMatch}
                disabled={selectedSystemIds.length === 0 || selectedBankIds.length === 0}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center transition-colors whitespace-nowrap ${
                  selectedSystemIds.length > 0 && selectedBankIds.length > 0
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <ArrowRightLeft size={14} className="mr-1.5" />
                執行勾稽
              </button>
            </div>
          </div>
        </>
      )}

      {/* Line Pay 對帳分頁 */}
      {tab === 'linepay' && (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <div className="bg-green-50 border border-green-200 p-4 rounded-xl flex flex-col xl:flex-row xl:items-center justify-between shrink-0 gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <p className="text-[11px] text-green-800 font-semibold">POS 應收總額</p>
                <p className="text-lg font-mono tabular-nums font-bold text-slate-800">
                  {formatCurrency(lpMetrics.grossTotal)}
                </p>
              </div>
              <span className="text-slate-400">−</span>
              <div>
                <p className="text-[11px] text-green-800 font-semibold">POS 已預估費稅</p>
                <p className="text-lg font-mono tabular-nums font-bold text-slate-600">
                  {formatCurrency(lpMetrics.estFeeAndTax)}
                </p>
              </div>
              <span className="text-slate-400">=</span>
              <div>
                <p className="text-[11px] text-green-800 font-semibold">預期銀行淨額</p>
                <p className="text-lg font-mono tabular-nums font-bold text-blue-700">
                  {formatCurrency(lpMetrics.expectedNet)}
                </p>
              </div>
              <span className="text-slate-400">vs</span>
              <div>
                <p className="text-[11px] text-green-800 font-semibold">銀行實收金額</p>
                <p className="text-lg font-mono tabular-nums font-bold text-emerald-700">
                  {formatCurrency(lpMetrics.bankTotal)}
                </p>
              </div>
              <span className="text-slate-400">→</span>
              <div>
                <p className="text-[11px] text-rose-700 font-semibold">實收尾差調整</p>
                <p className="text-lg font-mono tabular-nums font-bold text-rose-600">
                  {formatCurrency(lpMetrics.delta)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="flex items-center bg-white rounded-lg border border-green-200 px-3 py-1.5">
                <span className="text-xs text-green-800 font-bold mr-2 whitespace-nowrap">月份篩選:</span>
                <input
                  type="month"
                  className="outline-none text-slate-700 bg-transparent text-xs font-mono"
                  value={linePayDateFilter}
                  onChange={(e) => setLinePayDateFilter(e.target.value)}
                />
              </div>
              <button
                disabled={lpMetrics.selectedItems.length === 0 || !selectedBankLpId}
                onClick={handleLinePayMatch}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center transition-colors whitespace-nowrap ${
                  lpMetrics.selectedItems.length > 0 && selectedBankLpId
                    ? 'bg-green-600 text-white hover:bg-green-700'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <CheckCircle2 size={15} className="mr-1.5" /> 確認對帳並結案
              </button>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-3 min-h-0">
            <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex justify-between items-center text-sm">
                <span>POS 待對帳 Line Pay ({unmatchedPosLinePay.length})</span>
                <button
                  onClick={toggleAllPosSelection}
                  className="text-xs px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-600"
                >
                  {selectedPosLpIds.length === unmatchedPosLinePay.length && unmatchedPosLinePay.length > 0 ? '全不選' : '全選'}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {unmatchedPosLinePay.map((t: any) => {
                  const fee = t.fee !== undefined ? t.fee : Math.round((t.amount || 0) * 0.022);
                  const tax = t.businessTax !== undefined ? t.businessTax : Math.round(fee * 0.05);
                  return (
                    <div
                      key={t.id}
                      onClick={() => togglePosSelection(t.id)}
                      className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition-colors ${
                        selectedPosLpIds.includes(t.id)
                          ? 'border-green-500 bg-green-50/70 ring-1 ring-green-500'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-mono tabular-nums font-bold text-slate-700">{formatDate(t.date)}</div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {t.category} · {t.customer || '散客'}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-slate-900">{formatCurrency(t.amount)}</div>
                        <div className="text-[11px] text-slate-400">預估淨額 {formatCurrency(t.amount - fee - tax)}</div>
                      </div>
                    </div>
                  );
                })}
                {unmatchedPosLinePay.length === 0 && (
                  <div className="text-center text-slate-400 py-12 text-xs">無待對帳之 Line Pay 交易</div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 text-sm">
                銀行 Line Pay 撥款紀錄 ({unmatchedBankLinePay.length})
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {unmatchedBankLinePay.map((b: any) => (
                  <div
                    key={b.id}
                    onClick={() => setSelectedBankLpId(selectedBankLpId === b.id ? null : b.id)}
                    className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition-colors ${
                      selectedBankLpId === b.id
                        ? 'border-green-500 bg-green-50/70 ring-1 ring-green-500'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-mono tabular-nums font-bold text-slate-700">{formatDate(b.date)}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{b.description}</div>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-emerald-700 text-sm">
                      {formatCurrency(b.amount)}
                    </div>
                  </div>
                ))}
                {unmatchedBankLinePay.length === 0 && (
                  <div className="text-center text-slate-400 py-12 text-xs">無待對帳之 Line Pay 銀行撥款紀錄</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 已完成紀錄分頁（含搜尋、多筆銀行連結顯示與解除勾稽） */}
      {tab === 'matched' && (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={matchedSearch}
                onChange={(e) => setMatchedSearch(e.target.value)}
                placeholder="搜尋對象、銀行摘要、發票號碼、末五碼或金額..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
              />
            </div>
            <input
              type="month"
              value={matchedMonth}
              onChange={(e) => setMatchedMonth(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 outline-none"
            />
            {(matchedSearch || matchedMonth) && (
              <button
                onClick={() => {
                  setMatchedSearch('');
                  setMatchedMonth('');
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
              >
                清除
              </button>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex-1">
            <div className="overflow-auto h-full">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="p-3 whitespace-nowrap">日期</th>
                    <th className="p-3 whitespace-nowrap">類型 / 方式</th>
                    <th className="p-3">系統項目</th>
                    <th className="p-3">對應銀行明細</th>
                    <th className="p-3 text-right whitespace-nowrap">金額</th>
                    <th className="p-3 text-center whitespace-nowrap">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matchedHistory.map((t: any) => {
                    const hasLinkedBank = t.linkedBanks && t.linkedBanks.length > 0;
                    const canUnreconcile =
                      onUnreconcile && (hasLinkedBank || t.method === 'transfer' || t.method === 'line_pay' || (t.type === 'expense' && t.payoutMethod !== 'cash'));
                    const methodLabel =
                      t.method === 'cash' || t.payoutMethod === 'cash'
                        ? '現金'
                        : t.method === 'line_pay'
                        ? 'Line Pay'
                        : '匯款';

                    return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDate(t.disbursementDate || t.date)}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              t.type === 'income' && t.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {t.type === 'income' ? (t.amount < 0 ? '退款' : '收入') : '支出'}
                          </span>
                          <span className="text-slate-300 mx-1">·</span>
                          <span className="text-slate-500">{methodLabel}</span>
                        </td>
                        <td className="p-3 text-slate-800">
                          <div className="font-semibold">
                            {t.category} · {t.beneficiary || t.customer || '-'}
                          </div>
                          {(t.description || t.remittanceLast5 || t.outgoingAccountLast5) && (
                            <div className="text-[11px] text-slate-400">
                              {t.description || ''}
                              {(t.remittanceLast5 || t.outgoingAccountLast5) && (
                                <span className="ml-1 font-mono text-blue-600">
                                  末五碼:{t.remittanceLast5 || t.outgoingAccountLast5}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-slate-700">
                          {hasLinkedBank ? (
                            <div className="space-y-1">
                              {t.linkedBanks.map((b: any) => (
                                <div key={b.id}>
                                  <div className="font-medium">{b.description}</div>
                                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                    {formatDate(b.date)} · {BANK_ACCOUNTS.find((a) => a.id === b.source)?.name || ''} ·{' '}
                                    {formatCurrency(b.amount)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              {t.method === 'cash' || t.payoutMethod === 'cash' ? '現金結案（無須銀行流水）' : '無連結銀行流水'}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                          {formatCurrency(t.amount)}
                        </td>
                        <td className="p-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <span className="text-emerald-700 font-semibold inline-flex items-center">
                              <CheckCircle2 size={14} className="mr-1" /> 已勾稽
                            </span>
                            {canUnreconcile && (
                              <button
                                onClick={() =>
                                  setConfirmModal({
                                    isOpen: true,
                                    message: `確定要解除此筆勾稽紀錄嗎？\n解除後，該系統帳務與關聯的銀行明細都會退回「一般對帳」待處理清單。`,
                                    onConfirm: () => onUnreconcile(t),
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded inline-flex items-center"
                                title="取消配對，退回待勾稽"
                              >
                                <Undo2 size={12} className="mr-1" />
                                解除
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {matchedHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-10 text-center text-slate-400">
                        無符合條件之已完成對帳紀錄
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 智慧自動勾稽預覽 Modal */}
      {autoMatchModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-100 text-indigo-700 rounded-lg">
                  <Zap size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">智慧自動勾稽建議配對</h3>
                  <p className="text-xs text-slate-600">
                    共找到 {autoMatchModal.candidates.length} 組金額與收支方向相符之配對，請核對後一鍵結案
                  </p>
                </div>
              </div>
              <button onClick={() => setAutoMatchModal(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {autoMatchModal.candidates.map((c) => {
                const checked = autoMatchModal.checkedIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      checked ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAutoMatchModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                checkedIds: checked
                                  ? prev.checkedIds.filter((id) => id !== c.id)
                                  : [...prev.checkedIds, c.id],
                              }
                            : null
                        )
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-800">
                          {c.system.category} · {c.system.beneficiary || c.system.customer || '-'}
                        </div>
                        <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                          {formatDate(c.system.disbursementDate || c.system.date)} ·{' '}
                          {LOCATIONS.find((l) => l.id === (c.system.location || 'qiangang'))?.name}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700">{c.bank.description}</div>
                        <div className="text-slate-500 mt-0.5 flex items-center gap-2">
                          <span className="font-mono tabular-nums">{formatDate(c.bank.date)}</span>
                          <span className="text-slate-300">·</span>
                          <span className={c.hasLast5Match ? 'text-emerald-700 font-bold' : 'text-indigo-700 font-medium'}>
                            {c.reason}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-bold text-sm shrink-0 ${
                        c.bank.amount > 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(c.bank.amount)}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <button
                onClick={() =>
                  setAutoMatchModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          checkedIds:
                            prev.checkedIds.length === prev.candidates.length
                              ? []
                              : prev.candidates.map((c) => c.id),
                        }
                      : null
                  )
                }
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                {autoMatchModal.checkedIds.length === autoMatchModal.candidates.length ? '全部取消' : '全選建議項目'}
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setAutoMatchModal(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
                >
                  取消
                </button>
                <button
                  disabled={autoMatchModal.checkedIds.length === 0}
                  onClick={handleConfirmAutoMatch}
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-50 inline-flex items-center"
                >
                  <Check size={14} className="mr-1.5" />
                  確認批次勾稽 ({autoMatchModal.checkedIds.length} 組)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 差額平帳 / 手續費處理 Modal */}
      {diffMatchModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-amber-50 p-4 border-b border-amber-100 flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
                <AlertCircle size={20} />
              </div>
              <div>
                <h3 className="font-bold text-amber-900 text-sm">勾稽金額有差額</h3>
                <p className="text-xs text-amber-700">請確認是否為銀行手續費／匯費差異</p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-slate-500">公司帳務合計 ({diffMatchModal.systemItems.length} 筆)</span>
                  <span className="font-bold text-slate-800">{formatCurrency(diffMatchModal.systemSignedTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-slate-500">銀行明細合計 ({diffMatchModal.bankItems.length} 筆)</span>
                  <span className="font-bold text-slate-800">{formatCurrency(diffMatchModal.bankSignedTotal)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200">
                  <span className="font-sans font-bold text-amber-800">兩邊差額</span>
                  <span className="font-bold text-amber-700">
                    {formatCurrency(Math.abs(diffMatchModal.feeAdjustmentAmount))}
                  </span>
                </div>
              </div>

              {Math.abs(diffMatchModal.feeAdjustmentAmount) > 100 && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800">
                  提醒：兩邊差額超過 $100，建議先檢查是否選錯項目或遺漏合併其他筆紀錄。
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={diffMatchModal.recordFeeAsExpense}
                  onChange={(e) =>
                    setDiffMatchModal((prev) => (prev ? { ...prev, recordFeeAsExpense: e.target.checked } : null))
                  }
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <div>
                  <div className="font-bold text-slate-800">
                    自動將差額 {formatCurrency(Math.abs(diffMatchModal.feeAdjustmentAmount))} 記為「
                    {diffMatchModal.feeAdjustmentAmount > 0 ? '金流手續費支出' : '銀行差異收入調整'}」並平帳
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    適用於跨行匯費（如 $15 / $30）；若不勾選則僅做關聯不新增調整帳。
                  </div>
                </div>
              </label>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setDiffMatchModal(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                返回重選
              </button>
              <button
                onClick={confirmDiffMatch}
                className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
              >
                確認執行勾稽
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 單筆補登 Modal（可指定分店、類別與對象） */}
      {quickAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-blue-50 border-b border-blue-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FilePlus size={18} className="text-blue-600" />
                <h3 className="font-bold text-blue-950 text-sm">補登銀行交易並勾稽</h3>
              </div>
              <button onClick={() => setQuickAddModal(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 flex justify-between items-center">
                <div>
                  <div className="font-mono tabular-nums font-semibold text-slate-600">
                    {formatDate(quickAddModal.bankRecord.date)}
                  </div>
                  <div className="text-slate-700 mt-0.5">{quickAddModal.bankRecord.description}</div>
                </div>
                <div
                  className={`font-mono tabular-nums font-bold text-base ${
                    quickAddModal.bankRecord.amount > 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatCurrency(quickAddModal.bankRecord.amount)}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">歸屬分店</label>
                <div className="grid grid-cols-2 gap-2">
                  {LOCATIONS.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => setQuickAddModal({ ...quickAddModal, location: loc.id })}
                      className={`py-2 rounded-lg border font-bold transition-colors ${
                        quickAddModal.location === loc.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {loc.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">帳務類別</label>
                <select
                  value={quickAddModal.category}
                  onChange={(e) => setQuickAddModal({ ...quickAddModal, category: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white outline-none focus:border-blue-500"
                >
                  {(quickAddModal.bankRecord.amount > 0
                    ? INCOME_CATEGORIES.filter((c) => c !== '待確認')
                    : EXPENSE_CATEGORIES
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  {quickAddModal.bankRecord.amount > 0 ? '客戶 / 匯款人' : '對象 / 廠商'}
                </label>
                <input
                  type="text"
                  value={quickAddModal.customer}
                  onChange={(e) => setQuickAddModal({ ...quickAddModal, customer: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
                  placeholder="輸入客戶或廠商名稱"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">帳務說明</label>
                <input
                  type="text"
                  value={quickAddModal.description}
                  onChange={(e) => setQuickAddModal({ ...quickAddModal, description: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-lg outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setQuickAddModal(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                取消
              </button>
              <button
                onClick={handleConfirmQuickAdd}
                className="px-4 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                確認補登並勾稽
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批次補登分店選擇 Modal */}
      {batchAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-blue-50 border-b border-blue-100 flex items-center gap-2">
              <Building2 size={18} className="text-blue-600" />
              <h3 className="font-bold text-blue-950 text-sm">批次補登確認 ({batchAddModal.bankItems.length} 筆)</h3>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                系統將為勾選的 {batchAddModal.bankItems.length} 筆銀行流水自動建立系統帳務並完成勾稽。請先指定歸屬分店：
              </p>
              <div className="grid grid-cols-2 gap-2">
                {LOCATIONS.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setBatchAddModal({ ...batchAddModal, location: loc.id })}
                    className={`py-2 rounded-lg border font-bold transition-colors ${
                      batchAddModal.location === loc.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
              {batchAddModal.bankItems.some((b) => b.suggestedCategory === '待確認') && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800">
                  注意：勾選項目中有部分類別為「待確認」，補登後將依預設類別歸帳。
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setBatchAddModal(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                取消
              </button>
              <button
                onClick={handleConfirmBatchQuickAdd}
                className="px-4 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                確認批次補登
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-blue-50 p-4 border-b border-blue-100 flex items-center gap-3">
              <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
                <AlertCircle size={20} />
              </div>
              <h3 className="font-bold text-blue-900 text-sm">確認操作</h3>
            </div>
            <div className="p-5">
              <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">{confirmModal.message}</p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-200 rounded-lg font-medium"
              >
                取消
              </button>
              <button
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(null);
                }}
                className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
              >
                確認
              </button>
            </div>
          </div>
        </div>
      )}

      {alertModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-amber-50 p-4 border-b border-amber-100 flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-600 rounded-lg">
                <AlertCircle size={20} />
              </div>
              <h3 className="font-bold text-amber-900 text-sm">系統提示</h3>
            </div>
            <div className="p-5">
              <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-line">{alertModal.message}</p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setAlertModal(null)}
                className="px-4 py-2 text-xs bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

