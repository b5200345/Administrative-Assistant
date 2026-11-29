import React, { useState, useMemo } from 'react';
import { Upload, Building2, FileSpreadsheet, CheckCircle2, Check, Trash2, AlertTriangle } from 'lucide-react';
import { generateId, formatCurrency, smartCategorize } from '../utils/helpers';
import { BANK_ACCOUNTS, INCOME_CATEGORIES, EXPENSE_CATEGORIES } from '../utils/constants';
import { AlertModal } from './Shared';

const buildRecordSignature = (dateStr: string, bankId: string, amount: number, description: string) => {
  const normDate = (dateStr || '').replace(/\//g, '-').slice(0, 10);
  const normDesc = (description || '').trim().replace(/\s+/g, ' ');
  return `${normDate}|${bankId}|${amount}|${normDesc}`;
};

export const BankImport = ({ onImport, existingBankRecords = [], currentUser }: any) => {
  const [rawText, setRawText] = useState('');
  const [selectedBank, setSelectedBank] = useState(BANK_ACCOUNTS[0].id);
  const [importTargetBank, setImportTargetBank] = useState(BANK_ACCOUNTS[0].id);
  const [parsedData, setParsedData] = useState<any[]>([]);
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string } | null>(null);

  const existingSignatures = useMemo(() => {
    const set = new Set<string>();
    (existingBankRecords || []).forEach((r: any) => {
      set.add(buildRecordSignature(r.date, r.source || '', Number(r.amount || 0), r.description || ''));
    });
    return set;
  }, [existingBankRecords]);

  const handleParse = () => {
    if (!rawText.trim()) return;

    const rows = rawText.split('\n').filter(row => row.trim() !== '');
    const newRecords: any[] = [];

    rows.forEach(row => {
      const parts = row.trim().split(/\s+/);

      if (parts.length >= 3) {
        const dateStr = parts[0];
        if (!/^\d{4}[\/\-]\d{2}[\/\-]\d{2}/.test(dateStr)) return;

        const amountStr = parts[1];
        const amount = parseFloat(amountStr.replace(/,/g, ''));
        const accountInfo = parts[2];
        const descText = parts.slice(3).join(' ');

        let finalDesc = descText;
        if (accountInfo && accountInfo !== '-') {
          finalDesc = `[${accountInfo}] ${descText}`;
        } else if (!descText) {
          finalDesc = accountInfo;
        }

        const potentialCat = parts.length >= 5 ? parts[4] : descText;
        const suggestedCategory = smartCategorize(potentialCat);

        let isLinePay = false;
        if (selectedBank === 'ctbc' && accountInfo.includes('國泰世華商業銀') && !descText.trim()) {
          isLinePay = true;
          finalDesc = '[Line Pay 撥款] 國泰世華商業銀';
        }

        const numericDigits = accountInfo.replace(/\D/g, '');
        const accountLast5 = numericDigits.length >= 5 ? numericDigits.slice(-5) : '';

        newRecords.push({
          id: generateId(),
          date: dateStr,
          amount: isNaN(amount) ? 0 : amount,
          description: finalDesc.trim(),
          accountInfo: accountInfo !== '-' ? accountInfo : '',
          accountLast5,
          source: selectedBank,
          matchedTransactionId: null,
          matchedTransactionIds: [],
          importedAt: new Date().toISOString(),
          suggestedCategory: isLinePay ? 'Line Pay 撥款' : suggestedCategory,
        });
      }
    });

    setImportTargetBank(selectedBank);
    setParsedData(newRecords);
  };

  // 即時偵測：哪些列與既有資料庫或本次貼上內容重複
  const duplicateFlags = useMemo(() => {
    const seenInBatch = new Set<string>();
    return parsedData.map(row => {
      const sig = buildRecordSignature(row.date, importTargetBank, row.amount, row.description);
      const isDupExisting = existingSignatures.has(sig);
      const isDupInBatch = seenInBatch.has(sig);
      seenInBatch.add(sig);
      return {
        isDuplicate: isDupExisting || isDupInBatch,
        reason: isDupExisting ? '與系統已匯入資料重複' : isDupInBatch ? '與本批次上方列重複' : '',
      };
    });
  }, [parsedData, importTargetBank, existingSignatures]);

  const duplicateCount = useMemo(
    () => duplicateFlags.filter(f => f.isDuplicate).length,
    [duplicateFlags]
  );

  const handleRemoveDuplicates = () => {
    setParsedData(prev => prev.filter((_, idx) => !duplicateFlags[idx]?.isDuplicate));
  };

  const handleConfirmImport = () => {
    const hasPendingConfirmation = parsedData.some(row => row.suggestedCategory === '待確認');

    if (hasPendingConfirmation) {
      setAlertModal({ isOpen: true, message: '匯入資料中包含「待確認」的項目，請先完成分類後再進行匯入。' });
      return;
    }

    const dataToImport = parsedData.map(row => ({
      ...row,
      source: importTargetBank,
    }));
    onImport(dataToImport);
    setParsedData([]);
    setRawText('');
    setAlertModal({
      isOpen: true,
      message: `成功匯入 ${dataToImport.length} 筆資料至 ${BANK_ACCOUNTS.find(b => b.id === importTargetBank)?.name}`,
    });
  };

  const handleDeletePreview = (idx: number) => {
    setParsedData(prev => prev.filter((_, i) => i !== idx));
  };

  const handleCategoryChange = (idx: number, newCategory: string) => {
    setParsedData(prev => prev.map((row, i) => (i === idx ? { ...row, suggestedCategory: newCategory } : row)));
  };

  if (currentUser.role.id === 'helper') {
    return (
      <div className="h-full bg-slate-50 p-4 md:p-8 flex items-center justify-center">
        <div className="text-center text-slate-500">您沒有權限存取此頁面。</div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-5 p-4 md:p-6 bg-slate-50 overflow-y-auto">
      <div className="bg-white p-5 rounded-xl border border-slate-200">
        <h2 className="text-base font-bold text-slate-800 mb-4 flex items-center">
          <Upload className="mr-2 text-blue-600" size={18} /> 銀行明細匯入
        </h2>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="flex-1">
            <label className="block text-xs font-bold text-slate-500 mb-2">1. 選擇匯入帳戶</label>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {BANK_ACCOUNTS.map(bank => (
                <button
                  key={bank.id}
                  onClick={() => {
                    setSelectedBank(bank.id);
                    setImportTargetBank(bank.id);
                  }}
                  className={`p-2.5 rounded-lg border text-sm font-bold flex items-center justify-center transition-colors whitespace-nowrap ${
                    selectedBank === bank.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Building2 size={15} className="mr-2" />
                  {bank.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5">
          <label className="block text-xs font-bold text-slate-500 mb-2">
            2. 貼上明細資料
            <span className="text-xs font-normal text-slate-400 ml-2">(日期 金額 帳號/末五碼 說明 費用類別)</span>
          </label>
          <textarea
            className="w-full h-32 p-3.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm bg-slate-50"
            placeholder={`範例格式：\n2026/02/03\t10,000\t12345\t摘要說明\t教學收入\n2026/02/04\t-5,000\t備註\t零用金\t其他`}
            value={rawText}
            onChange={e => setRawText(e.target.value)}
          />
          <div className="mt-3 flex justify-end">
            <button
              onClick={handleParse}
              disabled={!rawText}
              className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg text-sm font-bold transition-colors disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center whitespace-nowrap"
            >
              <FileSpreadsheet size={16} className="mr-2" />
              解析資料
            </button>
          </div>
        </div>
      </div>

      {parsedData.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex-1 flex flex-col min-h-[400px]">
          <div className="p-4 border-b border-slate-200 flex flex-wrap justify-between items-center bg-slate-50 gap-3">
            <div className="flex items-center gap-3">
              <h3 className="font-bold text-slate-800 flex items-center text-sm">
                <CheckCircle2 className="mr-2 text-emerald-500" size={18} />
                預覽匯入結果 ({parsedData.length} 筆)
              </h3>
              {duplicateCount > 0 && (
                <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                  <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                  <span>偵測到 {duplicateCount} 筆疑似重複</span>
                  <button
                    onClick={handleRemoveDuplicates}
                    className="font-bold underline text-amber-900 hover:text-rose-700 whitespace-nowrap"
                  >
                    一鍵移除重複
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center">
                <label className="text-xs font-bold text-slate-600 mr-2 whitespace-nowrap">匯入至：</label>
                <select
                  className="p-2 border border-slate-300 rounded-lg text-xs font-bold bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  value={importTargetBank}
                  onChange={e => setImportTargetBank(e.target.value)}
                >
                  {BANK_ACCOUNTS.map(bank => (
                    <option key={bank.id} value={bank.id}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleConfirmImport}
                disabled={parsedData.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-lg text-sm font-bold transition-colors flex items-center whitespace-nowrap disabled:opacity-50"
              >
                <Check size={16} className="mr-1.5" />
                確認匯入系統
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="p-3 w-14 text-center">移除</th>
                  <th className="p-3">日期</th>
                  <th className="p-3">來源帳戶</th>
                  <th className="p-3">摘要/說明</th>
                  <th className="p-3">智慧分類</th>
                  <th className="p-3 text-right">金額</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsedData.map((row, idx) => {
                  const dup = duplicateFlags[idx];
                  return (
                    <tr key={idx} className={dup?.isDuplicate ? 'bg-amber-50/70' : 'hover:bg-blue-50/50'}>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleDeletePreview(idx)}
                          className="text-slate-400 hover:text-rose-600 transition-colors"
                          title="刪除此列"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                      <td className="p-3 font-mono tabular-nums text-slate-600 text-xs">{row.date}</td>
                      <td className="p-3 text-xs font-semibold text-blue-700 whitespace-nowrap">
                        {BANK_ACCOUNTS.find(b => b.id === importTargetBank)?.name}
                      </td>
                      <td className="p-3 text-slate-700 text-xs">
                        <div>{row.description}</div>
                        {dup?.isDuplicate && (
                          <div className="text-[11px] font-semibold text-amber-700 mt-0.5">{dup.reason}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <select
                          className={`p-1.5 border rounded text-xs font-bold outline-none ${
                            row.suggestedCategory === '待確認'
                              ? 'border-rose-300 text-rose-700 bg-rose-50'
                              : row.suggestedCategory === 'Line Pay 撥款'
                              ? 'border-green-300 text-green-700 bg-green-50'
                              : 'border-slate-300 text-slate-600 bg-slate-50'
                          }`}
                          value={row.suggestedCategory}
                          onChange={e => handleCategoryChange(idx, e.target.value)}
                        >
                          <option value="待確認">待確認 (需人工對帳)</option>
                          <option value="Line Pay 撥款">Line Pay 撥款</option>
                          <optgroup label="收入類別">
                            {INCOME_CATEGORIES.filter(c => c !== '待確認').map(c => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="支出類別">
                            {EXPENSE_CATEGORIES.map(c => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </td>
                      <td
                        className={`p-3 text-right font-mono tabular-nums font-bold ${
                          row.amount > 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {alertModal && <AlertModal isOpen={alertModal.isOpen} message={alertModal.message} onClose={() => setAlertModal(null)} />}
    </div>
  );
};

