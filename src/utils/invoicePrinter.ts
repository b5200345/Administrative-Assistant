// WinPOS / ViPOS WP-560 二聯式針打發票機與台灣字軌發票引擎

export type TransportMode = 'web_serial' | 'local_bridge' | 'browser_print';
export type InvoiceStatus = 'issued' | 'voided' | 'skipped' | 'print_failed';

export interface InvoiceRollConfig {
  locationId: string;
  track: string; // 2碼英文，如 AB
  currentNumber: string; // 8碼數字，如 10000001
  endNumber: string; // 本捲結束 8碼數字
  lowPaperThreshold: number;
  storeTitle: string;
  storeTaxId: string;
  storeAddress: string;
  transportMode: TransportMode;
  baudRate: number;
  bridgeUrl: string;
  topMarginLines: number;
  feedLinesAfter: number;
  beepOnFinish: boolean;
  autoPrintOnCheckout: boolean;
}

export interface InvoiceLineItem {
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  paymentMethodName?: string;
}

export interface InvoicePayload {
  invoiceNumber: string;
  issuedAt: string;
  locationId: string;
  locationName: string;
  storeTitle: string;
  storeTaxId?: string;
  storeAddress?: string;
  buyerTaxId?: string;
  customer?: string;
  cashier?: string;
  items: InvoiceLineItem[];
  totalAmount: number;
  paymentSummary: string;
  isTest?: boolean;
}

export interface SkippedInvoiceLog {
  id: string;
  locationId: string;
  invoiceNumber: string;
  reason: string;
  createdAt: string;
  createdBy: string;
}

const ROLL_CONFIG_PREFIX = 'idiving_invoice_roll_v1_';
const SKIP_LOG_PREFIX = 'idiving_invoice_skip_v1_';

export const DEFAULT_ROLL_CONFIGS: Record<string, InvoiceRollConfig> = {
  qiangang: {
    locationId: 'qiangang',
    track: 'AB',
    currentNumber: '00000001',
    endNumber: '00000250',
    lowPaperThreshold: 20,
    storeTitle: 'iDiving 愛潛水 (前港店)',
    storeTaxId: '',
    storeAddress: '台北市士林區前港街',
    transportMode: 'web_serial',
    baudRate: 9600,
    bridgeUrl: 'http://127.0.0.1:18666',
    topMarginLines: 2,
    feedLinesAfter: 6,
    beepOnFinish: true,
    autoPrintOnCheckout: true,
  },
  longdong: {
    locationId: 'longdong',
    track: 'AB',
    currentNumber: '00000501',
    endNumber: '00000750',
    lowPaperThreshold: 20,
    storeTitle: 'iDiving 愛潛水 (龍洞店)',
    storeTaxId: '',
    storeAddress: '新北市貢寮區龍洞街',
    transportMode: 'web_serial',
    baudRate: 9600,
    bridgeUrl: 'http://127.0.0.1:18666',
    topMarginLines: 2,
    feedLinesAfter: 6,
    beepOnFinish: true,
    autoPrintOnCheckout: true,
  },
};

