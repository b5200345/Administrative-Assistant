import React, { useState } from 'react';
import { X, Printer, AlertTriangle, CheckCircle2, RefreshCw, SkipForward } from 'lucide-react';
import {
  InvoicePayload,
  InvoiceRollConfig,
  dispatchWp560Print,
  formatRocDateTime,
} from '../utils/invoicePrinter';
import { formatCurrency } from '../utils/helpers';

interface InvoicePrintPreviewProps {
  isOpen: boolean;
  onClose: () => void;
  payload: InvoicePayload | null;
  rollConfig: InvoiceRollConfig;
  initialPrintError?: string | null;
  onReprintSuccess?: (invoiceNumber: string) => void;
  onVoidAndReissue?: (oldInvoiceNumber: string) => void;
}

export const InvoicePrintPreview: React.FC<InvoicePrintPreviewProps> = ({
  isOpen,
  onClose,
  payload,
  rollConfig,
  initialPrintError = null,
  onReprintSuccess,
  onVoidAndReissue,
}) => {
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    initialPrintError ? { type: 'error', text: initialPrintError } : null
  );
  const [isPrinting, setIsPrinting] = useState(false);

  if (!isOpen || !payload) return null;

  const handleWp560Print = async () => {
    setIsPrinting(true);
    setStatusMsg(null);
    const res = await dispatchWp560Print(payload, rollConfig);
    if (res.ok) {
      if (res.mode === 'browser_print') {
        window.print();
      } else {
        setStatusMsg({ type: 'success', text: `已成功傳送發票 ${payload.invoiceNumber} 至 WP-560 印表機。` });
        onReprintSuccess?.(payload.invoiceNumber);
      }
    } else {
      setStatusMsg({ type: 'error', text: res.error || 'WP-560 列印失敗，請檢查連線設定。' });
    }
    setIsPrinting(false);
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Printer size={16} className="text-blue-600" />
              二聯式發票預覽與補印 · <span className="font-mono tabular-nums">{payload.invoiceNumber}</span>
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
            aria-label="關閉預覽"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1 bg-slate-100/70">
          {statusMsg && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-start gap-2 no-print ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {statusMsg.type === 'success' ? (
                <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-600" />
              )}
              <div className="space-y-1">
                <p>{statusMsg.text}</p>
                {statusMsg.type === 'error' && (
                  <p className="text-[11px] opacity-80">
                    帳務資料已保存。您可重新連線 WP-560 不換號補印，或先使用「瀏覽器列印」出票。
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 76mm 二聯式實體發票模擬紙張（支援 @media print 直接印出） */}
          <div className="invoice-print-area mx-auto w-[300px] bg-white border border-slate-200 p-5 font-mono text-xs text-slate-900 shadow-xs leading-relaxed">
            <div className="text-center border-b border-dashed border-slate-400 pb-3 mb-3">
              <div className="font-bold text-sm">{payload.storeTitle}</div>
              {payload.storeTaxId && <div>統一編號：{payload.storeTaxId}</div>}
              {payload.storeAddress && <div className="text-[11px] text-slate-600">{payload.storeAddress}</div>}
              <div className="mt-1 text-[11px] font-bold tracking-widest">二聯式收銀機統一發票</div>
            </div>

            <div className="space-y-1 mb-3">
              <div className="flex justify-between font-bold text-sm">
                <span>發票號碼</span>
                <span className="tabular-nums">{payload.invoiceNumber}</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span>開立時間</span>
                <span className="tabular-nums">{formatRocDateTime(payload.issuedAt)}</span>
              </div>
              {payload.buyerTaxId && (
                <div className="flex justify-between text-[11px] font-bold">
                  <span>買受人統編</span>
                  <span className="tabular-nums">{payload.buyerTaxId}</span>
                </div>
              )}
              {payload.customer && payload.customer !== '散客' && (
                <div className="flex justify-between text-[11px]">
                  <span>客戶/學員</span>
                  <span>{payload.customer}</span>
                </div>
              )}
            </div>

            <div className="border-t border-b border-dashed border-slate-400 py-2 mb-3 space-y-1.5">
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>品項明細</span>
                <span>金額</span>
              </div>
              {payload.items.map((item, idx) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span className="truncate">
                    {item.name}
                    {item.quantity > 1 ? ` x${item.quantity}` : ''}
                  </span>
                  <span className="tabular-nums shrink-0">{formatCurrency(item.amount)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-bold text-sm">
                <span>合計 (含稅)</span>
                <span className="tabular-nums">{formatCurrency(payload.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>付款方式</span>
                <span>{payload.paymentSummary}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>門市 / 經手</span>
                <span>
                  {payload.locationName} / {payload.cashier || '櫃台'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex flex-wrap items-center gap-2">
            {rollConfig.transportMode !== 'browser_print' && (
              <button
                type="button"
                disabled={isPrinting}
                onClick={handleWp560Print}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw size={13} className={isPrinting ? 'animate-spin' : ''} />
                傳送至 WP-560 列印
              </button>
            )}
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Printer size={13} />
              系統標準列印
            </button>
            {onVoidAndReissue && statusMsg?.type === 'error' && (
              <button
                type="button"
                onClick={() => onVoidAndReissue(payload.invoiceNumber)}
                className="px-3 py-2 bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <SkipForward size={13} />
                作廢此張並跳下一號重印
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
          >
            完成關閉
          </button>
        </div>
      </div>
    </div>
  );
};
