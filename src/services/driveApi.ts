import type { RawSarabanRecord, SarabanDoc } from '../types/saraban';
import {
  docToRawRecord,
  formatFileSizeLabel,
  mapRawRecordToDoc,
  normalizeMemoDocNumbers,
  prepareFileForUpload,
} from '../utils/sarabanUtils';

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwAoTN_6vHyRBG7ffTjGDBmXU9rXFzedzFKL4ntSQ_umUyLsr1Hyw1DIHY82fMNeSyNCQ/exec';

const SUPERSEDED_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbz_8BWpjt04SLRb0cBx60vkXp1RGT7QVfo7ZQkfW5YrKccQTiGRtf98BGDNv2NZlvqs/exec';

const SCRIPT_URL_STORAGE_KEY = 'esaraban_apps_script_url_v1';
const DOCS_CACHE_KEY = 'esaraban_docs_cache_v1';
const DOCS_BACKUP_KEY = 'esaraban_docs_backup_v1';
const ACK_OVERRIDES_KEY = 'esaraban_ack_records_v1';

export interface AckOverrideEntry {
  ackStatus: string;
  ackTime: string;
  updatedAt: number;
}

export function loadAckOverrides(): Record<string, AckOverrideEntry> {
  try {
    const raw = localStorage.getItem(ACK_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AckOverrideEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getAckOverride(docId: string | number): AckOverrideEntry | null {
  const map = loadAckOverrides();
  return map[String(docId)] || null;
}

export function saveAckOverride(
  docId: string | number,
  ackStatus: string,
  ackTime: string
): void {
  try {
    const map = loadAckOverrides();
    map[String(docId)] = {
      ackStatus,
      ackTime: ackTime || '-',
      updatedAt: Date.now(),
    };
    localStorage.setItem(ACK_OVERRIDES_KEY, JSON.stringify(map));
  } catch {}
}

export function restoreAckOverride(
  docId: string | number,
  previous: AckOverrideEntry | null
): void {
  try {
    const map = loadAckOverrides();
    if (previous) {
      map[String(docId)] = previous;
    } else {
      delete map[String(docId)];
    }
    localStorage.setItem(ACK_OVERRIDES_KEY, JSON.stringify(map));
  } catch {}
}

export function removeAckOverride(docId: string | number): void {
  try {
    const map = loadAckOverrides();
    if (Object.prototype.hasOwnProperty.call(map, String(docId))) {
      delete map[String(docId)];
      localStorage.setItem(ACK_OVERRIDES_KEY, JSON.stringify(map));
    }
  } catch {}
}

function parseThaiAckTimestampMs(value?: string | null): number {
  const text = String(value || '').trim();
  if (!text || text === '-') return 0;
  const m = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return 0;
  let year = Number(m[3]);
  if (year > 2400) year -= 543;
  const month = Number(m[2]);
  const day = Number(m[1]);
  const hour = m[4] ? Number(m[4]) : 0;
  const minute = m[5] ? Number(m[5]) : 0;
  if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) return 0;
  return Date.UTC(year, month - 1, day, hour, minute);
}

export function applyAckOverridesToDocs(docs: SarabanDoc[]): SarabanDoc[] {
  const overrides = loadAckOverrides();
  if (!overrides || Object.keys(overrides).length === 0) return docs;

  let changed = false;
  const next = docs.map((doc) => {
    const entry = overrides[String(doc.id)];
    if (!entry) return doc;

    const entryTime = String(entry.ackTime || '').trim();
    const serverTime = String(doc.ackTime || '').trim();
    const hasEntryTime = Boolean(entryTime && entryTime !== '-');
    const hasServerTime = Boolean(serverTime && serverTime !== '-');

    const entryAcked = entry.ackStatus === 'รับทราบแล้ว';
    const serverAcked = doc.ackStatus === 'รับทราบแล้ว';

    const entryMs = parseThaiAckTimestampMs(entryTime);
    const serverMs = parseThaiAckTimestampMs(serverTime);
    const useEntryTime =
      hasEntryTime && (!hasServerTime || (entryMs > 0 && entryMs > serverMs));
    const nextAckStatus = entryAcked && !serverAcked ? 'รับทราบแล้ว' : doc.ackStatus;
    const nextAckTime = useEntryTime ? entryTime : doc.ackTime;

    if (nextAckStatus === doc.ackStatus && nextAckTime === doc.ackTime) {
      return doc;
    }

    changed = true;
    return {
      ...doc,
      ackStatus: nextAckStatus,
      ackTime: nextAckTime,
    };
  });

  return changed ? next : docs;
}

export function getConfiguredScriptUrl(): string {
  try {
    const saved = localStorage.getItem(SCRIPT_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      const trimmed = saved.trim();
      if (trimmed === SUPERSEDED_SCRIPT_URL) {
        localStorage.removeItem(SCRIPT_URL_STORAGE_KEY);
        return DEFAULT_APPS_SCRIPT_URL;
      }
      return trimmed;
    }
  } catch {}
  return DEFAULT_APPS_SCRIPT_URL;
}

export function setConfiguredScriptUrl(url: string): void {
  const trimmed = url.trim();
  if (
    !trimmed.startsWith('https://script.google.com/macros/s/') ||
    !trimmed.endsWith('/exec')
  ) {
    throw new Error('URL ของ Google Apps Script ต้องขึ้นต้นด้วย https://script.google.com/macros/s/ และลงท้ายด้วย /exec');
  }
  localStorage.setItem(SCRIPT_URL_STORAGE_KEY, trimmed);
}

export function resetConfiguredScriptUrl(): void {
  try {
    localStorage.removeItem(SCRIPT_URL_STORAGE_KEY);
  } catch {}
}

export function loadDocsCache(): SarabanDoc[] {
  try {
    const raw = localStorage.getItem(DOCS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { docs?: SarabanDoc[] };
    if (parsed && Array.isArray(parsed.docs)) {
      return applyAckOverridesToDocs(normalizeMemoDocNumbers(parsed.docs));
    }
  } catch {}
  return [];
}

export function loadBackupSnapshot(): SarabanDoc[] {
  try {
    const raw = localStorage.getItem(DOCS_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { docs?: SarabanDoc[] };
    if (parsed && Array.isArray(parsed.docs)) {
      return normalizeMemoDocNumbers(parsed.docs);
    }
  } catch {}
  return [];
}

export function saveDocsCache(docs: SarabanDoc[]): void {
  try {
    const payload = JSON.stringify({
      ts: Date.now(),
      docs,
    });
    localStorage.setItem(DOCS_CACHE_KEY, payload);
    if (docs.length > 0) {
      localStorage.setItem(DOCS_BACKUP_KEY, payload);
    }
  } catch {}
}

function isPreviewHost(): boolean {
  const host = String(window.location.hostname || '').toLowerCase();
  return host.endsWith('.run.app') || host === 'localhost' || host === '127.0.0.1';
}

function getDriveEndpoints(queryString = '', overrideUrl?: string): { url: string; useProxyHeader: boolean }[] {
  const scriptUrl = (overrideUrl || getConfiguredScriptUrl()).trim();
  const sep = scriptUrl.includes('?') ? '&' : '?';
  const directUrl = queryString ? `${scriptUrl}${sep}${queryString}` : scriptUrl;
  const proxyParams = new URLSearchParams(queryString);
  proxyParams.set('_scriptUrl', scriptUrl);
  const proxyUrl = `/api/drive-proxy?${proxyParams.toString()}`;

  if (isPreviewHost()) {
    return [
      { url: proxyUrl, useProxyHeader: true },
      { url: directUrl, useProxyHeader: false },
    ];
  }
  return [{ url: directUrl, useProxyHeader: false }];
}

class RequestTimeoutError extends Error {
  readonly isTimeout = true;
  constructor(message = 'การเชื่อมต่อใช้เวลานานเกินกำหนด') {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

function isTimeoutError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof RequestTimeoutError) return true;
  if (typeof err === 'object' && 'isTimeout' in err && (err as { isTimeout?: boolean }).isTimeout) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('ใช้เวลานานเกินกำหนด') || msg.includes('timeout');
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  let timedOut = false;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(externalSignal.reason), {
        once: true,
      });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new RequestTimeoutError('การเชื่อมต่อใช้เวลานานเกินกำหนด'));
  }, timeoutMs);

  try {
    const isRelative = url.startsWith('/');
    return await fetch(url, {
      ...options,
      credentials: isRelative ? 'same-origin' : 'omit',
      mode: isRelative ? 'same-origin' : 'cors',
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new RequestTimeoutError('การเชื่อมต่อใช้เวลานานเกินกำหนด');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

interface CompactListResponse {
  status: string;
  message?: string;
  format?: string;
  headers?: string[];
  rows?: unknown[][];
  data?: RawSarabanRecord[];
}

function parseDriveListPayload(result: CompactListResponse): SarabanDoc[] {
  if (result.format === 'compact' && Array.isArray(result.headers) && Array.isArray(result.rows)) {
    const headers = result.headers;
    const docs = result.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((key, idx) => {
        if (row[idx] !== undefined && row[idx] !== null && row[idx] !== '') {
          obj[key] = row[idx];
        }
      });
      return mapRawRecordToDoc(obj as unknown as RawSarabanRecord);
    });
    return normalizeMemoDocNumbers(docs);
  }
  const allRows = Array.isArray(result.data) ? result.data : [];
  return normalizeMemoDocNumbers(allRows.map(mapRawRecordToDoc));
}

export async function fetchDocumentsFromDrive(
  signal?: AbortSignal,
  overrideUrl?: string
): Promise<SarabanDoc[]> {
  const scriptUrl = (overrideUrl || getConfiguredScriptUrl()).trim();
  const endpoints = getDriveEndpoints(`action=list&mode=compact&_t=${Date.now()}`, scriptUrl);
  let lastError: unknown = null;

  for (const endpoint of endpoints) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const headers: Record<string, string> = {};
      if (endpoint.useProxyHeader) {
        headers['x-apps-script-url'] = scriptUrl;
      }
      const response = await fetchWithTimeout(
        endpoint.url,
        { method: 'GET', headers, signal },
        14000
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const text = await response.text();
      const parsed = JSON.parse(text) as CompactListResponse;
      if (!parsed || parsed.status !== 'success') {
        throw new Error(parsed?.message || 'ไม่สามารถดึงข้อมูลจาก Google Drive ได้');
      }
      const docs = applyAckOverridesToDocs(parseDriveListPayload(parsed));
      if (!overrideUrl && docs.length === 0 && scriptUrl !== DEFAULT_APPS_SCRIPT_URL) {
        const defaultDocs = await fetchDocumentsFromDrive(signal, DEFAULT_APPS_SCRIPT_URL);
        if (defaultDocs.length > 0) {
          resetConfiguredScriptUrl();
          return defaultDocs;
        }
      }
      return docs;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('ไม่สามารถเชื่อมต่อ Google Drive ได้');
}

export interface DriveTrashSummary {
  trashedCount: number;
  skippedCount: number;
  results?: { fileId?: string; fileName?: string; url?: string; status: string; message?: string }[];
}

export async function callDriveApi<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
  overrideUrl?: string
): Promise<T & { status: string; message?: string; fileUrl?: string; driveTrash?: DriveTrashSummary | null }> {
  const scriptUrl = (overrideUrl || getConfiguredScriptUrl()).trim();
  const endpoints = getDriveEndpoints('', scriptUrl);
  const action = String(payload.action || '');
  const timeoutMs =
    action === 'uploadFile' || action === 'organizeDriveFolders'
      ? 180000
      : action === 'insertBatch'
      ? 90000
      : 30000;
  let lastError: unknown = null;

  for (const endpoint of endpoints) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'text/plain;charset=utf-8',
      };
      if (endpoint.useProxyHeader) {
        headers['x-apps-script-url'] = scriptUrl;
      }

      const response = await fetchWithTimeout(
        endpoint.url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        },
        timeoutMs
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const text = await response.text();
      const result = JSON.parse(text) as T & {
        status: string;
        message?: string;
        fileUrl?: string;
        driveTrash?: DriveTrashSummary | null;
      };
      if (!result || result.status !== 'success') {
        throw new Error(result?.message || 'ไม่สามารถดำเนินการกับ Google Drive ได้');
      }
      return result;
    } catch (err) {
      lastError = err;
      if (isTimeoutError(err) && action === 'uploadFile') {
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('ไม่สามารถดำเนินการกับ Google Drive ได้');
}

export async function deleteFilesInDrive(
  fileUrls: string[],
  overrideUrl?: string
): Promise<{ supported: boolean; trashedCount: number; skippedCount: number }> {
  const cleanUrls = fileUrls.map((u) => String(u || '').trim()).filter(Boolean);
  if (cleanUrls.length === 0) {
    return { supported: true, trashedCount: 0, skippedCount: 0 };
  }
  try {
    const res = await callDriveApi<DriveTrashSummary>(
      {
        action: 'deleteFiles',
        fileUrls: cleanUrls,
      },
      overrideUrl
    );
    return {
      supported: true,
      trashedCount: Number(res.trashedCount || 0),
      skippedCount: Number(res.skippedCount || 0),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('Unsupported POST action') ||
      msg.includes('Unknown POST action')
    ) {
      return { supported: false, trashedCount: 0, skippedCount: 0 };
    }
    throw err;
  }
}

export interface OrganizeDriveFoldersSummary {
  totalRecords: number;
  totalDriveFiles: number;
  movedCount: number;
  alreadyInPlaceCount: number;
  skippedOutsideCount: number;
  skippedNonDriveCount: number;
  errorCount: number;
  folderCounts?: Record<string, number>;
}

export async function organizeDriveFolders(
  overrideUrl?: string
): Promise<OrganizeDriveFoldersSummary> {
  try {
    const res = await callDriveApi<OrganizeDriveFoldersSummary>(
      { action: 'organizeDriveFolders' },
      overrideUrl
    );
    return {
      totalRecords: Number(res.totalRecords || 0),
      totalDriveFiles: Number(res.totalDriveFiles || 0),
      movedCount: Number(res.movedCount || 0),
      alreadyInPlaceCount: Number(res.alreadyInPlaceCount || 0),
      skippedOutsideCount: Number(res.skippedOutsideCount || 0),
      skippedNonDriveCount: Number(res.skippedNonDriveCount || 0),
      errorCount: Number(res.errorCount || 0),
      folderCounts: res.folderCounts || {},
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('Unsupported POST action') ||
      msg.includes('Unknown POST action')
    ) {
      throw new Error(
        'Apps Script ที่เชื่อมต่ออยู่ยังไม่รองรับคำสั่งจัดระเบียบโฟลเดอร์ กรุณานำโค้ดล่าสุดจากไฟล์ Code.gs ไปวางและ Deploy เวอร์ชันใหม่ก่อนครับ'
      );
    }
    throw err;
  }
}

export interface UploadedDriveFileResult {
  fileName: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  compressed: boolean;
}

export async function uploadFileToDrive(
  file: File,
  options: {
    onPhase?: (label: string) => void;
    overrideUrl?: string;
    phaseSuffix?: string;
    docType?: string;
    fiscalYear?: string;
  } = {}
): Promise<UploadedDriveFileResult> {
  const prepared = await prepareFileForUpload(file, options.onPhase);
  const sizeLabel = formatFileSizeLabel(prepared.fileSize);
  const suffix = options.phaseSuffix ? ` ${options.phaseSuffix}` : '';
  options.onPhase?.(
    prepared.compressed
      ? `ย่อรูปเหลือ ${sizeLabel} · กำลังอัปโหลดขึ้น Drive${suffix}...`
      : `กำลังอัปโหลดไฟล์ขึ้น Drive (${sizeLabel})${suffix}...`
  );

  const scriptUrl = (options.overrideUrl || getConfiguredScriptUrl()).trim();
  const bodyStr = JSON.stringify({
    action: 'uploadFile',
    fileData: prepared.base64Data,
    mimeType: prepared.mimeType,
    fileName: prepared.fileName,
    ...(options.docType ? { docType: options.docType } : {}),
    ...(options.fiscalYear ? { fiscalYear: options.fiscalYear } : {}),
  });

  // Upload directly to Google Apps Script first (1 hop, faster, bypasses Cloud Run 32 MB proxy limit).
  // Fall back to /api/drive-proxy only on non-timeout network/CORS errors when payload fits proxy limits.
  const proxyParams = new URLSearchParams();
  proxyParams.set('_scriptUrl', scriptUrl);
  const proxyUrl = `/api/drive-proxy?${proxyParams.toString()}`;

  const endpoints: { url: string; useProxyHeader: boolean }[] = [
    { url: scriptUrl, useProxyHeader: false },
  ];
  if (isPreviewHost() && bodyStr.length <= 28 * 1024 * 1024) {
    endpoints.push({ url: proxyUrl, useProxyHeader: true });
  }

  let lastError: unknown = null;
  for (const endpoint of endpoints) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'text/plain;charset=utf-8',
      };
      if (endpoint.useProxyHeader) {
        headers['x-apps-script-url'] = scriptUrl;
      }

      const response = await fetchWithTimeout(
        endpoint.url,
        {
          method: 'POST',
          headers,
          body: bodyStr,
        },
        180000
      );

      if (!response.ok) {
        if (response.status === 413) {
          throw new Error('ไฟล์มีขนาดใหญ่เกินที่ระบบรับได้ กรุณาลดขนาดไฟล์ก่อนอัปโหลด');
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const text = await response.text();
      const result = JSON.parse(text) as { status?: string; message?: string; fileUrl?: string };
      if (!result || result.status !== 'success' || !result.fileUrl) {
        throw new Error(result?.message || 'อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ');
      }

      return {
        fileName: prepared.fileName,
        fileUrl: result.fileUrl,
        fileSize: prepared.fileSize,
        mimeType: prepared.mimeType,
        compressed: prepared.compressed,
      };
    } catch (err) {
      lastError = err;
      if (isTimeoutError(err)) {
        throw new Error(
          `อัปโหลดไฟล์ (${sizeLabel}) ใช้เวลานานเกิน 3 นาที กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต หรือลดขนาดไฟล์ PDF ก่อนลองใหม่`
        );
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ');
}

export async function pingAppsScript(urlToTest: string): Promise<{
  status: string;
  message?: string;
  sheetName?: string;
  rowCount?: number;
  folderName?: string;
  folderId?: string;
}> {
  const trimmed = urlToTest.trim();
  const endpoints = getDriveEndpoints(`action=ping&_t=${Date.now()}`, trimmed);
  let lastError: unknown = null;

  for (const endpoint of endpoints) {
    try {
      const headers: Record<string, string> = {};
      if (endpoint.useProxyHeader) {
        headers['x-apps-script-url'] = trimmed;
      }
      const response = await fetchWithTimeout(endpoint.url, { method: 'GET', headers }, 12000);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as {
        status: string;
        message?: string;
        sheetName?: string;
        rowCount?: number;
        folderName?: string;
        folderId?: string;
      };
      if (data.status !== 'success') {
        throw new Error(data.message || 'ไม่สามารถทดสอบการเชื่อมต่อได้');
      }
      return data;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('ทดสอบการเชื่อมต่อไม่สำเร็จ');
}

export async function syncDocumentsToSheet(
  sourceDocs: SarabanDoc[],
  targetUrl: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ inserted: number; skipped: number; totalSource: number }> {
  const cleanUrl = targetUrl.trim();
  if (
    !cleanUrl.startsWith('https://script.google.com/macros/s/') ||
    !cleanUrl.endsWith('/exec')
  ) {
    throw new Error('URL ของ Google Apps Script ต้องขึ้นต้นด้วย https://script.google.com/macros/s/ และลงท้ายด้วย /exec');
  }

  let docsToSync = sourceDocs;
  if (docsToSync.length === 0) {
    docsToSync = loadBackupSnapshot();
  }
  if (docsToSync.length === 0) {
    docsToSync = await fetchDocumentsFromDrive(undefined, DEFAULT_APPS_SCRIPT_URL);
  }
  if (docsToSync.length === 0) {
    return { inserted: 0, skipped: 0, totalSource: 0 };
  }

  const existingDocs = await fetchDocumentsFromDrive(undefined, cleanUrl);
  const existingIds = new Set(existingDocs.map((d) => String(d.id)));
  const missingDocs = docsToSync.filter((d) => !existingIds.has(String(d.id)));
  const skipped = docsToSync.length - missingDocs.length;

  if (missingDocs.length === 0) {
    return { inserted: 0, skipped, totalSource: docsToSync.length };
  }

  const rawRecords = missingDocs.map(docToRawRecord);
  const BATCH_SIZE = 50;
  let inserted = 0;

  for (let i = 0; i < rawRecords.length; i += BATCH_SIZE) {
    const chunk = rawRecords.slice(i, i + BATCH_SIZE);
    await callDriveApi(
      {
        action: 'insertBatch',
        records: chunk,
      },
      cleanUrl
    );
    inserted += chunk.length;
    onProgress?.(inserted, rawRecords.length);
  }

  return { inserted, skipped, totalSource: docsToSync.length };
}