export function loadInvoiceRollConfig(locationId: string): InvoiceRollConfig {
  const fallback = DEFAULT_ROLL_CONFIGS[locationId] || {
    ...DEFAULT_ROLL_CONFIGS.qiangang,
    locationId,
  };
  try {
    const raw = localStorage.getItem(`${ROLL_CONFIG_PREFIX}${locationId}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed, locationId };
  } catch {
    return fallback;
  }
}

export function saveInvoiceRollConfig(config: InvoiceRollConfig): void {
  try {
    localStorage.setItem(`${ROLL_CONFIG_PREFIX}${config.locationId}`, JSON.stringify(config));
  } catch (e) {
    console.warn('無法儲存發票設定至本機:', e);
  }
}

export function loadSkippedInvoices(locationId: string): SkippedInvoiceLog[] {
  try {
    const raw = localStorage.getItem(`${SKIP_LOG_PREFIX}${locationId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordSkippedInvoice(entry: SkippedInvoiceLog): SkippedInvoiceLog[] {
  const list = loadSkippedInvoices(entry.locationId);
  const next = [entry, ...list].slice(0, 100);
  try {
    localStorage.setItem(`${SKIP_LOG_PREFIX}${entry.locationId}`, JSON.stringify(next));
  } catch (e) {
    console.warn('無法儲存跳號紀錄:', e);
  }
  return next;
}

export function normalizeTrack(track: string): string {
  return track.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2);
}

export function normalizeSerialNumber(num: string): string {
  const digits = num.replace(/\D/g, '').slice(0, 8);
  return digits.padStart(8, '0');
}

export function formatInvoiceNumber(track: string, num: string): string {
  const t = normalizeTrack(track) || '--';
  const n = normalizeSerialNumber(num);
  return `${t}-${n}`;
}

export function incrementSerialNumber(num: string): string {
  const n = parseInt(num.replace(/\D/g, '') || '0', 10);
  return String(n + 1).padStart(8, '0');
}

export function getRemainingInvoiceCount(currentNumber: string, endNumber: string): number {
  const cur = parseInt(currentNumber.replace(/\D/g, '') || '0', 10);
  const end = parseInt(endNumber.replace(/\D/g, '') || '0', 10);
  if (isNaN(cur) || isNaN(end) || end < cur) return 0;
  return end - cur + 1;
}

/**
 * 台灣營利事業統一編號 8 碼邏輯檢核（含財政部 112 年起 mod 5 規則）
 */
export function validateTaiwanTaxId(taxId: string): { valid: boolean; message?: string } {
  const cleaned = taxId.trim();
  if (!cleaned) return { valid: true };
  if (!/^\d{8}$/.test(cleaned)) {
    return { valid: false, message: '統一編號必須為 8 碼純數字' };
  }
  const weights = [1, 2, 1, 2, 1, 2, 4, 1];
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const prod = parseInt(cleaned[i], 10) * weights[i];
    sum += Math.floor(prod / 10) + (prod % 10);
  }
  const isValid = sum % 5 === 0 || (cleaned[6] === '7' && (sum + 1) % 5 === 0);
  return isValid
    ? { valid: true }
    : { valid: false, message: '統一編號檢核碼不正確，請再確認' };
}

// ============================================================================
// Big5 (CP950) 編碼器：利用瀏覽器內建 TextDecoder('big5') 反查建立對照表
// ============================================================================
let big5EncodeMap: Map<string, [number, number]> | null = null;

function getBig5Map(): Map<string, [number, number]> {
  if (big5EncodeMap) return big5EncodeMap;
  const map = new Map<string, [number, number]>();
  try {
    const decoder = new TextDecoder('big5');
    for (let b1 = 0xa1; b1 <= 0xf9; b1++) {
      for (let b2 = 0x40; b2 <= 0xfe; b2++) {
        if (b2 >= 0x7f && b2 <= 0xa0) continue;
        const ch = decoder.decode(new Uint8Array([b1, b2]));
        if (ch && ch !== '\uFFFD' && !map.has(ch)) {
          map.set(ch, [b1, b2]);
        }
      }
    }
  } catch (e) {
    console.warn('Big5 decoder fallback active:', e);
  }
  big5EncodeMap = map;
  return map;
}

export function encodeBig5(text: string): number[] {
  const map = getBig5Map();
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) {
      bytes.push(code);
    } else {
      const pair = map.get(ch);
      if (pair) {
        bytes.push(pair[0], pair[1]);
      } else {
        bytes.push(0x3f); // '?'
      }
    }
  }
  return bytes;
}

export function getDisplayWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) < 0x80 ? 1 : 2;
  }
  return w;
}

export function truncateByWidth(text: string, maxWidth: number): string {
  let out = '';
  let w = 0;
  for (const ch of text) {
    const cw = ch.charCodeAt(0) < 0x80 ? 1 : 2;
    if (w + cw > maxWidth) break;
    out += ch;
    w += cw;
  }
  return out;
}

export function formatTwoColumns(left: string, right: string, totalWidth = 32): string {
  const rightW = getDisplayWidth(right);
  const maxLeftW = Math.max(4, totalWidth - rightW - 1);
  const trimmedLeft = truncateByWidth(left, maxLeftW);
  const leftW = getDisplayWidth(trimmedLeft);
  const spaces = Math.max(1, totalWidth - leftW - rightW);
  return `${trimmedLeft}${' '.repeat(spaces)}${right}`;
}

