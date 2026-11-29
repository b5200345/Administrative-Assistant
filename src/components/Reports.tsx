import React, { useState, useMemo } from 'react';
import { Download, AlertCircle, MapPin, Calculator, PieChart, TrendingUp, FileText, Banknote, BarChart3, Lock, Eye, EyeOff, Search, Printer, FileX2 } from 'lucide-react';
import { formatCurrency, formatPercent, formatDate, getExpenseType, hasPermission, generateId } from '../utils/helpers';
import { LOCATIONS, PAYMENT_METHODS, ROLES } from '../utils/constants';
import { PaymentBreakdown, SensitiveValue } from './Shared';
import { InvoicePayload, loadInvoiceRollConfig } from '../utils/invoicePrinter';
import { InvoicePrintPreview } from './InvoicePrintPreview';

export const Reports = ({ transactions, bankRecords, payrolls, currentUser, onAddTransaction, onVoidInvoice, onGoToReconcile }: any) => {
  const [reportTab, setReportTab] = useState('daily');
  const [dailyFilterLoc, setDailyFilterLoc] = useState('qiangang'); 
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [dailySearchQuery, setDailySearchQuery] = useState('');
  const [viewByDisbursement, setViewByDisbursement] = useState(false); 
  const [onlyConfirmedCashflow, setOnlyConfirmedCashflow] = useState(false);
  const [isSensitiveVisible, setIsSensitiveVisible] = useState(false); 

  const [cashRegisterState, setCashRegisterState] = useState<any>({ qiangang: '', longdong: '' });
  const [selectedWeekStart, setSelectedWeekStart] = useState(() => {
     const d = new Date();
     const day = d.getDay() || 7; 
     if(day !== 1) d.setHours(-24 * (day - 1));
     return d.toISOString().split('T')[0];
  });
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [annualTax, setAnnualTax] = useState('');
  
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string } | null>(null);
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundMode, setRefundMode] = useState<'same_day' | 'expense_request'>('same_day');
  const [refundPayoutMethod, setRefundPayoutMethod] = useState<'transfer' | 'cash'>('transfer');
  const [voidTargetInvoice, setVoidTargetInvoice] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('客戶退換貨／開立錯誤');
  const [reprintPayload, setReprintPayload] = useState<InvoicePayload | null>(null);
  const [reprintLoc, setReprintLoc] = useState<string>('qiangang');

  const processedTransactions = useMemo(() => {
    return transactions
      .filter((t: any) => {
        if (!onlyConfirmedCashflow) return true;
        return Boolean(t.reconciled) || t.method === 'cash' || t.payoutMethod === 'cash';
      })
      .map((t: any) => {
        if (t.type === 'income' && t.method === 'line_pay') {
          const fee = t.fee !== undefined ? t.fee : Math.round(t.amount * 0.022);
          const businessTax = t.businessTax !== undefined ? t.businessTax : Math.round(fee * 0.05);
          return { ...t, fee, businessTax };
        }
        return t;
      });
  }, [transactions, onlyConfirmedCashflow]);

  const handleRefund = (t: any) => {
    setRefundTarget(t);
    // Auto-select mode based on date
    const txDate = new Date(t.date).toDateString();
    const today = new Date().toDateString();
    setRefundMode(txDate === today ? 'same_day' : 'expense_request');
  };

  const confirmRefund = () => {
    if (refundTarget) {
      // Calculate Net Amount for Line Pay
      const isLinePay = refundTarget.method === 'line_pay';
      const grossAmount = refundTarget.amount;
      const fee = refundTarget.fee || 0;
      const tax = refundTarget.businessTax || 0;
      const netAmount = isLinePay ? (grossAmount - fee - tax) : grossAmount;
      const ratio = (isLinePay && grossAmount) ? (netAmount / grossAmount) : 1;

      if (refundMode === 'same_day') {
        const refundTx = {
          ...refundTarget,
          id: generateId(),
          originalTxId: refundTarget.id,
          amount: -netAmount,
          fee: isLinePay ? 0 : (refundTarget.fee ? -refundTarget.fee : 0),
          businessTax: isLinePay ? 0 : (refundTarget.businessTax ? -refundTarget.businessTax : 0),
          details: refundTarget.details ? refundTarget.details.map((d: any) => ({ 
            ...d, 
            price: Math.round(-d.price * ratio), 
            unitPrice: d.unitPrice ? Math.round(-d.unitPrice * ratio) : Math.round(-(d.price / (d.quantity || 1)) * ratio),
            item: `[退款] ${d.item}` 
          })) : undefined,
          description: `[退款] ${refundTarget.description || refundTarget.item || ''}`,
          date: new Date().toISOString(),
          createdBy: currentUser ? (currentUser.role.id === 'creator' ? '結帳人員' : currentUser.name) : '系統',
        };
        if (onAddTransaction) {
          onAddTransaction(refundTx);
        }
        setAlertModal({ isOpen: true, message: '當日退款紀錄已成功建立' });
      } else {
        const expenseTx = {
          id: generateId(),
          type: 'expense',
          subType: 'reimbursement',
          status: 'pending_approval',
          date: new Date().toISOString(),
          amount: netAmount,
          beneficiary: refundTarget.customer || refundTarget.beneficiary || '客戶退款',
          category: '學員退款',
          description: `[退款申請] 原交易: ${refundTarget.description || refundTarget.item || ''}`,
          applicant: currentUser ? currentUser.name : '系統',
          originalTxId: refundTarget.id,
          payoutMethod: refundPayoutMethod,
          location: refundTarget.location || 'qiangang',
        };
        if (onAddTransaction) {
          onAddTransaction(expenseTx);
        }
        setAlertModal({ isOpen: true, message: '退款申請已送出，請至「費用申請」進行審核與撥款' });
      }
      setRefundTarget(null);
    }
  };

  const isRefunded = (t: any) => processedTransactions.some((tx: any) => tx.originalTxId === t.id);

  const handleExportReport = () => {
     let exportData: any[] = [];
     let filename = '';

     if (reportTab === 'daily') {
         exportData = dailyData;
         filename = `日帳務_${selectedDate}_${dailyFilterLoc}`;
     } else if (reportTab === 'weekly') {
         exportData = weeklyData;
         filename = `周帳務_${selectedWeekStart}`;
     } else if (reportTab === 'monthly') {
         exportData = monthlyData;
         filename = `月帳務_${selectedMonth}`;
     } else {
         exportData = yearlyData;
         filename = `年帳務_${selectedYear}`;
     }

     if (exportData.length === 0) {
         setAlertModal({ isOpen: true, message: '當前區間無資料可匯出' });
         return;
     }

     const headers = ['日期', '客戶/學員', '付款方式', '項目類別', '品項名稱', '金額', '手續費', '營業稅', '實收', '發票號碼', '買受人統編', '發票狀態', '結帳人員/建立者', '地點'];
     
     const formatInvStatus = (status?: string) => {
         if (status === 'issued') return '已開立';
         if (status === 'voided') return '已作廢';
         if (status === 'print_failed') return '待補印';
         if (status === 'skipped') return '未開立';
         return '-';
     };

     const rows: any[] = [];
     exportData.forEach(t => {
         const baseRow = [
             formatDate(t.date),
             t.customer || t.beneficiary || '-',
             (t.method || t.payoutMethod) === 'cash' ? '現金' : ((t.method || t.payoutMethod) === 'transfer' ? '匯款' : 'Line Pay'),
             t.invoiceNumber || '-',
             t.buyerTaxId || '-',
             formatInvStatus(t.invoiceStatus),
             t.createdBy === '系統製作者' ? '結帳人員' : (t.createdBy || '-'),
             LOCATIONS.find(l => l.id === t.location)?.name || '-'
         ];

         if (t.details && t.details.length > 0) {
             t.details.forEach((d: any) => {
                 const detailFee = t.fee ? Math.round(t.fee * (d.price / t.amount)) : 0;
                 const detailTax = t.businessTax ? Math.round(t.businessTax * (d.price / t.amount)) : 0;
                 const detailActual = d.price - detailFee - detailTax;
                 rows.push([
                     ...baseRow.slice(0, 3),
                     d.category, 
                     `"${(d.item || '').replace(/"/g, '""')}"`,
                     t.type === 'expense' ? -d.price : d.price, 
                     detailFee, 
                     detailTax,
                     t.type === 'expense' ? -d.price : detailActual,
                     ...baseRow.slice(3) 
                 ]);
             });
         } else {
             const actual = t.amount - (t.fee || 0) - (t.businessTax || 0);
             rows.push([
                 ...baseRow.slice(0, 3),
                 t.category,
                 `"${(t.description || t.item || '').replace(/"/g, '""')}"`,
                 t.type === 'expense' ? -t.amount : t.amount,
                 t.fee || 0,
                 t.businessTax || 0,
                 t.type === 'expense' ? -t.amount : actual,
                 ...baseRow.slice(3) 
             ]);
         }
     });

     const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
     const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
     const url = URL.createObjectURL(blob);
     const link = document.createElement('a');
     link.href = url;
     link.setAttribute('download', `iDiving_${filename}.csv`);
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
  };

  const getPayrollExpense = (periodPrefix: string) => {
      if (!payrolls) return 0;
      return payrolls
        .filter((p: any) => p.month.startsWith(periodPrefix))
        .reduce((sum: number, p: any) => {
          const payableSalary = (p.baseSalary || 0) + (p.positionAllowance || 0) + (p.specialTask || 0) + (p.seniorityBonus || 0) + (p.teachingBonus || 0) + (p.leadingBonus || 0);
          return sum + payableSalary;
        }, 0);
  };

  const processFinancials = (data: any[], payrollExpense: number = 0) => {
      let income = 0;
      let cogs = 0;
      let opex = payrollExpense;
      let confirmedIncome = 0;
      let pendingReconcileIncome = 0;
      let pendingReconcileExpense = 0;
      let incomeByMethod: any = { cash: 0, transfer: 0, line_pay: 0 };
      const catBreakdown: any = {};
      
      if (payrollExpense > 0) {
          catBreakdown['員工支出'] = -payrollExpense;
      }

      data.forEach(t => {
          const isConfirmed = Boolean(t.reconciled) || t.method === 'cash' || t.payoutMethod === 'cash';

          if (t.type === 'income') {
              const isLinePay = t.method === 'line_pay';
              const netAmount = isLinePay ? (t.amount - (t.fee || 0) - (t.businessTax || 0)) : t.amount;

              income += netAmount;
              if (isConfirmed) confirmedIncome += netAmount;
              else pendingReconcileIncome += netAmount;

              if(incomeByMethod[t.method] !== undefined) {
                  incomeByMethod[t.method] += netAmount;
              }
              if (!catBreakdown[t.category]) catBreakdown[t.category] = 0;
              catBreakdown[t.category] += netAmount;
              
              if (t.fee && !isLinePay) {
                  opex += t.fee;
                  if (!catBreakdown['金流手續費']) catBreakdown['金流手續費'] = 0;
                  catBreakdown['金流手續費'] -= t.fee;
              }
              if (t.businessTax && !isLinePay) {
                  opex += t.businessTax;
                  if (!catBreakdown['營業稅']) catBreakdown['營業稅'] = 0;
                  catBreakdown['營業稅'] -= t.businessTax;
              }
          }
              if (t.type === 'expense') {
              const expType = getExpenseType(t.category);
              if (expType === 'COGS') cogs += t.amount;
              else if (expType === 'OPEX') opex += t.amount;

              if (!isConfirmed) pendingReconcileExpense += t.amount;
              
              if (!catBreakdown[t.category]) catBreakdown[t.category] = 0;
              catBreakdown[t.category] -= t.amount;
          }
      });
      
      const grossProfit = income - cogs;
      const operatingIncome = grossProfit - opex;
      const grossMargin = income > 0 ? (grossProfit / income) : 0;

      return {
        income,
        cogs,
        opex,
        grossProfit,
        operatingIncome,
        grossMargin,
        incomeByMethod,
        catBreakdown,
        confirmedIncome,
        pendingReconcileIncome,
        pendingReconcileExpense,
      };
  };
  
  const renderSimpleDashboard = (summary: any, titlePrefix: string) => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 text-center">
            <p className="text-slate-500 text-xs font-bold mb-1.5">{titlePrefix}總收入</p>
            <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">{formatCurrency(summary.income)}</p>
            <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                已對帳確認 {formatCurrency(summary.confirmedIncome)} · 待銀行勾稽 {formatCurrency(summary.pendingReconcileIncome)}
            </p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 text-center">
            <p className="text-slate-500 text-xs font-bold mb-1.5">{titlePrefix}總支出</p>
            <p className="text-2xl font-bold text-rose-600 font-mono tabular-nums">{formatCurrency(summary.cogs + summary.opex)}</p>
            <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                {summary.pendingReconcileExpense > 0
                  ? `含待核對支出 ${formatCurrency(summary.pendingReconcileExpense)}`
                  : '所有匯款支出皆已確認'}
            </p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 text-center">
            <p className="text-slate-500 text-xs font-bold mb-1.5">{titlePrefix}淨利</p>
            <p className="text-2xl font-bold text-blue-700 font-mono tabular-nums">{formatCurrency(summary.income - (summary.cogs + summary.opex))}</p>
            <p className="text-[11px] text-slate-400 mt-1.5">
                {onlyConfirmedCashflow ? '僅統計現金與已銀行勾稽項目' : '含已立帳之現金／匯款／Line Pay'}
            </p>
        </div>
    </div>
  );

  const dailyData = useMemo(() => processedTransactions.filter((t: any) => {
        let txDate = t.date;
        if (viewByDisbursement && t.type === 'expense' && t.disbursementDate) txDate = t.disbursementDate;
        const matchDateAndLoc = txDate.startsWith(selectedDate) && (t.location === dailyFilterLoc || (!t.location && dailyFilterLoc==='qiangang'));
        if (!matchDateAndLoc) return false;
        const q = dailySearchQuery.trim().toLowerCase();
        if (!q) return true;
        const invMatch = (t.invoiceNumber || '').toLowerCase().includes(q);
        const custMatch = (t.customer || t.beneficiary || '').toLowerCase().includes(q);
        const descMatch = (t.description || t.item || '').toLowerCase().includes(q);
        const last5Match = (t.remittanceLast5 || t.outgoingAccountLast5 || '').toLowerCase().includes(q);
        const detailMatch = Array.isArray(t.details) && t.details.some((d: any) => (d.item || '').toLowerCase().includes(q));
        return invMatch || custMatch || descMatch || last5Match || detailMatch;
  }), [processedTransactions, selectedDate, dailyFilterLoc, viewByDisbursement, dailySearchQuery]);

  const handleOpenInvoiceReprint = (tx: any) => {
      if (!tx.invoiceNumber) return;
      const related = processedTransactions.filter((p: any) => p.invoiceNumber === tx.invoiceNumber);
      const locId = tx.location || 'qiangang';
      const cfg = loadInvoiceRollConfig(locId);
      const items = related.flatMap((r: any) => {
          if (Array.isArray(r.details) && r.details.length > 0) {
              return r.details.map((d: any) => ({
                  name: d.item,
                  category: d.category,
                  quantity: d.quantity || 1,
                  unitPrice: d.unitPrice || d.price,
                  amount: d.price,
              }));
          }
          return [{
              name: r.description || r.item || r.category,
              category: r.category,
              quantity: 1,
              unitPrice: r.amount,
              amount: r.amount,
          }];
      });
      const paymentNames = Array.from(new Set(related.map((r: any) => PAYMENT_METHODS.find(m => m.id === r.method)?.name || r.method)));
      setReprintLoc(locId);
      setReprintPayload({
          invoiceNumber: tx.invoiceNumber,
          issuedAt: tx.invoiceIssuedAt || tx.date,
          locationId: locId,
          locationName: LOCATIONS.find(l => l.id === locId)?.name || locId,
          storeTitle: cfg.storeTitle,
          storeTaxId: cfg.storeTaxId,
          storeAddress: cfg.storeAddress,
          buyerTaxId: tx.buyerTaxId || undefined,
          customer: tx.customer || '散客',
          cashier: tx.createdBy || '櫃台',
          items,
          totalAmount: related.reduce((s: number, r: any) => s + (r.amount || 0), 0),
          paymentSummary: paymentNames.join(' + '),
      });
  };

  const confirmVoidInvoice = async () => {
      if (!voidTargetInvoice || !onVoidInvoice) return;
      await onVoidInvoice(voidTargetInvoice, voidReason.trim() || '報表手動註記作廢');
      setAlertModal({ isOpen: true, message: `已將發票 ${voidTargetInvoice} 註記為作廢。` });
      setVoidTargetInvoice(null);
  };

  const dailySummary = useMemo(() => {
     const financials = processFinancials(dailyData, 0);
     let systemCash = 0;
     dailyData.forEach((t: any) => { if(t.type==='income' && t.method==='cash') systemCash += t.amount; });
     return { ...financials, systemCash };
  }, [dailyData]);
  
  const cashDiff = useMemo(() => {
      const actual = cashRegisterState[dailyFilterLoc];
      if (actual === '') return null;
      return parseInt(actual) - dailySummary.systemCash;
  }, [cashRegisterState, dailyFilterLoc, dailySummary.systemCash]);

  const weeklyData = useMemo(() => {
      const start = new Date(selectedWeekStart);
      const end = new Date(start); end.setDate(end.getDate() + 6); end.setHours(23, 59, 59, 999);
      return processedTransactions.filter((t: any) => { const d = new Date(t.date); return d >= start && d <= end; });
  }, [processedTransactions, selectedWeekStart]);

  const weeklySummary = useMemo(() => processFinancials(weeklyData, 0), [weeklyData]);

  const monthlyData = useMemo(() => processedTransactions.filter((t: any) => t.date.startsWith(selectedMonth)), [processedTransactions, selectedMonth]);
  const monthlySummary = useMemo(() => processFinancials(monthlyData, getPayrollExpense(selectedMonth)), [monthlyData, selectedMonth, payrolls]);

  const yearlyData = useMemo(() => processedTransactions.filter((t: any) => t.date.startsWith(selectedYear)), [processedTransactions, selectedYear]);
  const yearlySummary = useMemo(() => {
      const payrollExp = getPayrollExpense(selectedYear);
      const financials = processFinancials(yearlyData, payrollExp);
      const monthlyStats = Array(12).fill(0).map(() => ({ income: 0, expense: 0, net: 0 }));
      
      if (payrolls) {
          payrolls.forEach((p: any) => {
              if (p.month.startsWith(selectedYear)) {
                  const m = parseInt(p.month.split('-')[1], 10) - 1;
                  const payableSalary = (p.baseSalary || 0) + (p.positionAllowance || 0) + (p.specialTask || 0) + (p.seniorityBonus || 0) + (p.teachingBonus || 0) + (p.leadingBonus || 0);
                  monthlyStats[m].expense += payableSalary;
              }
          });
      }

      yearlyData.forEach((t: any) => {
          const m = new Date(t.date).getMonth();
          if(t.type === 'income') {
              const isLinePay = t.method === 'line_pay';
              const netAmount = isLinePay ? (t.amount - (t.fee || 0) - (t.businessTax || 0)) : t.amount;
              monthlyStats[m].income += netAmount;
              
              if(t.fee && !isLinePay) monthlyStats[m].expense += t.fee;
              if(t.businessTax && !isLinePay) monthlyStats[m].expense += t.businessTax;
          } else {
              monthlyStats[m].expense += t.amount;
          }
      });

      monthlyStats.forEach(stat => {
          stat.net = stat.income - stat.expense;
      });

      return { ...financials, monthlyStats };
  }, [yearlyData, selectedYear, payrolls]);

  const yearlyNetIncome = useMemo(() => {
      const tax = parseFloat(annualTax) || 0;
      return yearlySummary.operatingIncome - tax;
  }, [yearlySummary, annualTax]);

  const unmatchedBankDeposits = useMemo(() => {
     return bankRecords
       .filter((r: any) => !r.matchedTransactionId && r.amount > 0)
       .reduce((sum: number, r: any) => sum + r.amount, 0);
  }, [bankRecords]);

  const renderFinancialDashboard = (summary: any) => (
      <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <p className="text-slate-500 text-xs font-bold mb-1">營業收入 (Revenue)</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">{formatCurrency(summary.income)}</p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    已對帳 {formatCurrency(summary.confirmedIncome)} · 待對帳 {formatCurrency(summary.pendingReconcileIncome)}
                  </p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <p className="text-slate-500 text-xs font-bold mb-1">營業成本 (COGS)</p>
                  <p className="text-2xl font-bold text-rose-600 font-mono tabular-nums">{formatCurrency(summary.cogs)}</p>
              </div>
              <div className="bg-white p-5 rounded-xl border border-blue-200 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-2 opacity-10"><BarChart3 size={48} className="text-blue-500"/></div>
                  <p className="text-blue-700 text-xs font-bold mb-1">毛利 (Gross Profit)</p>
                  <p className="text-2xl font-bold text-blue-800 font-mono tabular-nums">{formatCurrency(summary.grossProfit)}</p>
                  <p className="text-xs text-blue-500 mt-1 font-bold font-mono tabular-nums">毛利率: {formatPercent(summary.grossMargin)}</p>
              </div>
              <div className="bg-slate-900 p-5 rounded-xl relative overflow-hidden group cursor-pointer" onClick={() => setIsSensitiveVisible(!isSensitiveVisible)}>
                  <div className="absolute top-3 right-3 text-slate-500 group-hover:text-white transition-colors">
                      {isSensitiveVisible ? <EyeOff size={18}/> : <Eye size={18}/>}
                  </div>
                  <p className="text-slate-400 text-xs font-bold mb-1 flex items-center">
                      <Lock size={12} className="mr-1"/> 營業利益 (Operating Income)
                  </p>
                  <div className="text-2xl font-bold text-white font-mono tabular-nums mt-1">
                      <SensitiveValue value={summary.operatingIncome} isVisible={isSensitiveVisible} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">扣除營業費用 {formatCurrency(summary.opex)}</p>
              </div>
          </div>
          
          <PaymentBreakdown methods={summary.incomeByMethod} />
      </div>
  );

  return (
    <div className="h-full flex flex-col bg-slate-50">
       <div className="flex flex-wrap gap-2 mb-3 shrink-0 items-center justify-between">
         <div className="flex gap-2 overflow-x-auto pb-1">
            {['daily', 'weekly', 'monthly', 'yearly'].map(tab => {
                 let minRoleForTab = ROLES.HELPER;
                 if (tab === 'weekly') minRoleForTab = ROLES.STAFF;
                 if (tab === 'monthly') minRoleForTab = ROLES.MANAGER;
                 if (tab === 'yearly') minRoleForTab = ROLES.ADMIN;

                 if (!hasPermission(currentUser.role, minRoleForTab)) return null;

                 return (
                     <button
                        key={tab}
                        onClick={() => setReportTab(tab)}
                        className={`px-4 py-2 rounded-lg font-bold text-xs capitalize whitespace-nowrap transition-colors ${
                            reportTab === tab 
                            ? 'bg-blue-600 text-white' 
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                     >
                        {tab === 'daily' && '日帳務 (結帳)'}
                        {tab === 'weekly' && '周帳務'}
                        {tab === 'monthly' && '月帳務'}
                        {tab === 'yearly' && '年度總帳'}
                     </button>
                 );
             })}
         </div>
         
         <div className="flex flex-wrap items-center gap-2">
           <div className="flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-lg">
             <button
               onClick={() => setOnlyConfirmedCashflow(false)}
               className={`px-2.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                 !onlyConfirmedCashflow ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
               }`}
             >
               全部帳務
             </button>
             <button
               onClick={() => setOnlyConfirmedCashflow(true)}
               className={`px-2.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                 onlyConfirmedCashflow ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
               }`}
             >
               僅已對帳確認
             </button>
           </div>

           <button 
              onClick={handleExportReport}
              className="flex items-center bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 rounded-lg font-bold text-xs transition-colors whitespace-nowrap"
           >
              <Download size={15} className="mr-1.5"/> 匯出明細
           </button>
         </div>
      </div>
      
      {unmatchedBankDeposits > 0 && (
          <div className="mb-3 bg-amber-50 border border-amber-200 px-4 py-2.5 rounded-lg flex justify-between items-center text-amber-900 text-xs">
             <div className="flex items-center">
                <AlertCircle size={16} className="mr-2 text-amber-600 shrink-0" />
                <span>
                  <strong className="font-bold">提醒：</strong>仍有{' '}
                  <span className="font-mono tabular-nums font-bold">{formatCurrency(unmatchedBankDeposits)}</span>{' '}
                  的銀行入帳尚未完成勾稽歸戶
                </span>
             </div>
             {onGoToReconcile && (
               <button
                 onClick={onGoToReconcile}
                 className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
               >
                 前往勾稽
               </button>
             )}
          </div>
      )}

      <div className="flex-1 overflow-y-auto">

         {reportTab === 'daily' && (
             <div className="flex flex-col gap-6">
                <div className="flex flex-col md:flex-row gap-4 items-center">
                     <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2">
                        {LOCATIONS.map(loc => (
                             <button
                                key={loc.id}
                                onClick={() => setDailyFilterLoc(loc.id)}
                                className={`px-4 py-2 rounded-lg font-bold text-sm transition-all flex items-center ${
                                    dailyFilterLoc === loc.id
                                    ? 'bg-slate-800 text-white shadow-sm'
                                    : 'text-slate-500 hover:bg-slate-50'
                                }`}
                             >
                                <MapPin size={16} className="mr-1" />
                                {loc.name}
                             </button>
                        ))}
                     </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3 flex-1">
                        <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="p-2 border border-slate-300 rounded-lg text-sm font-mono font-bold"/>
                        <div className="relative flex-1 min-w-[180px]">
                            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                            <input
                                type="text"
                                value={dailySearchQuery}
                                onChange={(e) => setDailySearchQuery(e.target.value)}
                                placeholder="搜尋客戶、品項或發票號碼..."
                                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
                            />
                        </div>
                         <label className="flex items-center cursor-pointer ml-auto mr-2">
                            <div className="relative">
                                <input type="checkbox" className="sr-only" checked={viewByDisbursement} onChange={(e) => setViewByDisbursement(e.target.checked)}/>
                                <div className={`block w-10 h-6 rounded-full transition-colors ${viewByDisbursement ? 'bg-blue-500' : 'bg-slate-300'}`}></div>
                                <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${viewByDisbursement ? 'translate-x-4' : ''}`}></div>
                            </div>
                            <div className="ml-2 text-xs font-bold text-slate-600 whitespace-nowrap">{viewByDisbursement ? '依撥款日 (現金流)' : '依申請/發生日期'}</div>
                        </label>
                    </div>
                </div>

                {renderSimpleDashboard(dailySummary, `${LOCATIONS.find(l=>l.id===dailyFilterLoc)?.name} `)}
                
                <PaymentBreakdown methods={dailySummary.incomeByMethod} />

                <div className="bg-slate-800 text-white p-6 rounded-xl shadow-lg">
                    <h3 className="text-lg font-bold mb-4 flex items-center border-b border-slate-600 pb-3">
                        <Calculator className="mr-2" /> {LOCATIONS.find(l=>l.id===dailyFilterLoc)?.name} 現金結帳核對
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        <div>
                            <p className="text-slate-400 text-sm mb-1">系統應收現金 (僅收入)</p>
                            <p className="text-3xl font-mono tabular-nums font-bold">{formatCurrency(dailySummary.systemCash)}</p>
                        </div>
                        <div>
                            <p className="text-slate-400 text-sm mb-1">櫃台實點現金</p>
                            <input type="number" value={cashRegisterState[dailyFilterLoc]} onChange={(e) => setCashRegisterState({...cashRegisterState, [dailyFilterLoc]: e.target.value})} className="w-full p-2 rounded bg-slate-700 border border-slate-600 text-white text-2xl font-mono tabular-nums font-bold focus:ring-2 focus:ring-blue-500 outline-none" placeholder="輸入金額" />
                        </div>
                        <div>
                            <p className="text-slate-400 text-sm mb-1">結帳損益</p>
                            {cashDiff !== null && (
                                <p className={`text-3xl font-mono tabular-nums font-bold ${cashDiff === 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {cashDiff > 0 ? '+' : ''}{formatCurrency(cashDiff)}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
                
                 {[
                     { title: `${LOCATIONS.find(l=>l.id===dailyFilterLoc)?.name} 當日現金交易`, data: dailyData.filter((t: any) => t.type !== 'expense' && (t.method || t.payoutMethod) === 'cash') },
                     { title: `${LOCATIONS.find(l=>l.id===dailyFilterLoc)?.name} 銀行匯款+LINEPAY+支出`, data: dailyData.filter((t: any) => t.type === 'expense' || (t.method || t.payoutMethod) !== 'cash') }
                 ].map((section, sectionIdx) => (
                     <div key={sectionIdx} className="bg-white rounded-xl border border-slate-200 overflow-x-auto mb-6">
                        <div className="p-4 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex justify-between items-center">
                            <span>{section.title}</span>
                            {viewByDisbursement && <span className="text-xs text-blue-600">(依撥款日期顯示)</span>}
                        </div>
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-slate-500">
                                <tr>
                                    <th className="p-3">客戶/學員</th>
                                    <th className="p-3">付款方式</th>
                                    <th className="p-3">項目類別</th>
                                    <th className="p-3">品項名稱</th>
                                    <th className="p-3">發票號碼</th>
                                    <th className="p-3 text-right">數量</th>
                                    <th className="p-3 text-right">單價</th>
                                    <th className="p-3 text-right">總金額</th>
                                    <th className="p-3 text-right">手續費</th>
                                    <th className="p-3 text-right">營業稅</th>
                                    <th className="p-3 text-right">實收</th>
                                    <th className="p-3">結帳人員</th>
                                    <th className="p-3 text-center">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {section.data.map((t: any) => {
                                    const renderInvoiceCell = () => {
                                        if (!t.invoiceNumber) {
                                            return <span className="text-xs text-slate-400">{t.invoiceStatus === 'skipped' ? '未開立' : '-'}</span>;
                                        }
                                        return (
                                            <div className="leading-tight">
                                                <div className={`font-mono text-xs font-bold tabular-nums ${t.invoiceStatus === 'voided' ? 'line-through text-rose-500' : 'text-slate-800'}`}>
                                                    {t.invoiceNumber}
                                                </div>
                                                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                                    {t.invoiceStatus === 'voided' && <span className="text-rose-600 font-sans font-semibold">已作廢</span>}
                                                    {t.invoiceStatus === 'print_failed' && <span className="text-amber-600 font-sans font-semibold">待補印</span>}
                                                    {t.buyerTaxId && <span>{t.invoiceStatus !== 'issued' ? ' · ' : ''}統編 {t.buyerTaxId}</span>}
                                                </div>
                                            </div>
                                        );
                                    };

                                    const renderActionButtons = () => (
                                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                                            {t.invoiceNumber && (
                                                <button
                                                    onClick={() => handleOpenInvoiceReprint(t)}
                                                    className="text-xs bg-slate-100 text-slate-700 hover:bg-slate-200 px-2 py-1 rounded font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                                    title="預覽與補印發票"
                                                >
                                                    <Printer size={12} /> 補印
                                                </button>
                                            )}
                                            {t.invoiceNumber && t.invoiceStatus !== 'voided' && onVoidInvoice && (
                                                <button
                                                    onClick={() => {
                                                        setVoidReason('客戶退換貨／開立錯誤');
                                                        setVoidTargetInvoice(t.invoiceNumber);
                                                    }}
                                                    className="text-xs bg-amber-50 text-amber-700 hover:bg-amber-100 px-2 py-1 rounded font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                                    title="作廢此張發票"
                                                >
                                                    <FileX2 size={12} /> 作廢
                                                </button>
                                            )}
                                            {t.amount > 0 && !isRefunded(t) && (
                                                <button 
                                                    onClick={() => handleRefund(t)}
                                                    className="text-xs bg-rose-50 text-rose-600 hover:bg-rose-100 px-2 py-1 rounded font-bold transition-colors whitespace-nowrap"
                                                >
                                                    退款
                                                </button>
                                            )}
                                            {t.amount > 0 && isRefunded(t) && (
                                                <span className="text-xs text-slate-400 font-medium whitespace-nowrap">已退款</span>
                                            )}
                                            {t.amount < 0 && (
                                                <span className="text-xs text-rose-500 font-medium bg-rose-50 px-2 py-1 rounded whitespace-nowrap">退款紀錄</span>
                                            )}
                                        </div>
                                    );

                                    if (t.details && t.details.length > 0) {
                                        return t.details.map((item: any, idx: number) => {
                                            const quantity = item.quantity || 1;
                                            const unitPrice = item.unitPrice || (item.price / quantity);
                                            const totalAmount = unitPrice * quantity;
                                            const detailFee = t.amount ? Math.round((t.fee || 0) * (totalAmount / t.amount)) : 0;
                                            const detailTax = t.amount ? Math.round((t.businessTax || 0) * (totalAmount / t.amount)) : 0;
                                            const detailNet = totalAmount - detailFee - detailTax;

                                            return (
                                                <tr key={`${t.id}-${idx}`}>
                                                    <td className="p-3 font-bold text-slate-700">{idx === 0 ? (t.customer || t.beneficiary || '-') : ''}</td>
                                                    <td className="p-3">
                                                        {idx === 0 && (
                                                            <span className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap
                                                                ${(t.method || t.payoutMethod) === 'cash' ? 'bg-emerald-100 text-emerald-700' : 
                                                                  (t.method || t.payoutMethod) === 'transfer' ? 'bg-blue-100 text-blue-700' : 
                                                                  'bg-green-100 text-green-700'}`}>
                                                                {PAYMENT_METHODS.find(m => m.id === (t.method || t.payoutMethod))?.name || (t.method || t.payoutMethod)}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-slate-600">{item.category}</td>
                                                    <td className="p-3 text-slate-600">{item.item}</td>
                                                    <td className="p-3">{idx === 0 ? renderInvoiceCell() : ''}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums">{quantity}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(unitPrice)}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums font-bold">
                                                        <span className={t.type === 'expense' ? 'text-red-600' : ''}>
                                                            {formatCurrency(t.type === 'expense' ? -totalAmount : totalAmount)}
                                                        </span>
                                                    </td>
                                                    <td className="p-3 text-right font-mono tabular-nums text-slate-400 text-xs">
                                                        {t.fee !== undefined ? formatCurrency(detailFee) : '-'}
                                                    </td>
                                                    <td className="p-3 text-right font-mono tabular-nums text-slate-400 text-xs">
                                                        {t.businessTax !== undefined ? formatCurrency(detailTax) : '-'}
                                                    </td>
                                                    <td className={`p-3 text-right font-mono tabular-nums font-bold ${t.type === 'expense' ? 'text-red-600' : 'text-blue-600'}`}>
                                                         {formatCurrency(t.type === 'expense' ? -totalAmount : detailNet)}
                                                    </td>
                                                    <td className="p-3 text-xs text-slate-500">{idx === 0 ? (t.createdBy === '系統製作者' ? '結帳人員' : t.createdBy) : ''}</td>
                                                    <td className="p-3 text-center">{idx === 0 && renderActionButtons()}</td>
                                                </tr>
                                            );
                                        });
                                    } else {
                                        return (
                                            <tr key={t.id}>
                                                <td className="p-3 font-bold text-slate-700">{t.customer || t.beneficiary || '-'}</td>
                                                <td className="p-3">
                                                    <span className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap
                                                        ${(t.method || t.payoutMethod) === 'cash' ? 'bg-emerald-100 text-emerald-700' : 
                                                          (t.method || t.payoutMethod) === 'transfer' ? 'bg-blue-100 text-blue-700' : 
                                                          'bg-green-100 text-green-700'}`}>
                                                        {PAYMENT_METHODS.find(m => m.id === (t.method || t.payoutMethod))?.name || (t.method || t.payoutMethod)}
                                                    </span>
                                                </td>
                                                <td className="p-3 text-slate-600">{t.category}</td>
                                                <td className="p-3 text-slate-600">{t.description || t.item}</td>
                                                <td className="p-3">{renderInvoiceCell()}</td>
                                                <td className="p-3 text-right font-mono tabular-nums">1</td>
                                                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(t.amount)}</td>
                                                <td className="p-3 text-right font-mono tabular-nums font-bold">
                                                    <span className={t.type === 'expense' ? 'text-red-600' : ''}>
                                                        {formatCurrency(t.type === 'expense' ? -t.amount : t.amount)}
                                                    </span>
                                                </td>
                                                <td className="p-3 text-right font-mono tabular-nums text-slate-400 text-xs">
                                                    {t.fee !== undefined ? formatCurrency(t.fee) : '-'}
                                                </td>
                                                <td className="p-3 text-right font-mono tabular-nums text-slate-400 text-xs">
                                                    {t.businessTax !== undefined ? formatCurrency(t.businessTax) : '-'}
                                                </td>
                                                <td className={`p-3 text-right font-mono tabular-nums font-bold ${t.type === 'expense' ? 'text-red-600' : 'text-blue-600'}`}>
                                                    {formatCurrency(t.type === 'expense' ? -t.amount : (t.amount - (t.fee || 0) - (t.businessTax || 0)))}
                                                </td>
                                                <td className="p-3 text-xs text-slate-500">{t.createdBy === '系統製作者' ? '結帳人員' : t.createdBy}</td>
                                                <td className="p-3 text-center">{renderActionButtons()}</td>
                                            </tr>
                                        );
                                    }
                                })}
                                {section.data.length === 0 && <tr><td colSpan={13} className="p-6 text-center text-slate-400">本日無符合條件之交易</td></tr>}
                            </tbody>
                        </table>
                    </div>
                 ))}
             </div>
         )}

         {reportTab === 'weekly' && (
             <div className="flex flex-col gap-6">
                 <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <label className="text-sm font-bold text-slate-500">選擇週次</label>
                    <input type="date" value={selectedWeekStart} onChange={(e) => setSelectedWeekStart(e.target.value)} className="p-2 border border-slate-300 rounded-lg text-sm font-mono font-bold"/>
                    <span className="text-sm text-slate-600 font-bold">
                        {selectedWeekStart} ~ {(() => {
                            const d = new Date(selectedWeekStart);
                            d.setDate(d.getDate() + 6);
                            return d.toISOString().split('T')[0];
                        })()}
                    </span>
                 </div>
                 {renderSimpleDashboard(weeklySummary, '本週')}
                 <PaymentBreakdown methods={weeklySummary.incomeByMethod} />
             </div>
         )}

         {reportTab === 'monthly' && (
             <div className="flex flex-col gap-6">
                 <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <label className="text-sm font-bold text-slate-500">選擇月份</label>
                    <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="p-2 border border-slate-300 rounded-lg text-sm font-mono font-bold"/>
                 </div>
                 {renderSimpleDashboard(monthlySummary, '本月')}
                 <PaymentBreakdown methods={monthlySummary.incomeByMethod} />
                 
                 <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                    <h3 className="font-bold text-slate-700 mb-4 flex items-center"><PieChart className="mr-2"/> 部門損益分析</h3>
                    {(() => {
                        const entries = Object.entries(monthlySummary.catBreakdown);
                        const positives = entries.filter(([_, amount]: any) => amount >= 0);
                        const negatives = entries.filter(([_, amount]: any) => amount < 0);
                        
                        const renderCard = ([cat, amount]: any) => (
                            <div key={cat} className="p-4 border rounded-lg bg-slate-50 flex flex-col justify-between h-24">
                                <p className="text-xs text-slate-500 font-bold mb-1">{cat}</p>
                                <p className={`font-mono font-bold text-lg ${amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                    {formatCurrency(amount)}
                                </p>
                                <div className={`h-1 w-full rounded-full mt-2 ${amount >=0 ? 'bg-green-200' : 'bg-red-200'}`}>
                                    <div className={`h-1 rounded-full ${amount >=0 ? 'bg-green-500' : 'bg-red-500'}`} style={{width: '60%'}}></div>
                                </div>
                            </div>
                        );

                        return (
                            <div className="space-y-6">
                                {positives.length > 0 && (
                                    <div>
                                        <h4 className="text-sm font-bold text-green-700 mb-2">盈利部門</h4>
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                            {positives.map(renderCard)}
                                        </div>
                                    </div>
                                )}
                                {negatives.length > 0 && (
                                    <div>
                                        <h4 className="text-sm font-bold text-red-700 mb-2">虧損部門</h4>
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                            {negatives.map(renderCard)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                </div>
             </div>
         )}

         {reportTab === 'yearly' && (
             <div className="flex flex-col gap-6">
                 <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <label className="text-sm font-bold text-slate-500">選擇年份</label>
                    <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className="p-2 border border-slate-300 rounded-lg text-sm font-mono font-bold">
                        {Array.from({length: 5}, (_, i) => new Date().getFullYear() - i).map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                 </div>
                 {renderFinancialDashboard(yearlySummary)}

                 <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                    <h3 className="font-bold text-slate-700 mb-4 flex items-center"><TrendingUp className="mr-2"/> 年度月份趨勢</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead><tr className="border-b border-slate-200 text-slate-500"><th className="p-2">月份</th><th className="p-2 text-right">收入</th><th className="p-2 text-right">支出</th><th className="p-2 text-right">淨利</th></tr></thead>
                            <tbody className="divide-y divide-slate-100">
                                {yearlySummary.monthlyStats.map((stat, idx) => (
                                    <tr key={idx} className="hover:bg-slate-50">
                                        <td className="p-2 font-bold text-slate-600">{idx + 1} 月</td>
                                        <td className="p-2 text-right font-mono text-green-600">{formatCurrency(stat.income)}</td>
                                        <td className="p-2 text-right font-mono text-red-600">{formatCurrency(stat.expense)}</td>
                                        <td className="p-2 text-right font-mono text-blue-600 font-bold">{formatCurrency(stat.net)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                 <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                    <h3 className="font-bold text-slate-700 mb-4 flex items-center"><PieChart className="mr-2"/> 部門損益分析</h3>
                    {(() => {
                        const entries = Object.entries(yearlySummary.catBreakdown);
                        const positives = entries.filter(([_, amount]: any) => amount >= 0);
                        const negatives = entries.filter(([_, amount]: any) => amount < 0);
                        
                        const renderCard = ([cat, amount]: any) => (
                            <div key={cat} className="p-4 border rounded-lg bg-slate-50 flex flex-col justify-between h-24">
                                <p className="text-xs text-slate-500 font-bold mb-1">{cat}</p>
                                <p className={`font-mono font-bold text-lg ${amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                    {formatCurrency(amount)}
                                </p>
                                <div className={`h-1 w-full rounded-full mt-2 ${amount >=0 ? 'bg-green-200' : 'bg-red-200'}`}>
                                    <div className={`h-1 rounded-full ${amount >=0 ? 'bg-green-500' : 'bg-red-500'}`} style={{width: '60%'}}></div>
                                </div>
                            </div>
                        );

                        return (
                            <div className="space-y-6">
                                {positives.length > 0 && (
                                    <div>
                                        <h4 className="text-sm font-bold text-green-700 mb-2">盈利部門</h4>
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                            {positives.map(renderCard)}
                                        </div>
                                    </div>
                                )}
                                {negatives.length > 0 && (
                                    <div>
                                        <h4 className="text-sm font-bold text-red-700 mb-2">虧損部門</h4>
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                            {negatives.map(renderCard)}
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                </div>

                <div className="bg-slate-900 text-white p-6 rounded-xl shadow-lg border border-slate-700">
                    <h3 className="text-lg font-bold mb-6 flex items-center">
                        <FileText className="mr-2 text-emerald-400"/> 年度損益結算 (Income Statement)
                    </h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-end">
                        <div className="bg-slate-800 p-4 rounded-lg border border-slate-700">
                            <p className="text-slate-400 text-xs font-bold mb-2">營業利益 (Operating Income)</p>
                            <div className="flex justify-between items-end">
                                <p className="text-2xl font-mono font-bold text-white">
                                    {formatCurrency(yearlySummary.operatingIncome)}
                                </p>
                                <span className="text-[10px] text-slate-500">系統自動計算</span>
                            </div>
                        </div>

                        <div className="bg-slate-800 p-4 rounded-lg border border-slate-700">
                            <label className="text-slate-400 text-xs font-bold mb-2 flex items-center">
                                減：預估稅金 (Tax)
                                <span className="ml-2 text-[10px] bg-slate-600 px-1.5 py-0.5 rounded text-emerald-300">請手動填寫</span>
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-2.5 text-slate-500">$</span>
                                <input 
                                    type="number" 
                                    value={annualTax} 
                                    onChange={(e) => setAnnualTax(e.target.value)} 
                                    className="w-full pl-7 pr-3 py-2 bg-slate-900 border border-slate-600 rounded text-white font-mono font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                                    placeholder="0"
                                />
                            </div>
                        </div>

                        <div className="bg-emerald-900/30 p-4 rounded-lg border border-emerald-500/50 relative overflow-hidden">
                             <div className="absolute top-0 right-0 p-2 opacity-20"><Banknote size={40} className="text-emerald-400"/></div>
                            <p className="text-emerald-400 text-xs font-bold mb-2">稅後淨利 (Net Income)</p>
                            <p className="text-3xl font-mono font-bold text-white">
                                {formatCurrency(yearlyNetIncome)}
                            </p>
                            <p className="text-[10px] text-emerald-400/80 mt-1">
                               稅後純益率: {yearlySummary.income > 0 ? formatPercent(yearlyNetIncome / yearlySummary.income) : '0.0%'}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
         )}

      {refundTarget && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-rose-50 p-4 border-b border-rose-100 flex items-center gap-3">
              <div className="p-2 bg-rose-100 text-rose-600 rounded-lg">
                <AlertCircle size={24} />
              </div>
              <div>
                <h3 className="font-bold text-rose-900">確認退款</h3>
                <p className="text-sm text-rose-600">請選擇退款處理方式</p>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 p-4 rounded-lg space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">客戶名稱</span>
                  <span className="font-bold text-slate-700">{refundTarget.customer || refundTarget.beneficiary || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">交易項目</span>
                  <span className="font-bold text-slate-700">{refundTarget.description || refundTarget.item || '-'}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200">
                  <span className="text-slate-500">退款金額</span>
                  <span className="font-bold text-rose-600 font-mono text-lg">{formatCurrency(refundTarget.amount)}</span>
                </div>
              </div>
              
              <div className="space-y-3 mt-4">
                <label className={`flex items-start p-3 border rounded-lg cursor-pointer transition-colors ${refundMode === 'same_day' ? 'border-rose-500 bg-rose-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input type="radio" name="refundMode" className="mt-1 mr-3 text-rose-600 focus:ring-rose-500" checked={refundMode === 'same_day'} onChange={() => setRefundMode('same_day')} />
                  <div>
                    <div className="font-bold text-slate-700">當日作廢 / 直接扣除收入</div>
                    <div className="text-xs text-slate-500 mt-1">適用於當天發生的錯誤交易。將直接產生一筆負數收入紀錄以抵銷帳款。</div>
                  </div>
                </label>
                <label className={`flex items-start p-3 border rounded-lg cursor-pointer transition-colors ${refundMode === 'expense_request' ? 'border-rose-500 bg-rose-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input type="radio" name="refundMode" className="mt-1 mr-3 text-rose-600 focus:ring-rose-500" checked={refundMode === 'expense_request'} onChange={() => setRefundMode('expense_request')} />
                  <div className="flex-1">
                    <div className="font-bold text-slate-700">轉為「退款申請」 (推薦)</div>
                    <div className="text-xs text-slate-500 mt-1">適用於跨日退款。將建立一筆「學員退款」的費用申請單，需經由正常流程審核與撥款，確保帳目清晰。</div>
                    {refundMode === 'expense_request' && (
                      <div className="mt-3 p-3 bg-white rounded border border-rose-200">
                        <div className="text-sm font-bold text-slate-700 mb-2">請選擇退款方式：</div>
                        <div className="flex gap-4">
                          <label className="flex items-center cursor-pointer">
                            <input type="radio" name="refundPayoutMethod" className="mr-2 text-rose-600 focus:ring-rose-500" checked={refundPayoutMethod === 'transfer'} onChange={() => setRefundPayoutMethod('transfer')} />
                            <span className="text-sm text-slate-600">匯款退款</span>
                          </label>
                          <label className="flex items-center cursor-pointer">
                            <input type="radio" name="refundPayoutMethod" className="mr-2 text-rose-600 focus:ring-rose-500" checked={refundPayoutMethod === 'cash'} onChange={() => setRefundPayoutMethod('cash')} />
                            <span className="text-sm text-slate-600">現金退款</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </label>
              </div>

            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
              <button
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-200 rounded-lg font-medium transition-colors"
              >
                取消
              </button>
              <button
                onClick={confirmRefund}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold shadow-sm shadow-rose-600/20 transition-colors"
              >
                確認執行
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
                <AlertCircle size={24} />
              </div>
              <div>
                <h3 className="font-bold text-amber-900">系統提示</h3>
              </div>
            </div>
            <div className="p-6">
              <p className="text-slate-700 whitespace-pre-line">{alertModal.message}</p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setAlertModal(null)}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold shadow-sm shadow-amber-600/20 transition-colors"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {voidTargetInvoice && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="bg-amber-50 p-4 border-b border-amber-100 flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
                <FileX2 size={22} />
              </div>
              <div>
                <h3 className="font-bold text-amber-900">作廢發票確認</h3>
                <p className="text-xs text-amber-700 font-mono tabular-nums mt-0.5">發票號碼：{voidTargetInvoice}</p>
              </div>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                確認作廢後，所有關聯此發票號碼之交易紀錄將註記為「已作廢」（不影響原有現金／匯款帳目，若需退費請另執行退款）。
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">作廢原因</label>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  placeholder="例如：客戶退換貨、打錯統編／金額"
                />
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => setVoidTargetInvoice(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                取消
              </button>
              <button
                onClick={confirmVoidInvoice}
                className="px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
              >
                確認作廢
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoicePrintPreview
        isOpen={Boolean(reprintPayload)}
        onClose={() => setReprintPayload(null)}
        payload={reprintPayload}
        rollConfig={loadInvoiceRollConfig(reprintLoc)}
      />

      </div>
    </div>
  );
};
