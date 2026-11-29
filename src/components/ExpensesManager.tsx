import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Download,
  Clock,
  CheckSquare,
  Banknote,
  CreditCard,
  Trash2,
  Check,
  CheckCircle2,
  ArrowRight,
  Wallet,
  Building2,
  MapPin,
  FileText,
  Search,
  RotateCcw,
  History,
} from 'lucide-react';
import { generateId, formatDate, formatDateTime, formatCurrency, hasPermission } from '../utils/helpers';
import { EXPENSE_CATEGORIES, STAFF_MEMBERS, ROLES, LOCATIONS } from '../utils/constants';
import { ConfirmModal, DisburseModal, AlertModal } from './Shared';

export const ExpensesManager = ({
  transactions,
  onAddTransaction,
  onBatchDisburse,
  onDelete,
  currentUser,
  activeSubTab = 'pending',
  onSubTabChange,
  activeType = 'reimbursement',
  onTypeChange,
  prefillData,
}: any) => {
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string } | null>(null);
  const [form, setForm] = useState({
    beneficiary: '',
    amount: '',
    category: EXPENSE_CATEGORIES[0],
    description: '',
    date: new Date().toISOString().split('T')[0],
    bankAccount: '',
    applicant: '',
    payoutMethod: 'transfer',
    location: 'qiangang',
  });

  useEffect(() => {
    if (prefillData) {
      setForm((prev) => ({
        ...prev,
        beneficiary: prefillData.beneficiary || '',
        amount: prefillData.amount ? String(prefillData.amount) : '',
        description: prefillData.description || '',
      }));
    }
  }, [prefillData]);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<any>(null);
  const [disburseModalOpen, setDisburseModalOpen] = useState(false);
  const [itemsToDisburse, setItemsToDisburse] = useState<any[]>([]);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);

  const [pendingFilters, setPendingFilters] = useState({
    query: '',
    date: '',
    location: '',
    category: '',
    payoutMethod: '',
  });

  const [historyFilters, setHistoryFilters] = useState({
    query: '',
    month: '',
    startDate: '',
    endDate: '',
    location: '',
    category: '',
    payoutMethod: '',
    reconcileStatus: '',
  });

  // 相容舊的 'list' 狀態預設值，統一導向 'pending' 分頁
  const normalizedTab = activeSubTab === 'list' ? 'pending' : activeSubTab;

  const handleSubmit = (e: any) => {
    e.preventDefault();
    onAddTransaction({
      id: generateId(),
      date: new Date(form.date).toISOString(),
      type: 'expense',
      subType: activeType,
      category: form.category,
      amount: Number(form.amount),
      description: form.description,
      beneficiary: form.beneficiary,
      applicant: activeType === 'reimbursement' ? form.beneficiary : form.applicant,
      bankAccount: form.bankAccount,
      payoutMethod: activeType === 'invoice' ? 'transfer' : 'cash',
      status: 'pending_approval',
      reconciled: false,
      createdBy: currentUser ? (currentUser.role.id === 'creator' ? '結帳人員' : currentUser.name) : '前港店員工',
      location: form.location,
    });
    setForm({
      ...form,
      amount: '',
      description: '',
      beneficiary: '',
      bankAccount: '',
      applicant: '',
      payoutMethod: 'transfer',
    });
    onSubTabChange('pending');
  };

  const handleExportAnnualReport = () => {
    const currentYear = new Date().getFullYear();
    const annualData = transactions.filter(
      (t: any) =>
        t.type === 'expense' &&
        (t.status === 'pending_reconciliation' || t.status === 'completed') &&
        new Date(t.date).getFullYear() === currentYear
    );

    if (annualData.length === 0) {
      setAlertModal({ isOpen: true, message: '本年度尚無已撥款紀錄可匯出' });
      return;
    }

    const headers = [
      '申請日期',
      '撥款日期',
      '分店',
      '申請人',
      '對象/廠商',
      '類別',
      '金額',
      '撥款方式',
      '匯出帳號(末5碼)',
      '狀態',
      '說明',
      '匯入帳號(廠商)',
    ];

    const rows = annualData.map((t: any) => [
      formatDate(t.date),
      t.disbursementDate ? formatDateTime(t.disbursementDate) : '-',
      LOCATIONS.find((l) => l.id === t.location)?.name || '前港店',
      t.applicant || (t.createdBy === '系統製作者' ? '系統' : t.createdBy),
      t.beneficiary,
      t.category,
      t.amount,
      t.payoutMethod === 'cash' ? '現金' : '匯款',
      t.outgoingAccountLast5 ? `\t${t.outgoingAccountLast5}` : '-',
      t.reconciled ? '已完成' : '已撥款(待勾稽)',
      `"${(t.description || '').replace(/"/g, '""')}"`,
      t.bankAccount ? `\t${t.bankAccount}` : '',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r: any) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `iDiving_費用明細_${currentYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const rawPendingExpenses = useMemo(
    () =>
      transactions
        .filter((t: any) => t.type === 'expense' && t.status === 'pending_approval')
        .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [transactions]
  );

  const rawHistoryExpenses = useMemo(
    () =>
      transactions
        .filter((t: any) => t.type === 'expense' && t.status !== 'pending_approval')
        .sort(
          (a: any, b: any) =>
            new Date(b.disbursementDate || b.date).getTime() - new Date(a.disbursementDate || a.date).getTime()
        ),
    [transactions]
  );

  // 清除已不在待撥款清單中的勾選 ID
  useEffect(() => {
    const validSet = new Set(rawPendingExpenses.map((t: any) => t.id));
    setSelectedPendingIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [rawPendingExpenses]);

  const filteredPending = useMemo(() => {
    const q = pendingFilters.query.trim().toLowerCase();
    return rawPendingExpenses.filter((item: any) => {
      const itemDateStr = item.date ? formatDateTime(item.date) : '';
      const matchDate = !pendingFilters.date || itemDateStr.startsWith(pendingFilters.date);
      const matchLoc = !pendingFilters.location || (item.location || 'qiangang') === pendingFilters.location;
      const matchCat = !pendingFilters.category || item.category === pendingFilters.category;
      const matchMethod = !pendingFilters.payoutMethod || item.payoutMethod === pendingFilters.payoutMethod;
      const matchQuery =
        !q ||
        (item.beneficiary || '').toLowerCase().includes(q) ||
        (item.applicant || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.bankAccount || '').toLowerCase().includes(q) ||
        String(item.amount || '').includes(q);
      return matchDate && matchLoc && matchCat && matchMethod && matchQuery;
    });
  }, [rawPendingExpenses, pendingFilters]);

  const filteredHistory = useMemo(() => {
    const q = historyFilters.query.trim().toLowerCase();
    return rawHistoryExpenses.filter((item: any) => {
      const refIso = item.disbursementDate || item.date;
      const refDateStr = refIso ? formatDateTime(refIso).slice(0, 10) : '';
      const matchMonth = !historyFilters.month || refDateStr.startsWith(historyFilters.month);
      const matchStart = !historyFilters.startDate || refDateStr >= historyFilters.startDate;
      const matchEnd = !historyFilters.endDate || refDateStr <= historyFilters.endDate;
      const matchLoc = !historyFilters.location || (item.location || 'qiangang') === historyFilters.location;
      const matchCat = !historyFilters.category || item.category === historyFilters.category;
      const matchMethod = !historyFilters.payoutMethod || item.payoutMethod === historyFilters.payoutMethod;
      const matchRec =
        !historyFilters.reconcileStatus ||
        (historyFilters.reconcileStatus === 'reconciled' ? Boolean(item.reconciled) : !item.reconciled);
      const matchQuery =
        !q ||
        (item.beneficiary || '').toLowerCase().includes(q) ||
        (item.applicant || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.outgoingAccountLast5 || '').toLowerCase().includes(q) ||
        (item.bankAccount || '').toLowerCase().includes(q) ||
        String(item.amount || '').includes(q);
      return matchMonth && matchStart && matchEnd && matchLoc && matchCat && matchMethod && matchRec && matchQuery;
    });
  }, [rawHistoryExpenses, historyFilters]);

  const totalPendingAmount = useMemo(
    () => filteredPending.reduce((sum: number, item: any) => sum + item.amount, 0),
    [filteredPending]
  );
  const totalPendingCash = useMemo(
    () =>
      filteredPending
        .filter((i: any) => i.payoutMethod === 'cash')
        .reduce((sum: number, item: any) => sum + item.amount, 0),
    [filteredPending]
  );
  const totalPendingTransfer = useMemo(
    () =>
      filteredPending
        .filter((i: any) => i.payoutMethod !== 'cash')
        .reduce((sum: number, item: any) => sum + item.amount, 0),
    [filteredPending]
  );

  const totalHistoryAmount = useMemo(
    () => filteredHistory.reduce((sum: number, item: any) => sum + item.amount, 0),
    [filteredHistory]
  );
  const unreconciledHistoryCount = useMemo(
    () => filteredHistory.filter((item: any) => !item.reconciled).length,
    [filteredHistory]
  );

  const selectedPendingAmount = useMemo(
    () =>
      filteredPending
        .filter((t: any) => selectedPendingIds.includes(t.id))
        .reduce((sum: number, t: any) => sum + t.amount, 0),
    [filteredPending, selectedPendingIds]
  );

  const allVisiblePendingSelected =
    filteredPending.length > 0 && filteredPending.every((t: any) => selectedPendingIds.includes(t.id));

  const toggleSelectAllPending = () => {
    if (allVisiblePendingSelected) {
      const visibleIds = new Set(filteredPending.map((t: any) => t.id));
      setSelectedPendingIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set([...selectedPendingIds, ...filteredPending.map((t: any) => t.id)]);
      setSelectedPendingIds(Array.from(merged));
    }
  };

  const toggleSelectOnePending = (id: string) => {
    setSelectedPendingIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const hasPendingFilters = Boolean(
    pendingFilters.query ||
      pendingFilters.date ||
      pendingFilters.location ||
      pendingFilters.category ||
      pendingFilters.payoutMethod
  );

  const hasHistoryFilters = Boolean(
    historyFilters.query ||
      historyFilters.month ||
      historyFilters.startDate ||
      historyFilters.endDate ||
      historyFilters.location ||
      historyFilters.category ||
      historyFilters.payoutMethod ||
      historyFilters.reconcileStatus
  );

  const requestDelete = (id: any) => {
    setItemToDelete(id);
    setDeleteModalOpen(true);
  };
  const confirmDelete = () => {
    if (itemToDelete) {
      onDelete(itemToDelete);
      setDeleteModalOpen(false);
      setItemToDelete(null);
    }
  };

  const requestDisburse = (ids: any[]) => {
    if (!ids || ids.length === 0) return;
    setItemsToDisburse(ids);
    setDisburseModalOpen(true);
  };

  const confirmDisburse = (last5: any, disburseDate: string) => {
    onBatchDisburse(itemsToDisburse, last5, disburseDate);
    setDisburseModalOpen(false);
    setItemsToDisburse([]);
    setSelectedPendingIds([]);
  };

  const selectedDisburseItems = useMemo(
    () => transactions.filter((t: any) => itemsToDisburse.includes(t.id)),
    [transactions, itemsToDisburse]
  );

  const suggestedLast5 = useMemo(() => {
    if (selectedDisburseItems.length === 0) return '';

    const firstBen = selectedDisburseItems[0].beneficiary;
    const sameBen = selectedDisburseItems.every((t: any) => t.beneficiary === firstBen);

    if (sameBen && firstBen) {
      const past = transactions
        .filter((t: any) => t.type === 'expense' && t.beneficiary === firstBen && t.outgoingAccountLast5)
        .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
      if (past.length > 0) return past[0].outgoingAccountLast5;
    }

    const firstCat = selectedDisburseItems[0].category;
    const sameCat = selectedDisburseItems.every((t: any) => t.category === firstCat);
    if (sameCat && firstCat) {
      const past = transactions
        .filter((t: any) => t.type === 'expense' && t.category === firstCat && t.outgoingAccountLast5)
        .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
      if (past.length > 0) return past[0].outgoingAccountLast5;
    }

    return '';
  }, [selectedDisburseItems, transactions]);

  const canDisburse = hasPermission(currentUser.role, ROLES.MANAGER);

  return (
    <div className="h-full flex flex-col bg-slate-50 relative">
      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={confirmDelete}
        title="刪除申請單"
        message="確定要刪除這筆款項申請嗎？刪除後將無法復原。"
      />

      <DisburseModal
        isOpen={disburseModalOpen}
        onClose={() => setDisburseModalOpen(false)}
        onConfirm={confirmDisburse}
        selectedItems={selectedDisburseItems}
        suggestedLast5={suggestedLast5}
      />

      {alertModal && (
        <AlertModal isOpen={alertModal.isOpen} message={alertModal.message} onClose={() => setAlertModal(null)} />
      )}

      {/* 頂部獨立分頁切換列：待撥款項目 / 已撥款與歷史紀錄 / 填寫申請單 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5 shrink-0">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg border border-slate-200">
          <button
            onClick={() => onSubTabChange('pending')}
            className={`px-3 py-1.5 rounded-md font-bold text-xs transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              normalizedTab === 'pending'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock size={14} className={normalizedTab === 'pending' ? 'text-amber-600' : 'text-slate-400'} />
            <span>待撥款項目</span>
            <span
              className={`font-mono tabular-nums text-xs font-bold ${
                rawPendingExpenses.length > 0 ? 'text-amber-600' : 'text-slate-400'
              }`}
            >
              ({rawPendingExpenses.length})
            </span>
          </button>

          <button
            onClick={() => onSubTabChange('history')}
            className={`px-3 py-1.5 rounded-md font-bold text-xs transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              normalizedTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History size={14} className={normalizedTab === 'history' ? 'text-blue-600' : 'text-slate-400'} />
            <span>已撥款 / 歷史紀錄</span>
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-400">
              ({rawHistoryExpenses.length})
            </span>
          </button>

          <button
            onClick={() => onSubTabChange('form')}
            className={`px-3 py-1.5 rounded-md font-bold text-xs transition-all inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              normalizedTab === 'form'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-blue-700 hover:bg-white/70'
            }`}
          >
            <Plus size={14} />
            <span>填寫申請單</span>
          </button>
        </div>

        <button
          onClick={handleExportAnnualReport}
          className="px-3 py-1.5 rounded-lg font-bold text-xs transition-all inline-flex items-center gap-1.5 bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200 whitespace-nowrap shrink-0"
        >
          <Download size={14} />
          年度明細輸出
        </button>
      </div>

      {/* 主內容視窗：每個分頁獨享完整可視高度 */}
      <div className="flex-1 min-h-0 flex flex-col">
        {normalizedTab === 'pending' && (
          <div className="bg-white rounded-xl border border-slate-200 flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* 精簡醒目版 待撥款總計提醒列 */}
            <div className="px-3.5 py-2 border-b border-amber-200/80 bg-amber-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <Clock size={14} className="text-amber-600 shrink-0" />
                  <span>待撥款總計：</span>
                  <span className="font-mono tabular-nums text-sm font-extrabold text-amber-800">
                    {formatCurrency(totalPendingAmount)}
                  </span>
                  <span className="text-amber-700/80 font-semibold font-mono tabular-nums">
                    ({filteredPending.length} 筆)
                  </span>
                </div>
                <span className="hidden sm:inline text-amber-300" aria-hidden="true">|</span>
                <div className="text-amber-800/85 font-mono tabular-nums font-medium">
                  匯款 {formatCurrency(totalPendingTransfer)} · 現金 {formatCurrency(totalPendingCash)}
                </div>
              </div>

              {canDisburse && (
                <div className="flex items-center gap-2 shrink-0">
                  {selectedPendingIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestDisburse(selectedPendingIds)}
                      className="px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <CheckSquare size={13} />
                      撥款已選 {selectedPendingIds.length} 筆 ({formatCurrency(selectedPendingAmount)})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={filteredPending.length === 0}
                    onClick={() => requestDisburse(filteredPending.map((t: any) => t.id))}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      filteredPending.length > 0
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <CheckSquare size={13} />
                    全部整批撥款
                  </button>
                </div>
              )}
            </div>

            {/* 待撥款搜尋與篩選列 */}
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={pendingFilters.query}
                  onChange={(e) => setPendingFilters({ ...pendingFilters, query: e.target.value })}
                  placeholder="搜尋對象／廠商、申請人、說明或金額..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500"
                />
              </div>
              <input
                type="date"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-700 outline-none"
                value={pendingFilters.date}
                onChange={(e) => setPendingFilters({ ...pendingFilters, date: e.target.value })}
              />
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={pendingFilters.location}
                onChange={(e) => setPendingFilters({ ...pendingFilters, location: e.target.value })}
              >
                <option value="">所有分店</option>
                {LOCATIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={pendingFilters.category}
                onChange={(e) => setPendingFilters({ ...pendingFilters, category: e.target.value })}
              >
                <option value="">所有類別</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={pendingFilters.payoutMethod}
                onChange={(e) => setPendingFilters({ ...pendingFilters, payoutMethod: e.target.value })}
              >
                <option value="">所有撥款方式</option>
                <option value="cash">現金</option>
                <option value="transfer">匯款</option>
              </select>
              {hasPendingFilters && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingFilters({ query: '', date: '', location: '', category: '', payoutMethod: '' })
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw size={12} />
                  清除
                </button>
              )}
            </div>

            {/* 待撥款完整明細表格 */}
            <div className="overflow-auto flex-1">
              <table className="w-full text-left text-sm relative">
                <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    {canDisburse && (
                      <th className="p-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={allVisiblePendingSelected}
                          onChange={toggleSelectAllPending}
                          className="rounded border-slate-300 text-blue-600"
                          aria-label="全選待撥款項目"
                        />
                      </th>
                    )}
                    <th className="p-3 whitespace-nowrap">申請日期</th>
                    <th className="p-3 whitespace-nowrap">分店</th>
                    <th className="p-3 whitespace-nowrap">撥款方式</th>
                    <th className="p-3 whitespace-nowrap">對象 / 申請人</th>
                    <th className="p-3 whitespace-nowrap">類別</th>
                    <th className="p-3 min-w-[180px]">說明</th>
                    <th className="p-3 text-right whitespace-nowrap">金額</th>
                    <th className="p-3 whitespace-nowrap">帳號資訊</th>
                    <th className="p-3 text-right whitespace-nowrap">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPending.length === 0 ? (
                    <tr>
                      <td colSpan={canDisburse ? 10 : 9} className="p-12 text-center text-slate-400">
                        {hasPendingFilters ? '沒有符合篩選條件的待撥款項目' : '目前沒有待撥款項目'}
                      </td>
                    </tr>
                  ) : (
                    filteredPending.map((t: any) => {
                      const isChecked = selectedPendingIds.includes(t.id);
                      const locName = LOCATIONS.find((l) => l.id === t.location)?.name || '前港店';
                      return (
                        <tr
                          key={t.id}
                          className={`transition-colors ${isChecked ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}
                        >
                          {canDisburse && (
                            <td className="p-3 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectOnePending(t.id)}
                                className="rounded border-slate-300 text-blue-600"
                                aria-label={`選取 ${t.beneficiary}`}
                              />
                            </td>
                          )}
                          <td className="p-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatDate(t.date)}
                          </td>
                          <td className="p-3 text-xs text-slate-600 whitespace-nowrap">{locName}</td>
                          <td className="p-3 whitespace-nowrap">
                            {t.payoutMethod === 'cash' ? (
                              <span className="inline-flex items-center text-emerald-700 font-semibold text-xs">
                                <Banknote size={14} className="mr-1" />
                                現金
                              </span>
                            ) : (
                              <span className="inline-flex items-center text-blue-700 font-semibold text-xs">
                                <CreditCard size={14} className="mr-1" />
                                匯款
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-slate-800">
                            <div className="font-bold">{t.beneficiary}</div>
                            {t.applicant && t.applicant !== t.beneficiary && t.applicant !== '系統製作者' && (
                              <div className="text-xs text-slate-400 mt-0.5">申請：{t.applicant}</div>
                            )}
                            {t.applicant === '系統製作者' && t.applicant !== t.beneficiary && (
                              <div className="text-xs text-slate-400 mt-0.5">申請：系統</div>
                            )}
                          </td>
                          <td className="p-3 text-xs text-slate-600 whitespace-nowrap">{t.category}</td>
                          <td className="p-3 text-slate-600 text-xs">{t.description || '-'}</td>
                          <td className="p-3 text-right font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                            {formatCurrency(t.amount)}
                          </td>
                          <td className="p-3 text-xs text-slate-500 font-mono tabular-nums">
                            {t.bankAccount || '-'}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  requestDelete(t.id);
                                }}
                                className="text-slate-400 hover:text-red-500 p-1.5 rounded transition-colors"
                                title="刪除申請"
                              >
                                <Trash2 size={16} />
                              </button>
                              {canDisburse && (
                                <button
                                  onClick={() => requestDisburse([t.id])}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Check size={14} /> 確認撥款
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {normalizedTab === 'history' && (
          <div className="bg-white rounded-xl border border-slate-200 flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* 精簡版 已撥款統計摘要列 */}
            <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <History size={14} className="text-blue-600 shrink-0" />
                  <span>已撥款合計：</span>
                  <span className="font-mono tabular-nums text-sm font-extrabold text-slate-900">
                    {formatCurrency(totalHistoryAmount)}
                  </span>
                  <span className="text-slate-500 font-normal font-mono tabular-nums">
                    ({filteredHistory.length} 筆)
                  </span>
                </div>
                <span className="hidden sm:inline text-slate-300" aria-hidden="true">|</span>
                <div className="text-slate-600">
                  待銀行勾稽：
                  <span
                    className={`font-mono tabular-nums font-bold ml-1 ${
                      unreconciledHistoryCount > 0 ? 'text-blue-700' : 'text-emerald-700'
                    }`}
                  >
                    {unreconciledHistoryCount} 筆
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500">依撥款日期由新到舊排列</div>
            </div>

            {/* 強化版歷史搜尋列（關鍵字、末五碼、月份、起訖日、分店、類別、勾稽狀態） */}
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={historyFilters.query}
                  onChange={(e) => setHistoryFilters({ ...historyFilters, query: e.target.value })}
                  placeholder="搜尋廠商／員工、說明、匯出帳號末5碼或金額..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500"
                />
              </div>
              <input
                type="month"
                title="依撥款月份快篩"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-700 outline-none"
                value={historyFilters.month}
                onChange={(e) =>
                  setHistoryFilters({ ...historyFilters, month: e.target.value, startDate: '', endDate: '' })
                }
              />
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <input
                  type="date"
                  title="撥款起始日"
                  className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-700 outline-none"
                  value={historyFilters.startDate}
                  onChange={(e) => setHistoryFilters({ ...historyFilters, startDate: e.target.value, month: '' })}
                />
                <span>~</span>
                <input
                  type="date"
                  title="撥款結束日"
                  className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-700 outline-none"
                  value={historyFilters.endDate}
                  onChange={(e) => setHistoryFilters({ ...historyFilters, endDate: e.target.value, month: '' })}
                />
              </div>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={historyFilters.location}
                onChange={(e) => setHistoryFilters({ ...historyFilters, location: e.target.value })}
              >
                <option value="">所有分店</option>
                {LOCATIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={historyFilters.category}
                onChange={(e) => setHistoryFilters({ ...historyFilters, category: e.target.value })}
              >
                <option value="">所有類別</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={historyFilters.payoutMethod}
                onChange={(e) => setHistoryFilters({ ...historyFilters, payoutMethod: e.target.value })}
              >
                <option value="">所有撥款方式</option>
                <option value="cash">現金</option>
                <option value="transfer">匯款</option>
              </select>
              <select
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 outline-none"
                value={historyFilters.reconcileStatus}
                onChange={(e) => setHistoryFilters({ ...historyFilters, reconcileStatus: e.target.value })}
              >
                <option value="">全部對帳狀態</option>
                <option value="unreconciled">已撥款 (待勾稽)</option>
                <option value="reconciled">已完成勾稽</option>
              </select>
              {hasHistoryFilters && (
                <button
                  type="button"
                  onClick={() =>
                    setHistoryFilters({
                      query: '',
                      month: '',
                      startDate: '',
                      endDate: '',
                      location: '',
                      category: '',
                      payoutMethod: '',
                      reconcileStatus: '',
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <RotateCcw size={12} />
                  清除
                </button>
              )}
            </div>

            {/* 已撥款完整明細表格 */}
            <div className="overflow-auto flex-1">
              <table className="w-full text-left text-sm relative">
                <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="p-3 whitespace-nowrap">申請日期</th>
                    <th className="p-3 whitespace-nowrap">撥款日期</th>
                    <th className="p-3 whitespace-nowrap">分店</th>
                    <th className="p-3 whitespace-nowrap">撥款方式</th>
                    <th className="p-3 whitespace-nowrap">匯出末5碼</th>
                    <th className="p-3 whitespace-nowrap">對象 / 申請人</th>
                    <th className="p-3 whitespace-nowrap">類別</th>
                    <th className="p-3 min-w-[180px]">說明</th>
                    <th className="p-3 text-right whitespace-nowrap">金額</th>
                    <th className="p-3 whitespace-nowrap">狀態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-12 text-center text-slate-400">
                        {hasHistoryFilters ? '沒有符合篩選條件的已撥款紀錄' : '目前尚無已撥款歷史紀錄'}
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((t: any) => {
                      const locName = LOCATIONS.find((l) => l.id === t.location)?.name || '前港店';
                      return (
                        <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 text-slate-500 text-xs font-mono tabular-nums whitespace-nowrap">
                            {formatDate(t.date)}
                          </td>
                          <td className="p-3 text-slate-800 font-mono tabular-nums text-xs font-bold whitespace-nowrap">
                            {formatDateTime(t.disbursementDate)}
                          </td>
                          <td className="p-3 text-xs text-slate-600 whitespace-nowrap">{locName}</td>
                          <td className="p-3 whitespace-nowrap">
                            {t.payoutMethod === 'cash' ? (
                              <span className="inline-flex items-center text-slate-600 text-xs">
                                <Banknote size={14} className="mr-1 text-emerald-600" />
                                現金
                              </span>
                            ) : (
                              <span className="inline-flex items-center text-slate-600 text-xs">
                                <CreditCard size={14} className="mr-1 text-blue-600" />
                                匯款
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-xs font-mono tabular-nums text-blue-700 font-bold whitespace-nowrap">
                            {t.outgoingAccountLast5 || '-'}
                          </td>
                          <td className="p-3 text-slate-800">
                            <span className="font-semibold">{t.beneficiary}</span>
                            {t.applicant && t.applicant !== t.beneficiary && t.applicant !== '系統製作者' && (
                              <span className="text-xs text-slate-400 ml-1">({t.applicant})</span>
                            )}
                            {t.applicant === '系統製作者' && t.applicant !== t.beneficiary && (
                              <span className="text-xs text-slate-400 ml-1">(系統)</span>
                            )}
                          </td>
                          <td className="p-3 text-slate-600 text-xs whitespace-nowrap">{t.category}</td>
                          <td className="p-3 text-slate-600 text-xs">{t.description || '-'}</td>
                          <td className="p-3 text-right font-bold text-slate-800 font-mono tabular-nums whitespace-nowrap">
                            {formatCurrency(t.amount)}
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {t.reconciled ? (
                              <span className="text-emerald-700 inline-flex items-center text-xs font-semibold">
                                <CheckCircle2 size={14} className="mr-1" />{' '}
                                {t.payoutMethod === 'cash' ? '已完成 (現金)' : '已完成'}
                              </span>
                            ) : (
                              <span className="text-blue-700 inline-flex items-center text-xs font-semibold">
                                <ArrowRight size={14} className="mr-1" /> 已撥款(待勾稽)
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {normalizedTab === 'form' && (
          <div className="max-w-4xl mx-auto w-full h-full overflow-y-auto pb-6">
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex border-b border-slate-200">
                <button
                  className={`flex-1 py-4 text-center font-medium transition-colors ${
                    activeType === 'reimbursement'
                      ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600'
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                  onClick={() => onTypeChange('reimbursement')}
                >
                  <Wallet className="inline-block mr-2 mb-1" size={18} />
                  <span className="hidden sm:inline">員工</span>代墊請款
                </button>
                <button
                  className={`flex-1 py-4 text-center font-medium transition-colors ${
                    activeType === 'invoice'
                      ? 'bg-blue-50 text-blue-600 border-b-2 border-blue-600'
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                  onClick={() => onTypeChange('invoice')}
                >
                  <Building2 className="inline-block mr-2 mb-1" size={18} />
                  <span className="hidden sm:inline">廠商</span>匯款申請
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-4 lg:p-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-2">所屬分店</label>
                    <div className="flex gap-4 p-3 border border-slate-300 rounded-lg bg-white">
                      {LOCATIONS.map((loc) => (
                        <label key={loc.id} className="flex items-center cursor-pointer">
                          <input
                            type="radio"
                            name="location"
                            value={loc.id}
                            checked={form.location === loc.id}
                            onChange={(e) => setForm({ ...form, location: e.target.value })}
                            className="w-4 h-4 text-blue-600"
                          />
                          <span className="ml-2 text-sm text-slate-700 flex items-center">
                            <MapPin size={16} className="mr-1" /> {loc.name}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      {activeType === 'reimbursement' ? '申請人/代墊人' : '廠商名稱'}
                    </label>
                    {activeType === 'reimbursement' ? (
                      <select
                        required
                        className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                        value={form.beneficiary}
                        onChange={(e) => setForm({ ...form, beneficiary: e.target.value })}
                      >
                        <option value="" disabled>
                          請選擇員工
                        </option>
                        {STAFF_MEMBERS.map((member) => (
                          <option key={member} value={member}>
                            {member}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        required
                        type="text"
                        className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        placeholder="例如：Apeks 台灣總代"
                        value={form.beneficiary}
                        onChange={(e) => setForm({ ...form, beneficiary: e.target.value })}
                      />
                    )}
                  </div>

                  {activeType === 'invoice' && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">申請人 (員工)</label>
                      <select
                        required
                        className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                        value={form.applicant}
                        onChange={(e) => setForm({ ...form, applicant: e.target.value })}
                      >
                        <option value="" disabled>
                          請選擇申請員工
                        </option>
                        {STAFF_MEMBERS.map((member) => (
                          <option key={member} value={member}>
                            {member}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">費用類別</label>
                    <select
                      className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">金額</label>
                    <input
                      required
                      type="number"
                      className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono tabular-nums"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      {activeType === 'invoice' ? '申請日期' : '發生日期'}
                    </label>
                    <input
                      type="date"
                      className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                  </div>
                  {activeType === 'invoice' && (
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-slate-700 mb-2">廠商匯款帳號</label>
                      <input
                        type="text"
                        className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                        placeholder="銀行代碼+帳號 (選填)"
                        value={form.bankAccount}
                        onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                      />
                    </div>
                  )}
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-2">詳細說明/用途</label>
                    <textarea
                      className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none h-24 resize-none"
                      placeholder="例如：龍洞店 2/1 船潛費用 (5人)"
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-lg font-bold transition-all flex items-center justify-center"
                  >
                    <FileText className="mr-2" size={18} /> 送出申請
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