export function formatRocDateTime(isoString: string): string {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  const rocYear = d.getFullYear() - 1911;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${rocYear}/${mm}/${dd} ${hh}:${min}:${ss}`;
}

/**
 * 產生 WinPOS WP-560 二聯式針打機 ESC/POS + Big5 指令位元組
 * 預設紙寬 32 半形字元（適用於台灣標準二聯式 76mm 收銀機發票紙捲）
 */
export function buildWp560EscPosBytes(
  payload: InvoicePayload,
  config: Pick<InvoiceRollConfig, 'topMarginLines' | 'feedLinesAfter' | 'beepOnFinish'>
): Uint8Array {
  const out: number[] = [];
  const pushBytes = (...arr: number[]) => out.push(...arr);
  const pushLine = (line = '') => {
    out.push(...encodeBig5(line), 0x0a);
  };

  // 1. 初始化印表機 + 切換繁體中文雙位元組模式 (FS &)
  pushBytes(0x1b, 0x40); // ESC @
  pushBytes(0x1c, 0x26); // FS &

  // 2. 頂部進紙微調
  for (let i = 0; i < Math.max(0, config.topMarginLines || 0); i++) {
    pushBytes(0x0a);
  }

  // 3. 置中抬頭與測試註記
  pushBytes(0x1b, 0x61, 0x01); // ESC a 1 (Center)
  pushBytes(0x1b, 0x45, 0x01); // ESC E 1 (Bold)
  pushLine(payload.isTest ? `【列印測試樣張】${payload.storeTitle}` : payload.storeTitle);
  pushBytes(0x1b, 0x45, 0x00); // ESC E 0

  if (payload.storeTaxId) {
    pushLine(`統編: ${payload.storeTaxId}`);
  }
  if (payload.storeAddress) {
    pushLine(truncateByWidth(payload.storeAddress, 32));
  }

  // 4. 靠左明細區
  pushBytes(0x1b, 0x61, 0x00); // ESC a 0 (Left)
  pushLine('--------------------------------');
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(`發票號碼: ${payload.invoiceNumber}`);
  pushBytes(0x1b, 0x45, 0x00);
  pushLine(`日期: ${formatRocDateTime(payload.issuedAt)}`);
  if (payload.buyerTaxId) {
    pushLine(`買受人統編: ${payload.buyerTaxId}`);
  }
  if (payload.customer && payload.customer !== '散客') {
    pushLine(`客戶: ${truncateByWidth(payload.customer, 26)}`);
  }
  pushLine('--------------------------------');
  pushLine(formatTwoColumns('品項名稱 x數量', '金額'));

  payload.items.forEach((item) => {
    const label = `${item.name}${item.quantity > 1 ? ` x${item.quantity}` : ''}`;
    const priceStr = `$${item.amount.toLocaleString('en-US')}`;
    pushLine(formatTwoColumns(label, priceStr, 32));
  });

  pushLine('--------------------------------');
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(formatTwoColumns('合計 (含稅)', `NT$${payload.totalAmount.toLocaleString('en-US')}`, 32));
  pushBytes(0x1b, 0x45, 0x00);
  pushLine(`付款: ${truncateByWidth(payload.paymentSummary, 26)}`);
  pushLine(`門市/人員: ${payload.locationName} / ${payload.cashier || '櫃台'}`);
  pushLine('================================');

  // 5. 送紙至撕紙處
  const feed = Math.max(2, config.feedLinesAfter || 6);
  for (let i = 0; i < feed; i++) {
    pushBytes(0x0a);
  }

  // 6. 完成列印蜂鳴提醒（對應 WP-560 嗶聲提示注意事項）
  if (config.beepOnFinish) {
    pushBytes(0x07); // BEL
  }

  return new Uint8Array(out);
}

// ============================================================================
// Web Serial API 序列埠直連控制器 (Chrome / Edge 獨立視窗適用)
// ============================================================================
class Wp560SerialDriver {
  private port: any = null;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  isInsideIframe(): boolean {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }

  isConnected(): boolean {
    return Boolean(this.port && this.port.readable !== undefined && this.port.writable);
  }

  getPortLabel(): string {
    if (!this.port) return '未連線';
    try {
      const info = this.port.getInfo?.();
      if (info?.usbVendorId) {
        return `USB 序列埠 (VID:${info.usbVendorId.toString(16).toUpperCase()})`;
      }
    } catch {
      // ignore
    }
    return 'RS-232 序列埠已連線';
  }

  async connect(baudRate = 9600): Promise<string> {
    if (!this.isSupported()) {
      throw new Error('此瀏覽器不支援 Web Serial API，請改用電腦版 Chrome 或 Edge，或切換為「本機列印橋接」。');
    }
    const navSerial = (navigator as any).serial;
    try {
      const selectedPort = await navSerial.requestPort();
      if (this.port && this.port !== selectedPort) {
        await this.disconnect();
      }
      if (!selectedPort.writable) {
        await selectedPort.open({
          baudRate,
          dataBits: 8,
          stopBits: 1,
          parity: 'none',
          flowControl: 'none',
        });
      }
      this.port = selectedPort;
      return this.getPortLabel();
    } catch (err: any) {
      if (err?.name === 'SecurityError' || String(err?.message || '').includes('permissions policy')) {
        throw new Error('目前處於內嵌預覽框架中，瀏覽器安全原則限制序列埠存取。請點擊上方「開啟獨立視窗」執行，或切換為「本機列印橋接 / 標準列印」。');
      }
      if (err?.name === 'NotFoundError') {
        throw new Error('已取消選擇連接埠。');
      }
      throw new Error(err?.message || '無法開啟序列埠，請確認 USB 轉 RS-232 驅動與接線是否正常。');
    }
  }

  async tryAutoReconnect(baudRate = 9600): Promise<string | null> {
    if (!this.isSupported() || this.isInsideIframe()) return null;
    try {
      const navSerial = (navigator as any).serial;
      const ports = await navSerial.getPorts();
      if (!Array.isArray(ports) || ports.length === 0) return null;
      const targetPort = ports[0];
      if (!targetPort.writable) {
        await targetPort.open({
          baudRate,
          dataBits: 8,
          stopBits: 1,
          parity: 'none',
          flowControl: 'none',
        });
      }
      this.port = targetPort;
      return this.getPortLabel();
    } catch {
      return null;
    }
  }

  async reconnect(baudRate = 9600): Promise<string> {
    if (!this.isSupported()) {
      throw new Error('此瀏覽器不支援 Web Serial API，請改用電腦版 Chrome 或 Edge，或切換為「本機列印橋接」。');
    }
    if (this.port) {
      try {
        if (this.port.writable || this.port.readable) {
          await this.port.close();
        }
        await this.port.open({
          baudRate,
          dataBits: 8,
          stopBits: 1,
          parity: 'none',
          flowControl: 'none',
        });
        return this.getPortLabel();
      } catch {
        this.port = null;
      }
    }
    const autoLabel = await this.tryAutoReconnect(baudRate);
    if (autoLabel) return autoLabel;
    return this.connect(baudRate);
  }

  subscribeDisconnect(onDisconnected: () => void): () => void {
    if (!this.isSupported()) return () => {};
    const navSerial = (navigator as any).serial;
    const handler = (event: any) => {
      if (!this.port || event?.target === this.port) {
        this.port = null;
        onDisconnected();
      }
    };
    navSerial.addEventListener('disconnect', handler);
    return () => navSerial.removeEventListener('disconnect', handler);
  }

  async disconnect(): Promise<void> {
    if (!this.port) return;
    try {
      if (this.port.writable || this.port.readable) {
        await this.port.close();
      }
    } catch {
      // ignore close errors
    } finally {
      this.port = null;
    }
  }

  async writeBytes(data: Uint8Array): Promise<void> {
    if (!this.port || !this.port.writable) {
      throw new Error('WP-560 尚未連線至序列埠，請先於「發票機設定」連線序列埠。');
    }
    const writer = this.port.writable.getWriter();
    try {
      // 分段送出避免針打機緩衝區溢位
      const CHUNK_SIZE = 256;
      for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
        const chunk = data.slice(offset, offset + CHUNK_SIZE);
        await writer.write(chunk);
      }
    } finally {
      writer.releaseLock();
    }
  }

  async sendFeedPaper(lines = 3): Promise<void> {
    const bytes = new Uint8Array([0x1b, 0x40, ...Array(Math.max(1, lines)).fill(0x0a)]);
    await this.writeBytes(bytes);
  }

  async sendBuzzer(): Promise<void> {
    await this.writeBytes(new Uint8Array([0x07]));
  }
}

export const wp560Serial = new Wp560SerialDriver();

// ============================================================================
// 本機列印橋接 (Local Bridge) 與統一派送介面
// ============================================================================
export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function checkLocalBridgeHealth(bridgeUrl: string): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = bridgeUrl.replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${cleanUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, message: `橋接服務回應異常 (${res.status})` };
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      message: data.port ? `橋接服務運作中 (${data.port})` : '本機橋接服務連線正常',
    };
  } catch {
    return {
      ok: false,
      message: '找不到本機列印橋接程式，請確認櫃台電腦是否已啟動橋接腳本。',
    };
  }
}

export async function sendBytesToBridge(bridgeUrl: string, bytes: Uint8Array, baudRate: number): Promise<void> {
  const cleanUrl = bridgeUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanUrl}/print`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataBase64: uint8ToBase64(bytes),
      baudRate,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `本機列印橋接傳送失敗 (${res.status})`);
  }
}

