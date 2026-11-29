import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Users,
  Zap,
  Plus,
  ShoppingCart,
  Store,
  Trash2,
  Settings2,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { generateId, formatCurrency } from '../utils/helpers';
import { LOCATIONS, PAYMENT_METHODS, INCOME_CATEGORIES, POS_SHORTCUTS } from '../utils/constants';
import {
  InvoicePayload,
  InvoiceRollConfig,
  loadInvoiceRollConfig,
  saveInvoiceRollConfig,
  formatInvoiceNumber,
  incrementSerialNumber,
  getRemainingInvoiceCount,
  validateTaiwanTaxId,
  wp560Serial,
  dispatchWp560Print,
  recordSkippedInvoice,
  checkLocalBridgeHealth,
} from '../utils/invoicePrinter';
import { InvoiceSettingsModal } from './InvoiceSettingsModal';
import { InvoicePrintPreview } from './InvoicePrintPreview';

export const POS = ({ onAddTransaction, onVoidInvoice, onUpdateInvoiceStatus, currentUser }: any) => {
  const [cart, setCart] = useState<any[]>([]);

  const now = new Date();
  const localDateTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const [formData, setFormData] = useState({
    item: '',
    price: '',
    category: INCOME_CATEGORIES[0],
    note: '',
    customer: '',
    paymentMethod: 'cash',
    location: 'qiangang',
    date: localDateTime,
  });

  // 發票機與字軌狀態（隨目前選擇門市切換）
  const [rollConfig, setRollConfig] = useState<InvoiceRollConfig>(() => loadInvoiceRollConfig('qiangang'));
  const [issueInvoice, setIssueInvoice] = useState<boolean>(() => loadInvoiceRollConfig('qiangang').autoPrintOnCheckout);
  const [buyerTaxId, setBuyerTaxId] = useState<string>('');
  const [remittanceLast5, setRemittanceLast5] = useState<string>('');
  const [isSerialConnected, setIsSerialConnected] = useState<boolean>(() => wp560Serial.isConnected());
  const [serialPortLabel, setSerialPortLabel] = useState<string>(() => wp560Serial.getPortLabel());
  const [isBridgeConnected, setIsBridgeConnected] = useState<boolean>(false);
  const [bridgeStatusText, setBridgeStatusText] = useState<string>('本機列印橋接');
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [previewPayload, setPreviewPayload] = useState<InvoicePayload | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [lastIssuedPayload, setLastIssuedPayload] = useState<InvoicePayload | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // 切換銷售地點時同步切換該門市的發票字軌捲號
  useEffect(() => {
    const cfg = loadInvoiceRollConfig(formData.location);
    setRollConfig(cfg);
    setIssueInvoice(cfg.autoPrintOnCheckout);
  }, [formData.location]);

  // 監聽序列埠實體拔除事件並自動偵測既有授權埠 / 橋接服務狀態
  useEffect(() => {
    const unsubDisconnect = wp560Serial.subscribeDisconnect(() => {
      setIsSerialConnected(false);
      setSerialPortLabel('未連線');
      setCheckoutNotice({ type: 'error', text: 'WP-560 發票機序列埠連線已中斷，請檢查接線後點擊「重新連接」。' });
    });

    const syncConnectionStatus = async () => {
      if (rollConfig.transportMode === 'web_serial') {
        if (!wp560Serial.isConnected()) {
          const label = await wp560Serial.tryAutoReconnect(rollConfig.baudRate);
          if (label) {
            setIsSerialConnected(true);
            setSerialPortLabel(label);
          }
        }
      } else if (rollConfig.transportMode === 'local_bridge') {
        const res = await checkLocalBridgeHealth(rollConfig.bridgeUrl);
        setIsBridgeConnected(res.ok);
        setBridgeStatusText(res.ok ? res.message : '本機橋接未啟動');
      }
    };

    syncConnectionStatus();
    return () => unsubDisconnect();
  }, [rollConfig.transportMode, rollConfig.baudRate, rollConfig.bridgeUrl]);

  const cashierName = currentUser
    ? currentUser.role?.id === 'creator'
      ? '結帳人員'
      : currentUser.name
    : '櫃台';

  const currentLocationName = LOCATIONS.find((l) => l.id === formData.location)?.name || formData.location;
  const nextInvoiceNum = formatInvoiceNumber(rollConfig.track, rollConfig.currentNumber);
  const remainingSheets = getRemainingInvoiceCount(rollConfig.currentNumber, rollConfig.endNumber);
  const taxIdCheck = validateTaiwanTaxId(buyerTaxId);

  const handleSaveRollConfig = (next: InvoiceRollConfig) => {
    saveInvoiceRollConfig(next);
    setRollConfig(next);
    setIssueInvoice(next.autoPrintOnCheckout);
  };

  const handleReconnectPrinter = async () => {
    if (isReconnecting) return;
    setIsReconnecting(true);
    setCheckoutNotice(null);

    try {
      if (rollConfig.transportMode === 'web_serial') {
        const label = await wp560Serial.reconnect(rollConfig.baudRate);
        setIsSerialConnected(true);
        setSerialPortLabel(label);
        setCheckoutNotice({ type: 'success', text: `WP-560 已成功連接（${label}）。` });
      } else if (rollConfig.transportMode === 'local_bridge') {
        const res = await checkLocalBridgeHealth(rollConfig.bridgeUrl);
        setIsBridgeConnected(res.ok);
        setBridgeStatusText(res.ok ? res.message : '本機橋接未啟動');
        setCheckoutNotice({
          type: res.ok ? 'success' : 'error',
          text: res.ok ? `本機列印橋接已連接（${res.message}）。` : res.message,
        });
      } else {
        setCheckoutNotice({
          type: 'error',
          text: '目前處於「標準列印預覽」模式（未連線實體發票機）。若要直連 WP-560，請至「發票機設定」切換為 USB/序列埠直連或本機橋接。',
        });
        setIsSettingsOpen(true);
      }
    } catch (err: any) {
      setIsSerialConnected(false);
      setSerialPortLabel('未連線');
      setCheckoutNotice({
        type: 'error',
        text: err?.message || '重新連接 WP-560 失敗，請確認接線與「發票機設定」。',
      });
    } finally {
      setIsReconnecting(false);
    }
  };

  const handleAddToCart = () => {
    if (!formData.item || !formData.price) return;
    const price = Number(formData.price);
    setCart([...cart, { ...formData, id: generateId(), price, quantity: 1, unitPrice: price }]);
    setFormData({ ...formData, item: '', price: '' });
  };

  const updateCartItem = (index: number, field: string, value: any) => {
    const newCart = [...cart];
    const item = { ...newCart[index] };
    if (field === 'quantity') {
      item.quantity = value;
      item.price = item.unitPrice * value;
    } else if (field === 'price') {
      item.price = value;
      item.unitPrice = value / (item.quantity || 1);
    } else if (field === 'paymentMethod') {
      item.paymentMethod = value;
    }
    newCart[index] = item;
    setCart(newCart);
  };

  const handleApplyShortcut = (shortcut: any) => {
    setFormData({
      ...formData,
      item: shortcut.name,
      price: shortcut.price,
    });
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isCheckingOut) return;
    setCheckoutNotice(null);

    if (issueInvoice) {
      if (!taxIdCheck.valid) {
        setCheckoutNotice({ type: 'error', text: taxIdCheck.message || '買受人統一編號格式不正確' });
        return;
      }
      if (!rollConfig.track || rollConfig.track.length !== 2) {
        setCheckoutNotice({ type: 'error', text: '請先設定正確的 2 碼發票字軌再進行開立。' });
        setIsSettingsOpen(true);
        return;
      }
      if (remainingSheets <= 0) {
        setCheckoutNotice({ type: 'error', text: `${currentLocationName} 目前發票紙捲已無剩餘號碼，請先換捲對號。` });
        setIsSettingsOpen(true);
        return;
      }
    }

    setIsCheckingOut(true);

    try {
      // Group by Category AND Payment Method
      const groupedItems = cart.reduce((acc, item) => {
        const key = `${item.category}|${item.paymentMethod}`;
        if (!acc[key]) {
          acc[key] = [];
        }
        acc[key].push(item);
        return acc;
      }, {});

      const timestamp = formData.date ? new Date(formData.date).toISOString() : new Date().toISOString();
      const issuedAt = new Date().toISOString();
      const allocatedInvoiceNumber = issueInvoice ? nextInvoiceNum : '';
      const cleanBuyerTaxId = issueInvoice ? buyerTaxId.trim() : '';

      const cleanLast5 = remittanceLast5.trim();

      const newTransactions = Object.entries(groupedItems).map(([, items]: any) => {
        const firstItem = items[0];
        const category = firstItem.category;
        const paymentMethod = firstItem.paymentMethod;
        const subtotal = items.reduce((sum: number, i: any) => sum + i.price, 0);

        let fee = 0;
        let businessTax = 0;
        if (paymentMethod === 'line_pay') {
          fee = Math.round(subtotal * 0.022);
          businessTax = Math.round(fee * 0.05);
        }

        return {
          id: generateId(),
          date: timestamp,
          type: 'income',
          category,
          amount: subtotal,
          fee,
          businessTax,
          method: paymentMethod,
          customer: formData.customer || '散客',
          status: paymentMethod === 'cash' ? 'completed' : 'pending_reconciliation',
          details: items,
          reconciled: paymentMethod === 'cash',
          createdBy: cashierName,
          location: formData.location,
          note: items.map((i: any) => i.note).filter(Boolean).join('; '),
          ...(paymentMethod === 'transfer' && cleanLast5
            ? { remittanceLast5: cleanLast5 }
            : {}),
          ...(issueInvoice
            ? {
                invoiceNumber: allocatedInvoiceNumber,
                buyerTaxId: cleanBuyerTaxId,
                invoiceStatus: 'issued',
                invoiceIssuedAt: issuedAt,
                invoicePrintMode: rollConfig.transportMode,
              }
            : {
                invoiceStatus: 'skipped',
              }),
        };
      });

      await onAddTransaction(newTransactions);

      if (issueInvoice) {
        // 預先推進並儲存下一號，確保帳票流水號唯一
        const nextSerial = incrementSerialNumber(rollConfig.currentNumber);
        const updatedRoll = { ...rollConfig, currentNumber: nextSerial };
        saveInvoiceRollConfig(updatedRoll);
        setRollConfig(updatedRoll);

        const uniqueMethods = Array.from(
          new Set(
            cart.map(
              (i) => PAYMENT_METHODS.find((m) => m.id === i.paymentMethod)?.name || i.paymentMethod
            )
          )
        );

        const payload: InvoicePayload = {
          invoiceNumber: allocatedInvoiceNumber,
          issuedAt,
          locationId: formData.location,
          locationName: currentLocationName,
          storeTitle: rollConfig.storeTitle,
          storeTaxId: rollConfig.storeTaxId,
          storeAddress: rollConfig.storeAddress,
          buyerTaxId: cleanBuyerTaxId || undefined,
          customer: formData.customer || '散客',
          cashier: cashierName,
          items: cart.map((i) => ({
            name: i.item,
            category: i.category,
            quantity: i.quantity || 1,
            unitPrice: i.unitPrice || i.price,
            amount: i.price,
          })),
          totalAmount: cart.reduce((sum, i) => sum + i.price, 0),
          paymentSummary: uniqueMethods.join(' + '),
        };

        setLastIssuedPayload(payload);

        const printRes = await dispatchWp560Print(payload, rollConfig);
        if (printRes.ok) {
          if (printRes.mode === 'browser_print') {
            setPreviewPayload(payload);
            setPreviewError(null);
            setIsPreviewOpen(true);
            setCheckoutNotice({
              type: 'success',
              text: `結帳完成，已配發發票 ${allocatedInvoiceNumber}（請於預覽視窗列印）。`,
            });
          } else {
            setCheckoutNotice({
              type: 'success',
              text: `結帳完成並已列印發票 ${allocatedInvoiceNumber}。`,
            });
          }
        } else {
          // 印表失敗：標記該筆交易為待補印，並彈出補印／跳號恢復視窗
          if (onUpdateInvoiceStatus) {
            await onUpdateInvoiceStatus(allocatedInvoiceNumber, 'print_failed');
          }
          setPreviewPayload(payload);
          setPreviewError(printRes.error || '發票機未連線或傳送逾時');
          setIsPreviewOpen(true);
        }
      } else {
        setCheckoutNotice({ type: 'success', text: '結帳完成（本次設定為不開立發票）。' });
      }

      setCart([]);
      setBuyerTaxId('');
      setRemittanceLast5('');
      setFormData({ ...formData, item: '', price: '', customer: '', note: '' });
    } catch (err: any) {
      setCheckoutNotice({ type: 'error', text: err?.message || '結帳寫入失敗，請稍後再試。' });
    } finally {
      setIsCheckingOut(false);
    }
  };

  const handleReprintSuccess = async (invoiceNumber: string) => {
    if (onUpdateInvoiceStatus) {
      await onUpdateInvoiceStatus(invoiceNumber, 'issued');
    }
    setCheckoutNotice({ type: 'success', text: `發票 ${invoiceNumber} 已補印完成。` });
  };

  const handleVoidAndReissue = async (oldInvoiceNumber: string) => {
    if (!previewPayload) return;
    if (remainingSheets <= 0) {
      setPreviewError('本捲剩餘發票張數不足，無法跳號重開。請先至發票機設定換捲。');
      return;
    }

    if (onVoidInvoice) {
      await onVoidInvoice(oldInvoiceNumber, 'WP-560 列印失敗作廢重開');
    }
    recordSkippedInvoice({
      id: generateId(),
      locationId: rollConfig.locationId,
      invoiceNumber: oldInvoiceNumber,
      reason: '列印異常作廢重開',
      createdAt: new Date().toISOString(),
      createdBy: cashierName,
    });

    const newNumber = formatInvoiceNumber(rollConfig.track, rollConfig.currentNumber);
    const nextRoll = {
      ...rollConfig,
      currentNumber: incrementSerialNumber(rollConfig.currentNumber),
    };
    saveInvoiceRollConfig(nextRoll);
    setRollConfig(nextRoll);

    const newPayload: InvoicePayload = {
      ...previewPayload,
      invoiceNumber: newNumber,
      issuedAt: new Date().toISOString(),
    };
    setPreviewPayload(newPayload);
    setLastIssuedPayload(newPayload);

    const retryRes = await dispatchWp560Print(newPayload, nextRoll);
    if (retryRes.ok) {
      setPreviewError(null);
      setCheckoutNotice({ type: 'success', text: `已作廢 ${oldInvoiceNumber} 並重開新發票 ${newNumber}。` });
    } else {
      setPreviewError(retryRes.error || '重印仍未成功，請檢查印表機接線。');
    }
  };

  const total = cart.reduce((sum, item) => sum + item.price, 0);
  const currentShortcuts = POS_SHORTCUTS[formData.category] || [];

  const isPrinterConnected =
    (rollConfig.transportMode === 'web_serial' && isSerialConnected) ||
    (rollConfig.transportMode === 'local_bridge' && isBridgeConnected);

  const getTransportSubtitle = () => {
    if (rollConfig.transportMode === 'web_serial') {
      return isSerialConnected ? serialPortLabel : 'USB / RS-232 序列埠';
    }
    if (rollConfig.transportMode === 'local_bridge') {
      return bridgeStatusText;
    }
    return '標準列印預覽模式';
  };

  return (
    <div className="flex flex-col gap-3 h-auto lg:h-full text-slate-800">
      {/* POS 頁面頂端：WP-560 發票機連線狀態指示燈與重新連接列 */}
      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 transition-colors ${
                isReconnecting
                  ? 'bg-amber-500 animate-pulse'
                  : isPrinterConnected
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.55)]'
                  : 'bg-rose-500'
              }`}
              aria-hidden="true"
            />
            <span className="font-semibold text-slate-700">發票機連線：</span>
            <span
              className={`font-bold ${
                isReconnecting
                  ? 'text-amber-700'
                  : isPrinterConnected
                  ? 'text-emerald-700'
                  : 'text-rose-600'
              }`}
            >
              {isReconnecting ? '重新連接中...' : isPrinterConnected ? '連接中' : '已中斷'}
            </span>
            <span className="text-slate-400">({getTransportSubtitle()})</span>
          </div>

          <span className="hidden sm:inline text-slate-300" aria-hidden="true">|</span>

          <div className="text-slate-600">
            下張發票：<span className="font-mono font-bold tabular-nums text-slate-900">{nextInvoiceNum}</span>
          </div>

          <span className="hidden sm:inline text-slate-300" aria-hidden="true">|</span>

          <div
            className={`font-mono tabular-nums font-semibold ${
              remainingSheets === 0
                ? 'text-rose-600'
                : remainingSheets <= rollConfig.lowPaperThreshold
                ? 'text-amber-600'
                : 'text-slate-600'
            }`}
          >
            剩餘 {remainingSheets} 張
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastIssuedPayload && (
            <button
              type="button"
              onClick={() => {
                setPreviewPayload(lastIssuedPayload);
                setPreviewError(null);
                setIsPreviewOpen(true);
              }}
              className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Receipt size={13} />
              補印上張 ({lastIssuedPayload.invoiceNumber})
            </button>
          )}
          <button
            type="button"
            disabled={isReconnecting}
            onClick={handleReconnectPrinter}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
          >
            <RefreshCw size={13} className={isReconnecting ? 'animate-spin' : ''} />
            重新連接
          </button>
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Settings2 size={13} />
            發票機設定
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
      <div className="w-full lg:flex-1 bg-white p-4 lg:p-5 rounded-xl border border-slate-200 lg:overflow-y-auto min-h-[500px] lg:min-h-0 flex flex-col">

        {checkoutNotice && (
          <div
            className={`mb-4 px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
              checkoutNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {checkoutNotice.type === 'success' ? (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle size={15} className="text-rose-600 shrink-0" />
              )}
              <span>{checkoutNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutNotice(null)}
              className="text-[11px] opacity-70 hover:opacity-100 whitespace-nowrap"
            >
              關閉
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">銷售地點</label>
            <div className="flex gap-2">
              {LOCATIONS.map((loc) => (
                <button
                  key={loc.id}
                  onClick={() => setFormData({ ...formData, location: loc.id })}
                  className={`flex-1 py-2 px-3 rounded-lg border text-sm font-bold flex items-center justify-center transition-all whitespace-nowrap ${
                    formData.location === loc.id
                      ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <MapPin size={14} className="mr-1" />
                  {loc.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">結帳時間</label>
            <input
              type="datetime-local"
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm font-medium text-slate-700 font-mono tabular-nums"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">客戶/學員</label>
            <div className="relative">
              <input
                type="text"
                className="w-full p-2.5 pl-9 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm font-medium"
                placeholder="輸入姓名"
                value={formData.customer}
                onChange={(e) => setFormData({ ...formData, customer: e.target.value })}
              />
              <Users size={16} className="absolute left-3 top-3 text-slate-400" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-500 mb-2">付款方式</label>
            <div className="flex gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setFormData({ ...formData, paymentMethod: m.id })}
                  className={`flex-1 py-2 px-2 rounded-lg border text-xs font-bold transition-all whitespace-nowrap ${
                    formData.paymentMethod === m.id
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <hr className="border-slate-100 my-2" />

        <div className="mb-4">
          <label className="block text-xs font-bold text-slate-500 mb-2">項目類別</label>
          <div className="grid grid-cols-3 gap-2">
            {INCOME_CATEGORIES.filter((c) => c !== '待確認').map((c) => (
              <button
                key={c}
                onClick={() => setFormData({ ...formData, category: c })}
                className={`py-2 px-1 rounded-lg border text-xs font-bold transition-all truncate ${
                  formData.category === c
                    ? 'bg-blue-100 text-blue-700 border-blue-300 ring-1 ring-blue-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {currentShortcuts.length > 0 && (
          <div className="mb-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <label className="flex items-center text-[11px] font-bold text-blue-600 mb-2">
              <Zap size={12} className="mr-1 fill-blue-600" />
              快速帶入：{formData.category}
            </label>
            <div className="flex flex-wrap gap-2">
              {currentShortcuts.map((sc, idx) => (
                <button
                  key={idx}
                  onClick={() => handleApplyShortcut(sc)}
                  className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-slate-700 text-xs rounded-md transition-all active:scale-95 flex items-center"
                >
                  <span className="font-medium">{sc.name}</span>
                  {sc.price !== '' && (
                    <span className="ml-1.5 text-[10px] text-slate-400 font-mono tabular-nums">
                      ${sc.price}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 mt-auto">
          <div className="flex flex-col gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">品項名稱</label>
              <input
                type="text"
                className="w-full p-2 bg-white border border-slate-300 rounded-md text-sm"
                placeholder="例如：OW 課程訂金"
                value={formData.item}
                onChange={(e) => setFormData({ ...formData, item: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && handleAddToCart()}
              />
            </div>

            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">金額</label>
                <input
                  type="number"
                  className="w-full p-2 bg-white border border-slate-300 rounded-md text-sm font-mono tabular-nums font-bold text-slate-700"
                  placeholder="0"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddToCart()}
                />
              </div>
              <button
                onClick={handleAddToCart}
                className="bg-blue-600 hover:bg-blue-700 text-white h-[38px] px-6 rounded-md font-medium transition-colors flex items-center justify-center shrink-0"
                title="加入結帳清單"
              >
                <Plus size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 右側結帳清單與發票開立區 */}
      <div className="w-full lg:w-84 bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col shrink-0 h-auto lg:h-full min-h-[360px]">
        <h3 className="text-sm font-bold text-slate-700 mb-3 flex justify-between items-center">
          <span className="flex items-center">
            <ShoppingCart className="mr-2" size={16} /> 結帳清單
          </span>
          <span className="text-xs font-medium text-slate-500">{currentLocationName}</span>
        </h3>

        <div className="flex-1 overflow-y-auto space-y-2 mb-3 pr-1 max-h-[280px] lg:max-h-none">
          {cart.length === 0 ? (
            <div className="text-center text-slate-400 py-8 flex flex-col items-center justify-center h-full border border-dashed border-slate-200 rounded-lg bg-white/50">
              <Store size={30} className="mb-2 opacity-25" />
              <span className="text-xs">尚未加入項目</span>
            </div>
          ) : (
            cart.map((item, idx) => (
              <div key={idx} className="bg-white p-2.5 rounded-lg border border-slate-200 flex flex-col gap-2">
                <div className="flex justify-between items-start">
                  <div className="overflow-hidden mr-2">
                    <div className="text-sm font-bold text-slate-800 truncate">{item.item}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        onClick={() => {
                          const methods = PAYMENT_METHODS.map((m) => m.id);
                          const currentIdx = methods.indexOf(item.paymentMethod);
                          const nextIdx = (currentIdx + 1) % methods.length;
                          updateCartItem(idx, 'paymentMethod', methods[nextIdx]);
                        }}
                        className={`font-semibold underline decoration-dotted underline-offset-2 ${
                          item.paymentMethod === 'cash'
                            ? 'text-emerald-700'
                            : item.paymentMethod === 'line_pay'
                            ? 'text-green-700'
                            : 'text-blue-700'
                        }`}
                        title="點擊切換付款方式"
                      >
                        {PAYMENT_METHODS.find((m) => m.id === item.paymentMethod)?.name || item.paymentMethod}
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                    className="text-slate-300 hover:text-red-500 p-1 rounded-full hover:bg-red-50 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <div className="flex items-center border border-slate-200 rounded overflow-hidden">
                    <button
                      onClick={() => updateCartItem(idx, 'quantity', Math.max(1, (item.quantity || 1) - 1))}
                      className="px-2 py-0.5 bg-slate-50 text-slate-500 hover:bg-slate-100 font-bold"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      value={item.quantity || 1}
                      onChange={(e) => updateCartItem(idx, 'quantity', Math.max(1, Number(e.target.value)))}
                      className="w-10 text-center text-xs font-mono tabular-nums focus:outline-none border-x border-slate-200 py-0.5"
                      min="1"
                    />
                    <button
                      onClick={() => updateCartItem(idx, 'quantity', (item.quantity || 1) + 1)}
                      className="px-2 py-0.5 bg-slate-50 text-slate-500 hover:bg-slate-100 font-bold"
                    >
                      +
                    </button>
                  </div>
                  <div className="flex items-center space-x-1">
                    <span className="text-xs text-slate-400">$</span>
                    <input
                      type="number"
                      value={item.price}
                      onChange={(e) => updateCartItem(idx, 'price', Number(e.target.value))}
                      className={`w-20 text-right text-sm font-bold font-mono tabular-nums focus:outline-none border-b border-transparent focus:border-slate-300 ${
                        item.price < 0 ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* 二聯式發票開立設定區 */}
        <div className="border-t border-slate-200 pt-3 pb-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={issueInvoice}
                onChange={(e) => setIssueInvoice(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>結帳開立二聯式發票</span>
            </label>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="text-[11px] font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              紙本對號
            </button>
          </div>

          {issueInvoice && (
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">預定發票號碼</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">{nextInvoiceNum}</span>
              </div>
              <div>
                <input
                  type="text"
                  maxLength={8}
                  value={buyerTaxId}
                  onChange={(e) => setBuyerTaxId(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="買受人統一編號 (選填 8 碼)"
                  className={`w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border rounded-md outline-none ${
                    !buyerTaxId || taxIdCheck.valid
                      ? 'border-slate-200 focus:border-blue-500'
                      : 'border-rose-400 bg-rose-50 text-rose-800'
                  }`}
                />
                {buyerTaxId && !taxIdCheck.valid && (
                  <p className="text-[11px] text-rose-600 mt-1">{taxIdCheck.message}</p>
                )}
              </div>
            </div>
          )}

          {(formData.paymentMethod === 'transfer' || cart.some((c) => c.paymentMethod === 'transfer')) && (
            <div className="bg-blue-50/70 p-2.5 rounded-lg border border-blue-200 space-y-1">
              <label className="block text-[11px] font-semibold text-blue-800">
                客戶匯款帳號末五碼 (供銀行對帳用，選填)
              </label>
              <input
                type="text"
                maxLength={12}
                value={remittanceLast5}
                onChange={(e) => setRemittanceLast5(e.target.value)}
                placeholder="例如：12345 或 中信轉帳"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-blue-200 focus:border-blue-500 rounded-md outline-none"
              />
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-3 mt-auto">
          <div className="flex justify-between items-center mb-3">
            <span className="text-slate-500 text-sm font-medium">總金額</span>
            <span className="text-xl font-bold text-blue-600 font-mono tabular-nums">{formatCurrency(total)}</span>
          </div>
          <button
            onClick={handleCheckout}
            disabled={cart.length === 0 || isCheckingOut || (issueInvoice && !taxIdCheck.valid)}
            className={`w-full py-2.5 rounded-lg font-bold text-sm transition-all whitespace-nowrap ${
              cart.length > 0 && !isCheckingOut && (!issueInvoice || taxIdCheck.valid)
                ? 'bg-blue-600 hover:bg-blue-700 text-white active:scale-[0.99]'
                : 'bg-slate-300 text-slate-500 cursor-not-allowed'
            }`}
          >
            {isCheckingOut
              ? '處理結帳與發票中...'
              : `${issueInvoice ? '結帳並開立發票' : '確認結帳'} (${cashierName})`}
          </button>
        </div>
      </div>
      </div>

      <InvoiceSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        config={rollConfig}
        onSaveConfig={handleSaveRollConfig}
        isSerialConnected={isSerialConnected}
        serialPortLabel={serialPortLabel}
        onSerialStateChange={(connected, label) => {
          setIsSerialConnected(connected);
          setSerialPortLabel(label);
        }}
        currentUserName={cashierName}
      />

      <InvoicePrintPreview
        isOpen={isPreviewOpen}
        onClose={() => {
          setIsPreviewOpen(false);
          setPreviewError(null);
        }}
        payload={previewPayload}
        rollConfig={rollConfig}
        initialPrintError={previewError}
        onReprintSuccess={handleReprintSuccess}
        onVoidAndReissue={handleVoidAndReissue}
      />
    </div>
  );
};
