import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Usb,
  Server,
  FileText,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  SkipForward,
  Copy,
  Check,
  Volume2,
  ArrowDownToLine,
} from 'lucide-react';
import { LOCATIONS } from '../utils/constants';
import {
  InvoiceRollConfig,
  SkippedInvoiceLog,
  TransportMode,
  wp560Serial,
  normalizeTrack,
  normalizeSerialNumber,
  formatInvoiceNumber,
  incrementSerialNumber,
  getRemainingInvoiceCount,
  validateTaiwanTaxId,
  dispatchWp560Print,
  checkLocalBridgeHealth,
  getLocalBridgeScriptContent,
  loadSkippedInvoices,
  recordSkippedInvoice,
} from '../utils/invoicePrinter';
import { generateId } from '../utils/helpers';

interface InvoiceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: InvoiceRollConfig;
  onSaveConfig: (next: InvoiceRollConfig) => void;
  isSerialConnected: boolean;
  serialPortLabel: string;
  onSerialStateChange: (connected: boolean, label: string) => void;
  currentUserName: string;
}

export const InvoiceSettingsModal: React.FC<InvoiceSettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  isSerialConnected,
  serialPortLabel,
  onSerialStateChange,
  currentUserName,
}) => {
  const [draft, setDraft] = useState<InvoiceRollConfig>(config);
  const [activeSection, setActiveSection] = useState<'hardware' | 'roll' | 'history'>('hardware');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [skipReason, setSkipReason] = useState('紙張卡紙／印壞作廢');
  const [skippedLogs, setSkippedLogs] = useState<SkippedInvoiceLog[]>([]);
  const [copiedBridge, setCopiedBridge] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showBridgeCode, setShowBridgeCode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setSkippedLogs(loadSkippedInvoices(config.locationId));
      setFeedback(null);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const isIframe = wp560Serial.isInsideIframe();
  const isSerialSupported = wp560Serial.isSupported();
  const remaining = getRemainingInvoiceCount(draft.currentNumber, draft.endNumber);
  const nextFormatted = formatInvoiceNumber(draft.track, draft.currentNumber);
  const storeTaxCheck = validateTaiwanTaxId(draft.storeTaxId);
  const locName = LOCATIONS.find((l) => l.id === draft.locationId)?.name || draft.locationId;

  const handleSave = () => {
    const cleanTrack = normalizeTrack(draft.track);
    if (cleanTrack.length !== 2) {
      setFeedback({ type: 'error', text: '發票字軌必須為 2 碼英文字母（例如 AB）。' });
      setActiveSection('roll');
      return;
    }
    if (!storeTaxCheck.valid) {
      setFeedback({ type: 'error', text: storeTaxCheck.message || '門市統編格式錯誤' });
      setActiveSection('roll');
      return;
    }
    const normalized: InvoiceRollConfig = {
      ...draft,
      track: cleanTrack,
      currentNumber: normalizeSerialNumber(draft.currentNumber),
      endNumber: normalizeSerialNumber(draft.endNumber),
    };
    onSaveConfig(normalized);
    setFeedback({ type: 'success', text: `已儲存 ${locName} 發票機與字軌設定（下張：${formatInvoiceNumber(normalized.track, normalized.currentNumber)}）。` });
  };

  const handleConnectSerial = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const label = await wp560Serial.connect(draft.baudRate);
      onSerialStateChange(true, label);
      setFeedback({ type: 'success', text: `已成功連線 WP-560：${label}` });
    } catch (err: any) {
      onSerialStateChange(false, '未連線');
      setFeedback({ type: 'error', text: err?.message || '序列埠連線失敗' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisconnectSerial = async () => {
    setIsBusy(true);
    try {
      await wp560Serial.disconnect();
      onSerialStateChange(false, '未連線');
      setFeedback({ type: 'info', text: '已中斷與 WP-560 的序列埠連線。' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleTestBridge = async () => {
    setIsBusy(true);
    setFeedback(null);
    const res = await checkLocalBridgeHealth(draft.bridgeUrl);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    setIsBusy(false);
  };

  const handleFeedTest = async () => {
    if (!wp560Serial.isConnected()) {
      setFeedback({ type: 'error', text: '請先連線序列埠後再執行進紙測試。' });
      return;
    }
    setIsBusy(true);
    try {
      await wp560Serial.sendFeedPaper(3);
      setFeedback({ type: 'success', text: '已送出 3 行進紙指令。' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || '進紙測試失敗' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleBuzzerTest = async () => {
    if (!wp560Serial.isConnected()) {
      setFeedback({ type: 'error', text: '請先連線序列埠後再測試蜂鳴器。' });
      return;
    }
    setIsBusy(true);
    try {
      await wp560Serial.sendBuzzer();
      setFeedback({ type: 'success', text: '已送出蜂鳴提示訊號。' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || '蜂鳴測試失敗' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleTestPrint = async () => {
    setIsBusy(true);
    setFeedback(null);
    const result = await dispatchWp560Print(
      {
        invoiceNumber: nextFormatted,
        issuedAt: new Date().toISOString(),
        locationId: draft.locationId,
        locationName: locName,
        storeTitle: draft.storeTitle,
        storeTaxId: draft.storeTaxId,
        storeAddress: draft.storeAddress,
        customer: '測試列印檢查',
        cashier: currentUserName,
        items: [
          { name: 'WP-560 Big5 對齊測試項目', category: '測試', quantity: 1, unitPrice: 100, amount: 100 },
          { name: '字元對欄與中文編碼檢查', category: '測試', quantity: 2, unitPrice: 50, amount: 100 },
        ],
        totalAmount: 200,
        paymentSummary: '現金 (測試樣張不扣號)',
        isTest: true,
      },
      draft
    );
    if (result.ok) {
      if (result.mode === 'browser_print') {
        setFeedback({ type: 'info', text: '目前設為「標準列印預覽」模式；結帳時將開啟可列印之二聯式發票視窗。' });
      } else {
        setFeedback({ type: 'success', text: '測試樣張已送出至 WP-560，請確認紙面 Big5 中文與左右邊距是否對齊（不會消耗發票流水號）。' });
      }
    } else {
      setFeedback({ type: 'error', text: result.error || '測試列印失敗' });
    }
    setIsBusy(false);
  };

  const handleSkipCurrentNumber = () => {
    const curFormatted = formatInvoiceNumber(draft.track, draft.currentNumber);
    const nextNum = incrementSerialNumber(draft.currentNumber);
    const updatedLogs = recordSkippedInvoice({
      id: generateId(),
      locationId: draft.locationId,
      invoiceNumber: curFormatted,
      reason: skipReason.trim() || '紙張毀損／跳號',
      createdAt: new Date().toISOString(),
      createdBy: currentUserName,
    });
    setSkippedLogs(updatedLogs);
    const updatedConfig = { ...draft, currentNumber: nextNum };
    setDraft(updatedConfig);
    onSaveConfig(updatedConfig);
    setFeedback({
      type: 'info',
      text: `已將 ${curFormatted} 登記為跳號作廢，目前紙本號碼推進至 ${formatInvoiceNumber(updatedConfig.track, nextNum)}。`,
    });
  };

  const handleCopyBridgeScript = async () => {
    try {
      await navigator.clipboard.writeText(getLocalBridgeScriptContent());
      setCopiedBridge(true);
      setTimeout(() => setCopiedBridge(false), 2000);
    } catch {
      setShowBridgeCode(true);
    }
  };

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Printer size={18} className="text-blue-600" />
              WP-560 發票機與字軌管理 · {locName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              二聯式針打印表機連線控制、紙捲號碼校正與作廢跳號紀錄
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="關閉設定"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-1 bg-slate-50/70 shrink-0">
          {[
            { id: 'hardware', label: '1. 硬體連線與列印測試' },
            { id: 'roll', label: '2. 字軌與紙本對號' },
            { id: 'history', label: `3. 跳號／壞紙紀錄 (${skippedLogs.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id as any)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === tab.id
                  ? 'border-blue-600 text-blue-700 bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : feedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          {activeSection === 'hardware' && (
            <div className="space-y-5">
              {/* 接線與環境提示 */}
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-1.5">
                <p className="font-semibold text-slate-800">現場硬體接線說明（WinPOS WP-560）</p>
                <p>
                  原連接 CASIO V-R200 的 RJ-45 線材為 <span className="font-mono font-semibold text-slate-800">RS-232 序列埠</span>。請改以「USB 轉 RS-232」線接至櫃台電腦，並於下方選擇連線方式。
                </p>
                {isIframe && draft.transportMode === 'web_serial' && (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-amber-800">
                    <span>預覽框環境限制序列埠授權；正式出票請在獨立 Chrome / Edge 分頁開啟網址，或切換為「本機列印橋接」。</span>
                    <button
                      type="button"
                      onClick={handleCopyCurrentUrl}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-300 rounded text-[11px] font-semibold text-amber-900 hover:bg-amber-50 whitespace-nowrap shrink-0"
                    >
                      {copiedUrl ? <Check size={12} /> : <Copy size={12} />}
                      {copiedUrl ? '已複製網址' : '複製獨立分頁網址'}
                    </button>
                  </div>
                )}
              </div>

              {/* 傳輸方式選擇 */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">列印傳輸通道</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      id: 'web_serial',
                      title: 'USB / 序列埠直連',
                      desc: 'Chrome / Edge 免裝驅動直連 COM 埠',
                      icon: Usb,
                    },
                    {
                      id: 'local_bridge',
                      title: '本機列印橋接',
                      desc: '適合預覽框架或多裝置共用櫃台印表機',
                      icon: Server,
                    },
                    {
                      id: 'browser_print',
                      title: '標準列印預覽',
                      desc: '開出二聯式預覽視窗由系統印表機輸出',
                      icon: FileText,
                    },
                  ].map((mode) => {
                    const Icon = mode.icon;
                    const active = draft.transportMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setDraft({ ...draft, transportMode: mode.id as TransportMode })}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold text-xs mb-1">
                          <Icon size={15} className={active ? 'text-blue-600' : 'text-slate-400'} />
                          <span className="whitespace-nowrap">{mode.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">{mode.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Web Serial 連線控制列 */}
              {draft.transportMode === 'web_serial' && (
                <div className="p-4 rounded-lg border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-700">目前序列埠狀態</div>
                      <div className="text-sm font-mono font-bold mt-0.5 text-slate-900">
                        {isSerialConnected ? (
                          <span className="text-emerald-700">已連線 · {serialPortLabel}</span>
                        ) : (
                          <span className="text-slate-500">{isSerialSupported ? '未連線' : '此瀏覽器不支援 Web Serial'}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isSerialConnected ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={handleConnectSerial}
                          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          選擇並連線 WP-560
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={handleDisconnectSerial}
                          className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          中斷序列埠
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Local Bridge 設定區 */}
              {draft.transportMode === 'local_bridge' && (
                <div className="p-4 rounded-lg border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2 items-end">
                    <div className="flex-1 w-full">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">橋接服務位址</label>
                      <input
                        type="text"
                        value={draft.bridgeUrl}
                        onChange={(e) => setDraft({ ...draft, bridgeUrl: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                        placeholder="http://127.0.0.1:18666"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleTestBridge}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                    >
                      檢查橋接連線
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyBridgeScript}
                      className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedBridge ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      {copiedBridge ? '已複製橋接腳本' : '複製橋接腳本'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>將腳本存成 <code className="font-mono text-slate-700">wp560-bridge.mjs</code> 於櫃台電腦執行即可跨分頁出票。</span>
                    <button
                      type="button"
                      onClick={() => setShowBridgeCode((v) => !v)}
                      className="text-blue-600 hover:underline font-medium whitespace-nowrap"
                    >
                      {showBridgeCode ? '隱藏程式碼' : '檢視橋接腳本'}
                    </button>
                  </div>
                  {showBridgeCode && (
                    <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto max-h-48">
                      {getLocalBridgeScriptContent()}
                    </pre>
                  )}
                </div>
              )}

              {/* 通訊參數與版面微調 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">鮑率 (Baud Rate)</label>
                  <select
                    value={draft.baudRate}
                    onChange={(e) => setDraft({ ...draft, baudRate: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                  >
                    <option value={9600}>9600 (出廠預設)</option>
                    <option value={19200}>19200</option>
                    <option value={38400}>38400</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">頂部空行數</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={draft.topMarginLines}
                    onChange={(e) => setDraft({ ...draft, topMarginLines: Math.max(0, Number(e.target.value)) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">結束送紙行數</label>
                  <input
                    type="number"
                    min={2}
                    max={15}
                    value={draft.feedLinesAfter}
                    onChange={(e) => setDraft({ ...draft, feedLinesAfter: Math.max(2, Number(e.target.value)) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5 pb-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.beepOnFinish}
                      onChange={(e) => setDraft({ ...draft, beepOnFinish: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    列印完畢嗶聲提示
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.autoPrintOnCheckout}
                      onChange={(e) => setDraft({ ...draft, autoPrintOnCheckout: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    結帳預設開立發票
                  </label>
                </div>
              </div>

              {/* 機台測試動作按鈕 */}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleTestPrint}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Printer size={14} />
                  列印 Big5 測試樣張
                </button>
                {draft.transportMode === 'web_serial' && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy || !isSerialConnected}
                      onClick={handleFeedTest}
                      className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <ArrowDownToLine size={14} />
                      送紙 3 行
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !isSerialConnected}
                      onClick={handleBuzzerTest}
                      className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <Volume2 size={14} />
                      蜂鳴測試
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {activeSection === 'roll' && (
            <div className="space-y-5">
              {/* 當前捲號摘要 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg border border-slate-200 bg-slate-50">
                <div>
                  <div className="text-[11px] font-medium text-slate-500">下一張將開立號碼</div>
                  <div className="text-lg font-mono font-bold tabular-nums text-slate-900 mt-0.5">{nextFormatted}</div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">本捲剩餘張數</div>
                  <div
                    className={`text-lg font-mono font-bold tabular-nums mt-0.5 ${
                      remaining === 0
                        ? 'text-rose-600'
                        : remaining <= draft.lowPaperThreshold
                        ? 'text-amber-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {remaining} 張
                  </div>
                </div>
                <div className="flex items-center sm:justify-end">
                  <span className="text-xs text-slate-500">
                    {remaining === 0
                      ? '本捲已用罄，請更換新捲並校正號碼'
                      : remaining <= draft.lowPaperThreshold
                      ? '紙量偏低，請準備備用發票捲'
                      : '字軌庫存正常'}
                  </span>
                </div>
              </div>

              {/* 裝發票 SOP 對號設定 */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">字軌 (2 碼英文)</label>
                  <input
                    type="text"
                    maxLength={2}
                    value={draft.track}
                    onChange={(e) => setDraft({ ...draft, track: normalizeTrack(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold uppercase tracking-widest"
                    placeholder="AB"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">目前紙本號碼 (8 碼)</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={draft.currentNumber}
                    onChange={(e) => setDraft({ ...draft, currentNumber: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                    onBlur={() => setDraft((d) => ({ ...d, currentNumber: normalizeSerialNumber(d.currentNumber) }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold tabular-nums"
                    placeholder="10000001"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">本捲結束號碼 (8 碼)</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={draft.endNumber}
                    onChange={(e) => setDraft({ ...draft, endNumber: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                    onBlur={() => setDraft((d) => ({ ...d, endNumber: normalizeSerialNumber(d.endNumber) }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold tabular-nums"
                    placeholder="10000250"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">低張數提醒門檻</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={draft.lowPaperThreshold}
                    onChange={(e) => setDraft({ ...draft, lowPaperThreshold: Math.max(1, Number(e.target.value)) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* 門市抬頭資訊 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">發票抬頭名稱</label>
                  <input
                    type="text"
                    value={draft.storeTitle}
                    onChange={(e) => setDraft({ ...draft, storeTitle: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">本店統一編號 (選填)</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={draft.storeTaxId}
                    onChange={(e) => setDraft({ ...draft, storeTaxId: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                    className={`w-full px-3 py-2 border rounded-lg text-xs font-mono tabular-nums ${
                      storeTaxCheck.valid ? 'border-slate-300' : 'border-rose-400 bg-rose-50'
                    }`}
                    placeholder="8碼統編"
                  />
                  {!storeTaxCheck.valid && (
                    <p className="text-[11px] text-rose-600 mt-1">{storeTaxCheck.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">門市地址／電話備註</label>
                  <input
                    type="text"
                    value={draft.storeAddress}
                    onChange={(e) => setDraft({ ...draft, storeAddress: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* 卡紙 / 壞紙跳號工具 */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <SkipForward size={14} className="text-amber-600" />
                  卡紙或印壞跳號校正（作廢當前號碼並推進至下一號）
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={skipReason}
                    onChange={(e) => setSkipReason(e.target.value)}
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                    placeholder="輸入跳號原因（例如：裝紙定位測試、卡紙毀損）"
                  />
                  <button
                    type="button"
                    onClick={handleSkipCurrentNumber}
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw size={13} />
                    作廢 {nextFormatted} 並跳下一號
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'history' && (
            <div>
              {skippedLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                  此分店尚無紙本跳號／印壞作廢紀錄
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">作廢／跳號發票</th>
                        <th className="px-3 py-2.5">原因</th>
                        <th className="px-3 py-2.5">操作人員</th>
                        <th className="px-3 py-2.5 text-right">時間</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {skippedLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-rose-700">{log.invoiceNumber}</td>
                          <td className="px-3 py-2 text-slate-700">{log.reason}</td>
                          <td className="px-3 py-2 text-slate-500">{log.createdBy}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-400">
                            {new Date(log.createdAt).toLocaleString('zh-TW', {
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500">
            WP-560 提示：換捲定位完成後請長按機台「連線/蓋章」鍵 3 秒補蓋店章
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              關閉
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              儲存設定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