export async function dispatchWp560Print(
  payload: InvoicePayload,
  config: InvoiceRollConfig
): Promise<{ ok: boolean; mode: TransportMode; error?: string }> {
  if (config.transportMode === 'browser_print') {
    return { ok: true, mode: 'browser_print' };
  }

  const bytes = buildWp560EscPosBytes(payload, config);

  if (config.transportMode === 'web_serial') {
    try {
      await wp560Serial.writeBytes(bytes);
      return { ok: true, mode: 'web_serial' };
    } catch (err: any) {
      return { ok: false, mode: 'web_serial', error: err?.message || '序列埠列印失敗' };
    }
  }

  if (config.transportMode === 'local_bridge') {
    try {
      await sendBytesToBridge(config.bridgeUrl, bytes, config.baudRate);
      return { ok: true, mode: 'local_bridge' };
    } catch (err: any) {
      return { ok: false, mode: 'local_bridge', error: err?.message || '本機橋接列印失敗' };
    }
  }

  return { ok: false, mode: config.transportMode, error: '未知的列印傳輸模式' };
}

export function getLocalBridgeScriptContent(): string {
  return `// WinPOS WP-560 本機列印橋接程式 (Node.js)
// 使用方式：
// 1. npm install serialport
// 2. 將下方 COM_PORT 改為裝置管理員中的序列埠 (例如 COM3 或 /dev/tty.usbserial-0001)
// 3. 執行 node wp560-bridge.mjs

import http from 'node:http';
import { SerialPort } from 'serialport';

const PORT = 18666;
const COM_PORT = process.env.WP560_COM || 'COM3';
const BAUD_RATE = Number(process.env.WP560_BAUD || 9600);

const serial = new SerialPort({ path: COM_PORT, baudRate: BAUD_RATE, autoOpen: false });

function ensureOpen() {
  return new Promise((resolve, reject) => {
    if (serial.isOpen) return resolve();
    serial.open((err) => (err ? reject(err) : resolve()));
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, port: COM_PORT, baudRate: BAUD_RATE }));
  }

  if (req.method === 'POST' && req.url === '/print') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', async () => {
      try {
        const { dataBase64 } = JSON.parse(body || '{}');
        const buffer = Buffer.from(dataBase64, 'base64');
        await ensureOpen();
        serial.write(buffer, (err) => {
          if (err) {
            res.writeHead(500);
            return res.end(err.message);
          }
          serial.drain(() => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
        });
      } catch (e) {
        res.writeHead(500);
        res.end(e.message || '列印失敗');
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`WP-560 列印橋接服務已啟動於 http://127.0.0.1:\${PORT} -> \${COM_PORT}\`);
});
`;
}
