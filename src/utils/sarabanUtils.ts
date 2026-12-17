import * as XLSX from 'xlsx';
import type { DocAttachment, DocType, RawSarabanRecord, SarabanDoc } from '../types/saraban';
import { BASE_YEARS, DOC_TYPE_META, WORKFLOW_STATUSES } from '../types/saraban';

export const CURRENT_YEAR_FILTER_KEY = '__CURRENT__';

const BANGKOK_YEAR_MONTH_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: 'numeric',
});

const BANGKOK_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
});

const BANGKOK_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function getCurrentFiscalYear(date = new Date()): string {
  const parts = BANGKOK_YEAR_MONTH_FORMATTER.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || date.getMonth() + 1);
  return String(year + 543 + (month >= 10 ? 1 : 0));
}

export function getCurrentBuddhistYear(date = new Date()): string {
  const parts = BANGKOK_YEAR_FORMATTER.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getFullYear());
  return String(year + 543);
}

export function getCurrentYearForType(typeOrTab: string, date = new Date()): string {
  if (typeOrTab === 'vouchersSummary') {
    return getCurrentFiscalYear(date);
  }
  const meta = DOC_TYPE_META[typeOrTab as DocType];
  if (meta?.yearKind === 'fiscal') {
    return getCurrentFiscalYear(date);
  }
  return getCurrentBuddhistYear(date);
}

export function matchesCurrentYearByType(doc: SarabanDoc, date = new Date()): boolean {
  const meta = DOC_TYPE_META[doc.type as DocType];
  if (meta?.yearKind === 'none') {
    return true;
  }
  return String(doc.yearStr || '').trim() === getCurrentYearForType(doc.type, date);
}

export function getFiscalYearFromDateString(value?: unknown): string {
  const iso = normalizeDateToISO(value);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const ceYear = Number(match[1]);
  const month = Number(match[2]);
  if (Number.isNaN(ceYear) || Number.isNaN(month)) return '';
  return String(ceYear + 543 + (month >= 10 ? 1 : 0));
}

function getBuddhistYearFromDateString(value?: unknown): string {
  const iso = normalizeDateToISO(value);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const ceYear = Number(match[1]);
  if (Number.isNaN(ceYear)) return '';
  return String(ceYear + 543);
}

export function resolveFiscalYearForUpload(params: {
  type?: string;
  yearStr?: string | number;
  receiveDate?: string;
  docDate?: string;
  voucherDate?: string;
}): string {
  const type = String(params.type || '').trim();
  const cleanYear = String(params.yearStr ?? '')
    .trim()
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)));
  if (/^\d{4}$/.test(cleanYear)) {
    return cleanYear;
  }

  const isCalendarType = type === 'incoming' || type === 'outgoing' || type === 'orders';
  const dateCandidates =
    type === 'vouchers'
      ? [params.voucherDate, params.docDate, params.receiveDate]
      : type === 'incoming'
      ? [params.receiveDate, params.docDate]
      : [params.docDate, params.receiveDate, params.voucherDate];

  for (const candidate of dateCandidates) {
    const resolved = isCalendarType
      ? getBuddhistYearFromDateString(candidate)
      : getFiscalYearFromDateString(candidate);
    if (resolved) return resolved;
  }

  return isCalendarType ? getCurrentBuddhistYear() : getCurrentFiscalYear();
}

const THAI_MONTH_MAP: Record<string, number> = {
  'ม.ค.': 1,
  'มกราคม': 1,
  'ก.พ.': 2,
  'กุมภาพันธ์': 2,
  'มี.ค.': 3,
  'มีนาคม': 3,
  'เม.ย.': 4,
  'เมษายน': 4,
  'พ.ค.': 5,
  'พฤษภาคม': 5,
  'มิ.ย.': 6,
  'มิถุนายน': 6,
  'ก.ค.': 7,
  'กรกฎาคม': 7,
  'ส.ค.': 8,
  'สิงหาคม': 8,
  'ก.ย.': 9,
  'กันยายน': 9,
  'ต.ค.': 10,
  'ตุลาคม': 10,
  'พ.ย.': 11,
  'พฤศจิกายน': 11,
  'ธ.ค.': 12,
  'ธันวาคม': 12,
};

function getBangkokDateTimeParts(date: Date): {
  year: number;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const parts = BANGKOK_DATETIME_FORMATTER.formatToParts(date);

  return {
    year: Number(parts.find((p) => p.type === 'year')?.value || date.getFullYear()),
    month: parts.find((p) => p.type === 'month')?.value || '01',
    day: parts.find((p) => p.type === 'day')?.value || '01',
    hour: parts.find((p) => p.type === 'hour')?.value || '00',
    minute: parts.find((p) => p.type === 'minute')?.value || '00',
  };
}

function buildValidISO(yearInput: number, monthInput: number, dayInput: number): string {
  let year = yearInput;
  if (year > 2400) year -= 543;
  if (
    Number.isNaN(year) ||
    Number.isNaN(monthInput) ||
    Number.isNaN(dayInput) ||
    year < 1900 ||
    year > 2300 ||
    monthInput < 1 ||
    monthInput > 12 ||
    dayInput < 1 ||
    dayInput > 31
  ) {
    return '';
  }
  return `${String(year).padStart(4, '0')}-${String(monthInput).padStart(2, '0')}-${String(dayInput).padStart(2, '0')}`;
}

export function normalizeDateToISO(value?: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const bkk = getBangkokDateTimeParts(value);
    return buildValidISO(bkk.year, Number(bkk.month), Number(bkk.day));
  }

  const raw = String(value).trim();
  if (!raw || raw === '-') return '';

  // ISO timestamp with time/timezone (e.g. 2026-05-14T17:00:00.000Z from Google Sheets)
  if (/[TZ]|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      const bkk = getBangkokDateTimeParts(parsed);
      return buildValidISO(bkk.year, Number(bkk.month), Number(bkk.day));
    }
  }

  // YYYY-MM-DD or YYYY/M/D (with optional time suffix)
  let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  if (match) {
    return buildValidISO(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  // DD-MM-YYYY or DD/MM/YYYY (with optional time suffix)
  match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  if (match) {
    return buildValidISO(Number(match[3]), Number(match[2]), Number(match[1]));
  }

  // Thai month string e.g. "15 พ.ย. 2569" or "15 พ.ย. 2569 05:43"
  match = raw.match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  if (match) {
    const monthNum = THAI_MONTH_MAP[match[2]];
    if (monthNum) {
      return buildValidISO(Number(match[3]), monthNum, Number(match[1]));
    }
  }

  return '';
}

export function getTodayISO(): string {
  const bkk = getBangkokDateTimeParts(new Date());
  return `${String(bkk.year).padStart(4, '0')}-${bkk.month}-${bkk.day}`;
}

export function formatThaiDate(dateStr?: string | null): string {
  if (!dateStr || String(dateStr).trim() === '' || String(dateStr).trim() === '-') return '-';
  const iso = normalizeDateToISO(dateStr);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const buddhistYear = Number(match[1]) + 543;
    return `${match[3]}-${match[2]}-${buddhistYear}`;
  }
  return String(dateStr);
}

export function formatThaiDateTime(dateInput: Date | string = new Date()): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '-';
  const bkk = getBangkokDateTimeParts(date);
  const buddhistYear = bkk.year < 2400 ? bkk.year + 543 : bkk.year;
  return `${bkk.day}-${bkk.month}-${buddhistYear} ${bkk.hour}:${bkk.minute}`;
}

export function formatThaiAckDateTime(value?: string | null): string {
  if (!value) return '-';
  const raw = String(value).trim();
  if (!raw || raw === '-') return '-';
  if (raw === 'รับทราบแล้ว') return raw;

  // ISO timestamp with timezone (e.g. 2026-11-14T13:43:00.000Z)
  if (/[TZ]|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return formatThaiDateTime(parsed);
    }
  }

  // YYYY-MM-DD HH:mm or YYYY/MM/DD HH:mm
  let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    let year = Number(match[1]);
    if (year < 2400) year += 543;
    return `${match[3].padStart(2, '0')}-${match[2].padStart(2, '0')}-${year} ${match[4].padStart(2, '0')}:${match[5]}`;
  }

  // DD-MM-YYYY HH:mm or DD/MM/YYYY HH:mm
  match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    let year = Number(match[3]);
    if (year < 2400) year += 543;
    return `${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}-${year} ${match[4].padStart(2, '0')}:${match[5]}`;
  }

  // Thai short/full month with optional time (e.g. "15 พ.ย. 2569 05:43")
  match = raw.match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?$/);
  if (match) {
    const monthNum = THAI_MONTH_MAP[match[2]];
    if (monthNum) {
      let year = Number(match[3]);
      if (year < 2400) year += 543;
      const datePart = `${match[1].padStart(2, '0')}-${String(monthNum).padStart(2, '0')}-${year}`;
      if (match[4] && match[5]) {
        return `${datePart} ${match[4].padStart(2, '0')}:${match[5]}`;
      }
      return datePart;
    }
  }

  const isoDateOnly = normalizeDateToISO(raw);
  if (isoDateOnly) {
    return formatThaiDate(isoDateOnly);
  }

  return raw;
}

function toRecordText(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  const text = String(value);
  return text === '' ? fallback : text;
}

export function mapRawRecordToDoc(d: RawSarabanRecord): SarabanDoc {
  const normalizedReceiveDate =
    d.receive_date && String(d.receive_date).trim() !== '-'
      ? normalizeDateToISO(d.receive_date) || String(d.receive_date).trim()
      : '-';
  const normalizedDocDate =
    normalizeDateToISO(d.doc_date) ||
    (d.doc_date && String(d.doc_date).trim() !== '-' ? String(d.doc_date).trim() : '');
  const normalizedDueDate =
    normalizeDateToISO(d.due_date) ||
    (d.due_date && String(d.due_date).trim() !== '-' ? String(d.due_date).trim() : '');
  const normalizedVoucherDate =
    normalizeDateToISO(d.voucher_date) ||
    (d.voucher_date && String(d.voucher_date).trim() !== '-' ? String(d.voucher_date).trim() : '');
  const normalizedAckTime =
    d.ack_time && String(d.ack_time).trim() !== '-'
      ? formatThaiAckDateTime(String(d.ack_time))
      : '-';

  return {
    id: d.id,
    type: toRecordText(d.type),
    regNo: d.reg_no ?? '-',
    yearStr: toRecordText(d.year_str),
    centralRegNo: toRecordText(d.central_reg_no, '-'),
    receiveDate: normalizedReceiveDate,
    sender: toRecordText(d.sender),
    urgency: toRecordText(d.urgency, 'ปกติ'),
    docNumber: toRecordText(d.doc_number),
    docDate: normalizedDocDate,
    subject: toRecordText(d.subject),
    status: toRecordText(d.status),
    assignee: toRecordText(d.assignee),
    dueDate: normalizedDueDate,
    ackStatus: toRecordText(d.ack_status, 'รอรับทราบ'),
    ackTime: normalizedAckTime,
    fileName: toRecordText(d.file_name),
    fileData: toRecordText(d.file_url),
    attachments: parseDocAttachments(toRecordText(d.file_name), toRecordText(d.file_url)),
    memoWork: toRecordText(d.memo_work),
    formCode: toRecordText(d.form_code),
    formName: toRecordText(d.form_name),
    voucherDate: normalizedVoucherDate,
    voucherMaker: toRecordText(d.voucher_maker),
    voucherNo: toRecordText(d.voucher_no),
    voucherCategory: toRecordText(d.voucher_category),
    voucherPayee: toRecordText(d.voucher_payee),
    voucherAmount: Number(d.voucher_amount || 0),
    voucherProject: toRecordText(d.voucher_project),
  };
}

export function docToRawRecord(doc: SarabanDoc): RawSarabanRecord {
  return {
    id: doc.id,
    type: doc.type || '',
    reg_no: doc.regNo ?? '-',
    year_str: doc.yearStr || '',
    central_reg_no: doc.centralRegNo ?? '-',
    receive_date: doc.receiveDate ?? '-',
    sender: doc.sender || '',
    urgency: doc.urgency || 'ปกติ',
    doc_number: doc.docNumber || '',
    doc_date: doc.docDate || '',
    subject: doc.subject || '',
    status: doc.status || '',
    assignee: doc.assignee || '',
    due_date: doc.dueDate || '',
    ack_status: doc.ackStatus || 'รอรับทราบ',
    ack_time: doc.ackTime || '-',
    file_name: doc.fileName || '',
    file_url: doc.fileData || '',
    memo_work: doc.memoWork || '',
    form_code: doc.formCode || '',
    form_name: doc.formName || '',
    voucher_date: doc.voucherDate || '',
    voucher_maker: doc.voucherMaker || '',
    voucher_no: doc.voucherNo || '',
    voucher_category: doc.voucherCategory || '',
    voucher_payee: doc.voucherPayee || '',
    voucher_amount: Number(doc.voucherAmount || 0),
    voucher_project: doc.voucherProject || '',
  };
}

export function getNextRegNoForYear(docs: SarabanDoc[], type: string, yearStr: string): number {
  const matched = docs.filter((d) => d.type === type && String(d.yearStr) === String(yearStr));
  if (matched.length === 0) return 1;
  const maxNo = Math.max(
    ...matched.map((d) => {
      const num = parseInt(String(d.regNo), 10);
      return Number.isNaN(num) ? 0 : num;
    })
  );
  return maxNo + 1;
}

export const MEMO_DOC_PREFIX = 'อบ 87303';

export function getNextMemoDocNumber(
  docs: SarabanDoc[],
  docDateInput?: string,
  excludeId?: string | number | null
): string {
  const iso = normalizeDateToISO(docDateInput) || getTodayISO();
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const [, yearPart, monthPart, dayPart] = match;
  const dateToken = `${monthPart}-${dayPart}`;
  const prefix = `${MEMO_DOC_PREFIX}/${dateToken}/`;
  const escapedToken = dateToken.replace('-', '\\-');
  const pattern = new RegExp(`^อบ\\s*87303\\/${escapedToken}\\/(\\d+)$`);

  let maxSeq = 0;
  let sameDateCount = 0;

  docs.forEach((d) => {
    if (d.type !== 'memos') return;
    if (excludeId !== undefined && excludeId !== null && String(d.id) === String(excludeId)) {
      return;
    }
    const dIso = normalizeDateToISO(d.docDate);
    const dYear = dIso ? dIso.slice(0, 4) : '';
    const rawNum = String(d.docNumber || '').trim();
    const numMatch = rawNum.match(pattern);

    if (dIso === iso) {
      sameDateCount += 1;
      if (numMatch) {
        const parsed = parseInt(numMatch[1], 10);
        if (!Number.isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    } else if ((!dYear || dYear === yearPart) && numMatch) {
      const parsed = parseInt(numMatch[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  });

  const nextSeq = Math.max(maxSeq, sameDateCount) + 1;
  return `${prefix}${String(nextSeq).padStart(2, '0')}`;
}

export function normalizeMemoDocNumbers(docs: SarabanDoc[]): SarabanDoc[] {
  const validPattern = /^อบ\s*87303\/(\d{2})-(\d{2})\/(\d+)$/;
  const usedByDate = new Map<string, Set<number>>();

  docs.forEach((d) => {
    if (d.type !== 'memos') return;
    const iso = normalizeDateToISO(d.docDate);
    if (!iso) return;
    const m = String(d.docNumber || '').trim().match(validPattern);
    if (m) {
      const seq = parseInt(m[3], 10);
      if (!Number.isNaN(seq)) {
        if (!usedByDate.has(iso)) usedByDate.set(iso, new Set());
        usedByDate.get(iso)!.add(seq);
      }
    }
  });

  const memoIndices = docs
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => d.type === 'memos')
    .sort((a, b) => Number(a.d.id || 0) - Number(b.d.id || 0));

  const replacements = new Map<number, { docNumber: string; docDate: string }>();

  memoIndices.forEach(({ d, idx }) => {
    const iso = normalizeDateToISO(d.docDate);
    if (!iso) return;
    const [, , mm, dd] = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];
    if (!mm || !dd) return;

    const trimmed = String(d.docNumber || '').trim();
    const m = trimmed.match(validPattern);
    if (m && m[1] === mm && m[2] === dd) {
      const canonical = `${MEMO_DOC_PREFIX}/${mm}-${dd}/${String(parseInt(m[3], 10)).padStart(2, '0')}`;
      if (canonical !== d.docNumber || iso !== d.docDate) {
        replacements.set(idx, { docNumber: canonical, docDate: iso });
      }
      return;
    }

    if (!usedByDate.has(iso)) usedByDate.set(iso, new Set());
    const usedSet = usedByDate.get(iso)!;
    let seq = 1;
    while (usedSet.has(seq)) {
      seq += 1;
    }
    usedSet.add(seq);
    const formatted = `${MEMO_DOC_PREFIX}/${mm}-${dd}/${String(seq).padStart(2, '0')}`;
    replacements.set(idx, { docNumber: formatted, docDate: iso });
  });

  if (replacements.size === 0) return docs;

  return docs.map((d, idx) => {
    const rep = replacements.get(idx);
    return rep ? { ...d, docNumber: rep.docNumber, docDate: rep.docDate } : d;
  });
}

export function formatRegDisplay(doc: SarabanDoc): string {
  if (doc.regNo !== undefined && doc.regNo !== null && String(doc.regNo) !== '-' && String(doc.regNo) !== '') {
    return doc.yearStr ? `${doc.regNo} - ${doc.yearStr}` : String(doc.regNo);
  }
  return '-';
}

export function getPartyLabel(doc: SarabanDoc): string {
  if (doc.type === 'incoming') return doc.sender ? `ผู้ส่ง: ${doc.sender}` : '';
  if (doc.type === 'outgoing') return doc.sender ? `ผู้รับ: ${doc.sender}` : '';
  if (doc.type === 'vouchers') return doc.voucherPayee ? `ผู้รับเงิน: ${doc.voucherPayee}` : '';
  if (doc.type === 'memos') return doc.sender ? `เรียน: ${doc.sender}` : '';
  return doc.sender ? `ผู้เกี่ยวข้อง: ${doc.sender}` : '';
}

export function getInboxDate(doc: SarabanDoc): string {
  const pick = (...dates: (string | undefined)[]) => dates.find((d) => d && d !== '-') || '';
  if (doc.type === 'incoming') return pick(doc.receiveDate, doc.docDate);
  if (doc.type === 'vouchers') return pick(doc.voucherDate, doc.docDate);
  return pick(doc.docDate, doc.receiveDate, doc.voucherDate);
}

export function getInboxDateSortValue(dateValue?: string): number {
  if (!dateValue || dateValue === '-') return 0;
  const iso = normalizeDateToISO(dateValue);
  if (iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  return Date.parse(String(dateValue).trim()) || 0;
}

export function matchesDocumentSearch(doc: SarabanDoc, rawQuery: string): boolean {
  const query = rawQuery.trim().toLocaleLowerCase('th-TH');
  if (!query) return true;
  const searchableValues = [
    doc.subject,
    doc.sender,
    doc.voucherPayee,
    doc.voucherMaker,
    doc.docNumber,
    doc.regNo,
    doc.centralRegNo,
    doc.voucherNo,
    doc.voucherCategory,
    doc.formCode,
    doc.formName,
    doc.memoWork,
    doc.voucherProject,
    doc.yearStr,
    doc.assignee,
  ];
  return searchableValues.some((v) => String(v || '').toLocaleLowerCase('th-TH').includes(query));
}

export function getAvailableYears(
  docs: SarabanDoc[],
  includeBase = true,
  anchorYear = getCurrentBuddhistYear()
): string[] {
  const set = new Set<string>(includeBase ? BASE_YEARS : []);
  if (includeBase && anchorYear) {
    set.add(anchorYear);
  }
  docs.forEach((d) => {
    const y = String(d.yearStr || '').trim();
    if (y) set.add(y);
  });

  const anchorNum = Number(anchorYear);
  return [...set].sort((a, b) => {
    const numA = Number(a);
    const numB = Number(b);
    if (Number.isNaN(numA) || Number.isNaN(numB) || Number.isNaN(anchorNum)) {
      return a.localeCompare(b, 'th');
    }
    if (numA === anchorNum && numB !== anchorNum) return -1;
    if (numB === anchorNum && numA !== anchorNum) return 1;

    const aPast = numA < anchorNum;
    const bPast = numB < anchorNum;
    if (aPast && bPast) return numB - numA;
    if (!aPast && !bPast) return numA - numB;
    return aPast ? -1 : 1;
  });
}

export function normalizeWhitespace(value: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

export function getUniqueNormalizedSuggestions(values: (string | undefined | null)[]): string[] {
  const seen = new Map<string, string>();
  values.forEach((raw) => {
    const normalized = normalizeWhitespace(raw || '');
    if (!normalized || normalized === '-') return;
    const key = normalized.toLocaleLowerCase('th-TH');
    if (!seen.has(key)) {
      seen.set(key, normalized);
    }
  });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'th'));
}

export function normalizeDocNumberKey(raw?: string | null): string {
  const cleaned = String(raw || '')
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .replace(/\s+/g, '')
    .toLocaleLowerCase('th-TH');
  if (!cleaned || cleaned === '-') return '';
  return cleaned;
}

export interface DocNumberDuplicateCheck {
  hasInput: boolean;
  sameYearMatches: SarabanDoc[];
  otherYearMatches: SarabanDoc[];
}

export function findDuplicateDocumentsByNumber(options: {
  documents: SarabanDoc[];
  type: DocType;
  field: 'docNumber' | 'centralRegNo' | 'formCode' | 'voucherNo';
  value: string;
  yearStr?: string;
  excludeId?: string | number | null;
  includeOtherYears?: boolean;
}): DocNumberDuplicateCheck {
  const targetKey = normalizeDocNumberKey(options.value);
  if (!targetKey) {
    return { hasInput: false, sameYearMatches: [], otherYearMatches: [] };
  }

  const meta = DOC_TYPE_META[options.type];
  const checkYear = meta?.yearKind !== 'none';
  const targetYear = String(options.yearStr || '').trim();

  const sameYearMatches: SarabanDoc[] = [];
  const otherYearMatches: SarabanDoc[] = [];

  for (const doc of options.documents) {
    if (doc.type !== options.type) continue;
    if (
      options.excludeId !== null &&
      options.excludeId !== undefined &&
      String(doc.id) === String(options.excludeId)
    ) {
      continue;
    }

    const candidateRaw =
      options.field === 'centralRegNo'
        ? doc.centralRegNo
        : options.field === 'formCode'
          ? doc.formCode
          : options.field === 'voucherNo'
            ? doc.voucherNo
            : doc.docNumber;

    const candidateKey = normalizeDocNumberKey(candidateRaw);
    if (!candidateKey || candidateKey !== targetKey) continue;

    if (!checkYear || !targetYear || !doc.yearStr || String(doc.yearStr).trim() === targetYear) {
      sameYearMatches.push(doc);
    } else if (options.includeOtherYears && targetKey.length >= 4) {
      otherYearMatches.push(doc);
    }
  }

  return {
    hasInput: true,
    sameYearMatches,
    otherYearMatches,
  };
}

export function getOrderedStatuses(docs: SarabanDoc[]): string[] {
  const present = [...new Set(docs.map((d) => String(d.status || '').trim()).filter(Boolean))];
  return [
    ...WORKFLOW_STATUSES.filter((s) => present.includes(s)),
    ...present.filter((s) => !(WORKFLOW_STATUSES as string[]).includes(s)).sort((a, b) => a.localeCompare(b, 'th')),
  ];
}

export function isOverdueDoc(doc: SarabanDoc, todayISO = getTodayISO()): boolean {
  const dueISO = normalizeDateToISO(doc.dueDate);
  return Boolean(
    dueISO &&
      dueISO < todayISO &&
      doc.status !== 'ดำเนินการแล้ว' &&
      doc.status !== 'เสร็จสิ้น'
  );
}

export function isMyInboxDoc(doc: SarabanDoc): boolean {
  if (doc.type === 'forms') return false;
  return String(doc.status || '').trim() !== 'เสร็จสิ้น';
}

export function excelDateToISOString(excelDate: unknown): string {
  if (!excelDate) return getTodayISO();
  const normalized = normalizeDateToISO(excelDate);
  if (normalized) return normalized;
  const num = parseFloat(String(excelDate));
  if (!Number.isNaN(num)) {
    const utcDays = Math.floor(num - 25569);
    const utcValue = utcDays * 86400;
    const dateInfo = new Date(utcValue * 1000);
    const year = dateInfo.getUTCFullYear();
    const month = String(dateInfo.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dateInfo.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return getTodayISO();
}

export const MAX_UPLOAD_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB (GAS Base64 ~33.3 MB ceiling)
const IMAGE_COMPRESS_THRESHOLD_BYTES = 1.2 * 1024 * 1024; // 1.2 MB
const IMAGE_MAX_DIMENSION_PX = 2200;

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function fileToBase64Data(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
  });
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function compressImageIfBeneficial(file: File): Promise<{ file: File; compressed: boolean }> {
  const mime = String(file.type || '').toLowerCase();
  const isCompressibleImage =
    mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp';
  if (!isCompressibleImage || file.size <= IMAGE_COMPRESS_THRESHOLD_BYTES) {
    return { file, compressed: false };
  }

  try {
    const img = await loadImageElement(file);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      return { file, compressed: false };
    }

    const scale = Math.min(1, IMAGE_MAX_DIMENSION_PX / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { file, compressed: false };

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToJpegBlob(canvas, 0.82);
    if (blob && blob.size > 2 * 1024 * 1024) {
      const smallerBlob = await canvasToJpegBlob(canvas, 0.72);
      if (smallerBlob && smallerBlob.size < blob.size) {
        blob = smallerBlob;
      }
    }

    if (!blob || blob.size >= file.size * 0.92) {
      return { file, compressed: false };
    }

    const nextName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '.jpg');
    const compressedFile = new File([blob], nextName, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
    return { file: compressedFile, compressed: true };
  } catch {
    return { file, compressed: false };
  }
}

export async function prepareFileForUpload(
  file: File,
  onPhase?: (label: string) => void
): Promise<{
  base64Data: string;
  mimeType: string;
  fileName: string;
  fileSize: number;
  originalSize: number;
  compressed: boolean;
}> {
  const originalSize = file.size;
  const mime = String(file.type || '').toLowerCase();
  if (
    (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp') &&
    originalSize > IMAGE_COMPRESS_THRESHOLD_BYTES
  ) {
    onPhase?.(`กำลังย่อขนาดรูปภาพ (${formatFileSizeLabel(originalSize)}) เพื่อให้อัปโหลดเร็วขึ้น...`);
  }

  const { file: readyFile, compressed } = await compressImageIfBeneficial(file);

  if (readyFile.size > MAX_UPLOAD_FILE_SIZE_BYTES) {
    throw new Error(
      `ไฟล์มีขนาดใหญ่เกิน 25 MB (ขนาดปัจจุบัน ${formatFileSizeLabel(readyFile.size)}) กรุณาลดขนาดไฟล์ PDF หรืออัปโหลดลง Google Drive แล้วคัดลอกลิงก์แทน`
    );
  }

  const base64Data = await fileToBase64Data(readyFile);
  return {
    base64Data,
    mimeType: readyFile.type || 'application/octet-stream',
    fileName: readyFile.name,
    fileSize: readyFile.size,
    originalSize,
    compressed,
  };
}

export function validateAttachmentUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, normalizedUrl: '' };
  }

  try {
    const parsed = new URL(trimmed);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const hasValidHost =
      Boolean(parsed.hostname) &&
      (parsed.hostname.includes('.') || parsed.hostname === 'localhost');

    if (!isHttp || !hasValidHost) {
      return {
        valid: false,
        normalizedUrl: trimmed,
        error: 'กรุณาระบุลิงก์ URL ที่ถูกต้อง (ต้องขึ้นต้นด้วย https:// หรือ http://)',
      };
    }

    return { valid: true, normalizedUrl: parsed.href };
  } catch {
    return {
      valid: false,
      normalizedUrl: trimmed,
      error: 'รูปแบบลิงก์ URL ไม่ถูกต้อง กรุณาคัดลอกลิงก์เต็มที่ขึ้นต้นด้วย https://',
    };
  }
}

export function resolveManualAttachmentName(customName: string, url: string): string {
  const cleanedName = normalizeWhitespace(customName);
  if (cleanedName) {
    return cleanedName;
  }

  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    if (host.includes('drive.google.com') || host.includes('docs.google.com')) {
      return 'ไฟล์แนบ Google Drive';
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1];
    if (lastSegment) {
      let decoded = lastSegment;
      try {
        decoded = decodeURIComponent(lastSegment);
      } catch {
        decoded = lastSegment;
      }
      if (/\.[a-z0-9]{2,6}$/i.test(decoded) && decoded.length <= 120) {
        return decoded;
      }
    }
  } catch {
    // Fallback below
  }

  return 'เอกสารแนบ (ลิงก์ URL)';
}

const MULTI_ATTACHMENT_MARKER = 'saraban_multi=';

export function parseDocAttachments(rawFileName?: unknown, rawFileUrl?: unknown): DocAttachment[] {
  const cleanRawUrl = String(rawFileUrl ?? '').trim();
  const cleanRawName = String(rawFileName ?? '').trim();
  if (!cleanRawUrl || cleanRawUrl === '-') return [];

  const dedupe = (items: DocAttachment[]): DocAttachment[] => {
    const seen = new Set<string>();
    const result: DocAttachment[] = [];
    items.forEach((item) => {
      const url = String(item.fileUrl || '').trim();
      if (!url || url === '-' || seen.has(url)) return;
      seen.add(url);
      result.push({
        fileName: normalizeWhitespace(item.fileName || '') || resolveManualAttachmentName('', url),
        fileUrl: url,
      });
    });
    return result;
  };

  const nameLines = cleanRawName
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line !== '-');

  const markerIdx = cleanRawUrl.search(new RegExp(`[#&]${MULTI_ATTACHMENT_MARKER}`));
  if (markerIdx !== -1) {
    const encodedPayload = cleanRawUrl
      .slice(markerIdx + 1 + MULTI_ATTACHMENT_MARKER.length)
      .split('&')[0];
    try {
      const parsed = JSON.parse(decodeURIComponent(encodedPayload));
      if (Array.isArray(parsed) && parsed.length > 0) {
        const items: DocAttachment[] = [];
        parsed.forEach((entry, idx) => {
          if (entry && typeof entry === 'object') {
            const record = entry as Record<string, unknown>;
            const url = String(record.fileUrl ?? record.url ?? record.file_url ?? '').trim();
            if (!url) return;
            const name = String(record.fileName ?? record.name ?? record.file_name ?? '').trim();
            items.push({
              fileName: name || nameLines[idx] || resolveManualAttachmentName('', url),
              fileUrl: url,
            });
          }
        });
        if (items.length > 0) return dedupe(items);
      }
    } catch {
      // Fall back to base URL if fragment JSON is malformed
      const baseUrl = cleanRawUrl.slice(0, markerIdx).trim();
      if (baseUrl) {
        return dedupe([
          {
            fileName: cleanRawName || resolveManualAttachmentName('', baseUrl),
            fileUrl: baseUrl,
          },
        ]);
      }
    }
  }

  if (cleanRawUrl.startsWith('[') || cleanRawUrl.startsWith('[{%22')) {
    try {
      const jsonCandidate = cleanRawUrl.startsWith('[{%22')
        ? cleanRawUrl.replace(/%22/g, '"')
        : cleanRawUrl;
      const parsed = JSON.parse(jsonCandidate);
      if (Array.isArray(parsed)) {
        const items: DocAttachment[] = [];
        parsed.forEach((entry, idx) => {
          if (typeof entry === 'string') {
            const url = entry.trim();
            if (url) {
              items.push({
                fileName: nameLines[idx] || resolveManualAttachmentName('', url),
                fileUrl: url,
              });
            }
            return;
          }
          if (entry && typeof entry === 'object') {
            const record = entry as Record<string, unknown>;
            const url = String(record.fileUrl ?? record.url ?? record.file_url ?? '').trim();
            if (!url) return;
            const name = String(record.fileName ?? record.name ?? record.file_name ?? '').trim();
            items.push({
              fileName: name || nameLines[idx] || resolveManualAttachmentName('', url),
              fileUrl: url,
            });
          }
        });
        return dedupe(items);
      }
    } catch {
      // Fall back to newline / single URL parsing below
    }
  }

  const urlLines = cleanRawUrl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line !== '-');

  if (urlLines.length === 0) return [];

  return dedupe(
    urlLines.map((url, idx) => ({
      fileName:
        nameLines[idx] ||
        (urlLines.length === 1 ? cleanRawName : '') ||
        resolveManualAttachmentName('', url),
      fileUrl: url,
    }))
  );
}

export function getDocAttachments(
  doc?: Pick<SarabanDoc, 'fileName' | 'fileData'> | null
): DocAttachment[] {
  if (!doc) return [];
  return parseDocAttachments(doc.fileName, doc.fileData);
}

export function serializeDocAttachments(attachments: DocAttachment[]): {
  fileName: string;
  fileData: string;
} {
  const cleanList = mergeDocAttachments([], attachments);
  if (cleanList.length === 0) {
    return { fileName: '', fileData: '' };
  }
  if (cleanList.length === 1) {
    return {
      fileName: cleanList[0].fileName || 'ไฟล์แนบ',
      fileData: cleanList[0].fileUrl,
    };
  }
  const primaryUrl = cleanList[0].fileUrl;
  const separator = primaryUrl.includes('#') ? '&' : '#';
  const payload = cleanList.map((a, idx) => ({
    fileName: a.fileName || `ไฟล์แนบ ${idx + 1}`,
    fileUrl: a.fileUrl,
  }));
  return {
    fileName: cleanList.map((a, idx) => a.fileName || `ไฟล์แนบ ${idx + 1}`).join(' | '),
    fileData: `${primaryUrl}${separator}${MULTI_ATTACHMENT_MARKER}${encodeURIComponent(
      JSON.stringify(payload)
    )}`,
  };
}

export function mergeDocAttachments(
  existing: DocAttachment[],
  added: DocAttachment[]
): DocAttachment[] {
  const byUrl = new Map<string, DocAttachment>();
  const orderedUrls: string[] = [];

  const pushItem = (item: DocAttachment) => {
    const url = String(item.fileUrl || '').trim();
    if (!url || url === '-') return;
    const name = normalizeWhitespace(item.fileName || '') || resolveManualAttachmentName('', url);
    if (!byUrl.has(url)) {
      orderedUrls.push(url);
    }
    byUrl.set(url, { fileName: name, fileUrl: url });
  };

  existing.forEach(pushItem);
  added.forEach(pushItem);

  return orderedUrls.map((url) => byUrl.get(url)!);
}

export type ExcelImportDuplicateStatus =
  | 'unique'
  | 'duplicate_in_system'
  | 'duplicate_in_file';

export type ExcelImportResolution = 'import' | 'skip' | 'update';

export interface ExcelImportFieldChange {
  field: keyof RawSarabanRecord;
  label: string;
  oldDisplay: string;
  newDisplay: string;
}

export interface ExcelImportProvidedFields {
  regNo?: boolean;
  centralRegNo?: boolean;
  receiveDate?: boolean;
  docNumber?: boolean;
  docDate?: boolean;
  subject?: boolean;
  sender?: boolean;
  urgency?: boolean;
  status?: boolean;
  assignee?: boolean;
  memoWork?: boolean;
  formCode?: boolean;
  formName?: boolean;
  voucherDate?: boolean;
  voucherMaker?: boolean;
  voucherNo?: boolean;
  voucherCategory?: boolean;
  voucherPayee?: boolean;
  voucherAmount?: boolean;
  voucherProject?: boolean;
}

export interface ExcelImportPreviewRow {
  rowKey: string;
  excelRowNumber: number;
  record: RawSarabanRecord;
  providedFields: ExcelImportProvidedFields;
  duplicateStatus: ExcelImportDuplicateStatus;
  duplicateReason?: string;
  matchedDocSummary?: string;
  matchedDoc?: SarabanDoc;
  fieldChanges: ExcelImportFieldChange[];
  warnings: string[];
  resolution: ExcelImportResolution;
  selected: boolean;
}

export interface ExcelImportPreviewResult {
  fileName: string;
  importType: DocType;
  yearStr: string;
  totalRows: number;
  rows: ExcelImportPreviewRow[];
}

function normalizeImportTextKey(raw?: unknown): string {
  const cleaned = normalizeWhitespace(String(raw ?? ''))
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .toLocaleLowerCase('th-TH');
  if (!cleaned || cleaned === '-' || cleaned === 'ไม่มีชื่อเรื่อง') return '';
  return cleaned;
}

function normalizeRegNoMatchKey(raw?: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)));
  if (!cleaned || cleaned === '-') return '';
  const match = cleaned.match(/^(\d+)/);
  if (!match) return '';
  const num = parseInt(match[1], 10);
  return Number.isNaN(num) || num <= 0 ? '' : String(num);
}

function parseExcelDateForImport(excelDate: unknown): {
  iso: string;
  issue?: 'missing' | 'invalid';
  rawText?: string;
} {
  if (excelDate === null || excelDate === undefined) {
    return { iso: getTodayISO(), issue: 'missing' };
  }
  if (excelDate instanceof Date) {
    const normalized = normalizeDateToISO(excelDate);
    if (normalized) return { iso: normalized };
    return { iso: getTodayISO(), issue: 'invalid', rawText: String(excelDate) };
  }

  const rawText = String(excelDate).trim();
  if (!rawText || rawText === '-') {
    return { iso: getTodayISO(), issue: 'missing' };
  }

  const normalized = normalizeDateToISO(rawText);
  if (normalized) {
    return { iso: normalized };
  }

  if (/^\d+(\.\d+)?$/.test(rawText)) {
    const num = parseFloat(rawText);
    if (num >= 25569 && num <= 73050) {
      const utcDays = Math.floor(num - 25569);
      const utcValue = utcDays * 86400;
      const dateInfo = new Date(utcValue * 1000);
      const year = dateInfo.getUTCFullYear();
      const month = String(dateInfo.getUTCMonth() + 1).padStart(2, '0');
      const day = String(dateInfo.getUTCDate()).padStart(2, '0');
      return { iso: `${year}-${month}-${day}` };
    }
  }

  return { iso: getTodayISO(), issue: 'invalid', rawText };
}

function doesIsoDateMatchTargetYear(
  isoDate: string,
  targetYearStr: string,
  yearKind: 'calendar' | 'fiscal' | 'none'
): boolean {
  if (!isoDate || !targetYearStr || yearKind === 'none') return true;
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return true;
  const adYear = Number(match[1]);
  const month = Number(match[2]);
  const targetYear = Number(targetYearStr);
  if (Number.isNaN(targetYear)) return true;

  if (yearKind === 'fiscal') {
    const fiscalYear = adYear + 543 + (month >= 10 ? 1 : 0);
    return fiscalYear === targetYear;
  }
  return adYear + 543 === targetYear;
}

interface DuplicateLookupEntry {
  label: string;
  doc?: SarabanDoc;
}

interface ImportDuplicateIndex {
  regNo: Map<string, DuplicateLookupEntry>;
  centralRegNo: Map<string, DuplicateLookupEntry>;
  docNumber: Map<string, DuplicateLookupEntry>;
  voucherNo: Map<string, DuplicateLookupEntry>;
  formCode: Map<string, DuplicateLookupEntry>;
  composite: Map<string, DuplicateLookupEntry>;
}

function createEmptyDuplicateIndex(): ImportDuplicateIndex {
  return {
    regNo: new Map(),
    centralRegNo: new Map(),
    docNumber: new Map(),
    voucherNo: new Map(),
    formCode: new Map(),
    composite: new Map(),
  };
}

function buildCompositeKeyForRecord(type: DocType, rec: {
  receiveDate?: string;
  docDate?: string;
  subject?: string;
  sender?: string;
  memoWork?: string;
  formName?: string;
  voucherDate?: string;
  voucherPayee?: string;
  voucherProject?: string;
  voucherAmount?: number;
}): string {
  if (type === 'incoming') {
    const dateKey = normalizeDateToISO(rec.receiveDate);
    const subjectKey = normalizeImportTextKey(rec.subject);
    const senderKey = normalizeImportTextKey(rec.sender);
    if (subjectKey && (dateKey || senderKey)) {
      return `incoming|${dateKey}|${subjectKey}|${senderKey}`;
    }
    return '';
  }

  if (type === 'outgoing') {
    const dateKey = normalizeDateToISO(rec.docDate);
    const subjectKey = normalizeImportTextKey(rec.subject);
    const senderKey = normalizeImportTextKey(rec.sender);
    if (dateKey && subjectKey) {
      return `outgoing|${dateKey}|${subjectKey}|${senderKey}`;
    }
    return '';
  }

  if (type === 'orders') {
    const dateKey = normalizeDateToISO(rec.docDate);
    const subjectKey = normalizeImportTextKey(rec.subject);
    if (dateKey && subjectKey) {
      return `orders|${dateKey}|${subjectKey}`;
    }
    return '';
  }

  if (type === 'memos') {
    const dateKey = normalizeDateToISO(rec.docDate);
    const workKey = normalizeImportTextKey(rec.memoWork);
    const subjectKey = normalizeImportTextKey(rec.subject);
    if (dateKey && subjectKey) {
      return `memos|${dateKey}|${workKey}|${subjectKey}`;
    }
    return '';
  }

  if (type === 'vouchers') {
    const dateKey = normalizeDateToISO(rec.voucherDate);
    const payeeKey = normalizeImportTextKey(rec.voucherPayee);
    const projectKey = normalizeImportTextKey(rec.voucherProject);
    const amountNum = Number(rec.voucherAmount || 0);
    const amountKey = Number.isFinite(amountNum) ? amountNum.toFixed(2) : '0.00';
    if (dateKey && projectKey && (payeeKey || amountNum > 0)) {
      return `vouchers|${dateKey}|${payeeKey}|${projectKey}|${amountKey}`;
    }
    return '';
  }

  if (type === 'forms') {
    const workKey = normalizeImportTextKey(rec.memoWork);
    const nameKey = normalizeImportTextKey(rec.formName);
    if (nameKey) {
      return `forms|${workKey}|${nameKey}`;
    }
    return '';
  }

  return '';
}

function registerRecordIntoDuplicateIndex(
  index: ImportDuplicateIndex,
  type: DocType,
  rec: {
    regNo?: string | number;
    centralRegNo?: string;
    docNumber?: string;
    voucherNo?: string;
    formCode?: string;
    receiveDate?: string;
    docDate?: string;
    subject?: string;
    sender?: string;
    memoWork?: string;
    formName?: string;
    voucherDate?: string;
    voucherPayee?: string;
    voucherProject?: string;
    voucherAmount?: number;
  },
  label: string,
  doc?: SarabanDoc
): void {
  const entry: DuplicateLookupEntry = { label, doc };

  if (type === 'incoming') {
    const regKey = normalizeRegNoMatchKey(rec.regNo);
    if (regKey && !index.regNo.has(regKey)) {
      index.regNo.set(regKey, entry);
    }
    const centralKey = normalizeDocNumberKey(rec.centralRegNo);
    if (centralKey && !index.centralRegNo.has(centralKey)) {
      index.centralRegNo.set(centralKey, entry);
    }
  }

  if (type === 'incoming' || type === 'outgoing' || type === 'orders' || type === 'memos') {
    const docKey = normalizeDocNumberKey(rec.docNumber);
    if (docKey && !index.docNumber.has(docKey)) {
      index.docNumber.set(docKey, entry);
    }
  }

  if (type === 'vouchers') {
    const voucherKey = normalizeDocNumberKey(rec.voucherNo);
    if (voucherKey && !index.voucherNo.has(voucherKey)) {
      index.voucherNo.set(voucherKey, entry);
    }
  }

  if (type === 'forms') {
    const formCodeKey = normalizeDocNumberKey(rec.formCode);
    if (formCodeKey && !index.formCode.has(formCodeKey)) {
      index.formCode.set(formCodeKey, entry);
    }
  }

  const compKey = buildCompositeKeyForRecord(type, rec);
  if (compKey && !index.composite.has(compKey)) {
    index.composite.set(compKey, entry);
  }
}

function checkRecordAgainstDuplicateIndex(
  index: ImportDuplicateIndex,
  type: DocType,
  rec: {
    regNo?: string | number;
    centralRegNo?: string;
    docNumber?: string;
    voucherNo?: string;
    formCode?: string;
    receiveDate?: string;
    docDate?: string;
    subject?: string;
    sender?: string;
    memoWork?: string;
    formName?: string;
    voucherDate?: string;
    voucherPayee?: string;
    voucherProject?: string;
    voucherAmount?: number;
  }
): { reason: string; matchedLabel: string; matchedDoc?: SarabanDoc } | null {
  if (type === 'incoming') {
    const regKey = normalizeRegNoMatchKey(rec.regNo);
    if (regKey) {
      const matched = index.regNo.get(regKey);
      if (matched) {
        return {
          reason: `เลขรับกองช่าง "${regKey}" ซ้ำ`,
          matchedLabel: matched.label,
          matchedDoc: matched.doc,
        };
      }
    }
    const centralKey = normalizeDocNumberKey(rec.centralRegNo);
    if (centralKey) {
      const matched = index.centralRegNo.get(centralKey);
      if (matched) {
        return {
          reason: `เลขรับส่วนกลาง "${rec.centralRegNo}" ซ้ำ`,
          matchedLabel: matched.label,
          matchedDoc: matched.doc,
        };
      }
    }
  }

  if (type === 'incoming' || type === 'outgoing' || type === 'orders' || type === 'memos') {
    const docKey = normalizeDocNumberKey(rec.docNumber);
    if (docKey) {
      const matched = index.docNumber.get(docKey);
      if (matched) {
        const fieldLabel =
          type === 'outgoing'
            ? 'เลขที่หนังสือส่ง'
            : type === 'orders'
              ? 'เลขที่คำสั่ง'
              : type === 'memos'
                ? 'เลขที่บันทึก'
                : 'เลขที่หนังสือ';
        return {
          reason: `${fieldLabel} "${rec.docNumber}" ซ้ำ`,
          matchedLabel: matched.label,
          matchedDoc: matched.doc,
        };
      }
    }
  }

  if (type === 'vouchers') {
    const voucherKey = normalizeDocNumberKey(rec.voucherNo);
    if (voucherKey) {
      const matched = index.voucherNo.get(voucherKey);
      if (matched) {
        return {
          reason: `เลขที่ผู้เบิก "${rec.voucherNo}" ซ้ำ`,
          matchedLabel: matched.label,
          matchedDoc: matched.doc,
        };
      }
    }
  }

  if (type === 'forms') {
    const formCodeKey = normalizeDocNumberKey(rec.formCode);
    if (formCodeKey) {
      const matched = index.formCode.get(formCodeKey);
      if (matched) {
        return {
          reason: `รหัสแบบฟอร์ม "${rec.formCode}" ซ้ำ`,
          matchedLabel: matched.label,
          matchedDoc: matched.doc,
        };
      }
    }
  }

  const compKey = buildCompositeKeyForRecord(type, rec);
  if (compKey) {
    const matched = index.composite.get(compKey);
    if (matched) {
      const compositeLabel =
        type === 'incoming'
          ? 'วันที่ลงรับ + เรื่อง + ผู้ส่ง ซ้ำกัน'
          : type === 'outgoing'
            ? 'ลงวันที่ + เรื่อง + ผู้รับ ซ้ำกัน'
            : type === 'orders'
              ? 'ลงวันที่ + เรื่องคำสั่ง ซ้ำกัน'
              : type === 'memos'
                ? 'ลงวันที่ + งาน + เรื่อง ซ้ำกัน'
                : type === 'vouchers'
                  ? 'วันที่จัดทำ + ผู้รับเงิน + โครงการ + จำนวนเงิน ซ้ำกัน'
                  : 'งาน + ชื่อแบบฟอร์ม ซ้ำกัน';
      return {
        reason: compositeLabel,
        matchedLabel: matched.label,
        matchedDoc: matched.doc,
      };
    }
  }

  return null;
}

function formatExistingDocSummary(doc: SarabanDoc): string {
  if (doc.type === 'incoming') {
    const regText = doc.regNo && doc.regNo !== '-' ? `เลขรับ ${doc.regNo}/${doc.yearStr}` : '';
    const numText = doc.docNumber && doc.docNumber !== '-' ? `เลขที่ ${doc.docNumber}` : '';
    const subj = doc.subject || '-';
    return [regText, numText, subj].filter(Boolean).join(' · ');
  }
  if (doc.type === 'vouchers') {
    const noText = doc.voucherNo && doc.voucherNo !== '-' ? doc.voucherNo : '';
    const dateText = doc.voucherDate ? formatThaiDate(doc.voucherDate) : '';
    return [noText, dateText, doc.voucherProject || doc.voucherPayee].filter(Boolean).join(' · ');
  }
  if (doc.type === 'forms') {
    return [doc.formCode, doc.formName].filter(Boolean).join(' · ');
  }
  const numText = doc.docNumber && doc.docNumber !== '-' ? doc.docNumber : '';
  const dateText = doc.docDate ? formatThaiDate(doc.docDate) : '';
  return [numText, dateText, doc.subject].filter(Boolean).join(' · ');
}

function formatRawRecordSummary(type: DocType, rec: RawSarabanRecord, excelRowNumber: number): string {
  const rowPrefix = `แถวที่ ${excelRowNumber} ในไฟล์`;
  if (type === 'vouchers') {
    const detail = [rec.voucher_no, rec.voucher_project].filter((v) => v && v !== '-').join(' · ');
    return detail ? `${rowPrefix} (${detail})` : rowPrefix;
  }
  if (type === 'forms') {
    const detail = [rec.form_code, rec.form_name].filter((v) => v && v !== '-').join(' · ');
    return detail ? `${rowPrefix} (${detail})` : rowPrefix;
  }
  const detail = [rec.doc_number, rec.subject].filter((v) => v && v !== '-').join(' · ');
  return detail ? `${rowPrefix} (${detail})` : rowPrefix;
}

function buildSystemDuplicateIndex(
  existingDocs: SarabanDoc[],
  importType: DocType,
  selectedYearStr: string
): ImportDuplicateIndex {
  const index = createEmptyDuplicateIndex();
  const meta = DOC_TYPE_META[importType];
  const checkYear = meta?.yearKind !== 'none';
  const targetYear = String(selectedYearStr || '').trim();

  for (const doc of existingDocs) {
    if (doc.type !== importType) continue;
    const docYear = String(doc.yearStr || '').trim();
    if (checkYear && targetYear && docYear && docYear !== targetYear) {
      continue;
    }
    registerRecordIntoDuplicateIndex(
      index,
      importType,
      {
        regNo: doc.regNo,
        centralRegNo: doc.centralRegNo,
        docNumber: doc.docNumber,
        voucherNo: doc.voucherNo,
        formCode: doc.formCode,
        receiveDate: doc.receiveDate,
        docDate: doc.docDate,
        subject: doc.subject,
        sender: doc.sender,
        memoWork: doc.memoWork,
        formName: doc.formName,
        voucherDate: doc.voucherDate,
        voucherPayee: doc.voucherPayee,
        voucherProject: doc.voucherProject,
        voucherAmount: doc.voucherAmount,
      },
      formatExistingDocSummary(doc),
      doc
    );
  }

  return index;
}

function toDuplicateCheckFields(rec: RawSarabanRecord) {
  return {
    regNo: rec.reg_no,
    centralRegNo: rec.central_reg_no,
    docNumber: rec.doc_number,
    voucherNo: rec.voucher_no,
    formCode: rec.form_code,
    receiveDate: rec.receive_date,
    docDate: rec.doc_date,
    subject: rec.subject,
    sender: rec.sender,
    memoWork: rec.memo_work,
    formName: rec.form_name,
    voucherDate: rec.voucher_date,
    voucherPayee: rec.voucher_payee,
    voucherProject: rec.voucher_project,
    voucherAmount: Number(rec.voucher_amount || 0),
  };
}

export function computeExcelUpdateDiffAndPayload(
  incomingRecord: RawSarabanRecord,
  provided: ExcelImportProvidedFields,
  importType: DocType,
  existingDoc: SarabanDoc
): {
  updates: Partial<RawSarabanRecord>;
  fieldChanges: ExcelImportFieldChange[];
} {
  const updates: Partial<RawSarabanRecord> = {};
  const fieldChanges: ExcelImportFieldChange[] = [];

  const compareTextField = (
    enabled: boolean | undefined,
    rawField: keyof RawSarabanRecord,
    label: string,
    existingVal: string | undefined,
    incomingVal: string | undefined
  ) => {
    if (!enabled) return;
    const oldNorm = normalizeWhitespace(String(existingVal || ''));
    const newNorm = normalizeWhitespace(String(incomingVal || ''));
    const oldComparable = oldNorm === '-' ? '' : oldNorm;
    const newComparable = newNorm === '-' ? '' : newNorm;
    if (oldComparable === newComparable) return;
    (updates as Record<string, unknown>)[rawField] = newNorm || '-';
    fieldChanges.push({
      field: rawField,
      label,
      oldDisplay: oldNorm || '-',
      newDisplay: newNorm || '-',
    });
  };

  const compareDateField = (
    enabled: boolean | undefined,
    rawField: keyof RawSarabanRecord,
    label: string,
    existingVal: string | undefined,
    incomingVal: string | undefined
  ) => {
    if (!enabled) return;
    const oldISO = normalizeDateToISO(existingVal);
    const newISO = normalizeDateToISO(incomingVal);
    if (!newISO || oldISO === newISO) return;
    (updates as Record<string, unknown>)[rawField] = newISO;
    fieldChanges.push({
      field: rawField,
      label,
      oldDisplay: oldISO ? formatThaiDate(oldISO) : '-',
      newDisplay: formatThaiDate(newISO),
    });
  };

  const compareAmountField = (
    enabled: boolean | undefined,
    existingAmount: number | undefined,
    incomingAmount: number | string | undefined
  ) => {
    if (!enabled) return;
    const oldNum = Number(existingAmount || 0);
    const newNum = Number(incomingAmount || 0);
    if (Math.abs(oldNum - newNum) <= 0.001) return;
    updates.voucher_amount = newNum;
    fieldChanges.push({
      field: 'voucher_amount',
      label: 'จำนวนเงิน (บาท)',
      oldDisplay: oldNum.toLocaleString('th-TH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      newDisplay: newNum.toLocaleString('th-TH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    });
  };

  if (importType === 'incoming') {
    compareTextField(provided.centralRegNo, 'central_reg_no', 'เลขรับส่วนกลาง', existingDoc.centralRegNo, incomingRecord.central_reg_no);
    compareDateField(provided.receiveDate, 'receive_date', 'วันที่ลงรับ', existingDoc.receiveDate, incomingRecord.receive_date);
    compareTextField(provided.docNumber, 'doc_number', 'เลขที่หนังสือ', existingDoc.docNumber, incomingRecord.doc_number);
    compareDateField(provided.docDate, 'doc_date', 'ลงวันที่', existingDoc.docDate, incomingRecord.doc_date);
    compareTextField(provided.subject, 'subject', 'เรื่อง', existingDoc.subject, incomingRecord.subject);
    compareTextField(provided.sender, 'sender', 'ผู้ส่ง', existingDoc.sender, incomingRecord.sender);
    compareTextField(provided.urgency, 'urgency', 'ความเร่งด่วน', existingDoc.urgency, incomingRecord.urgency);
    compareTextField(provided.status, 'status', 'สถานะ', existingDoc.status, incomingRecord.status);
    compareTextField(provided.assignee, 'assignee', 'ผู้รับผิดชอบ', existingDoc.assignee, incomingRecord.assignee);
  } else if (importType === 'outgoing') {
    compareTextField(provided.docNumber, 'doc_number', 'เลขที่หนังสือส่ง', existingDoc.docNumber, incomingRecord.doc_number);
    compareDateField(provided.docDate, 'doc_date', 'ลงวันที่', existingDoc.docDate, incomingRecord.doc_date);
    compareTextField(provided.subject, 'subject', 'เรื่อง', existingDoc.subject, incomingRecord.subject);
    compareTextField(provided.sender, 'sender', 'ผู้รับ', existingDoc.sender, incomingRecord.sender);
    compareTextField(provided.status, 'status', 'สถานะ', existingDoc.status, incomingRecord.status);
    compareTextField(provided.assignee, 'assignee', 'ผู้รับผิดชอบ', existingDoc.assignee, incomingRecord.assignee);
  } else if (importType === 'orders') {
    compareTextField(provided.docNumber, 'doc_number', 'เลขที่คำสั่ง', existingDoc.docNumber, incomingRecord.doc_number);
    compareDateField(provided.docDate, 'doc_date', 'ลงวันที่', existingDoc.docDate, incomingRecord.doc_date);
    compareTextField(provided.subject, 'subject', 'เรื่องคำสั่ง', existingDoc.subject, incomingRecord.subject);
    compareTextField(provided.status, 'status', 'สถานะ', existingDoc.status, incomingRecord.status);
    compareTextField(provided.assignee, 'assignee', 'ผู้รับผิดชอบ', existingDoc.assignee, incomingRecord.assignee);
  } else if (importType === 'memos') {
    compareTextField(provided.memoWork, 'memo_work', 'งาน', existingDoc.memoWork, incomingRecord.memo_work);
    compareTextField(provided.docNumber, 'doc_number', 'เลขที่บันทึก', existingDoc.docNumber, incomingRecord.doc_number);
    compareDateField(provided.docDate, 'doc_date', 'ลงวันที่', existingDoc.docDate, incomingRecord.doc_date);
    compareTextField(provided.sender, 'sender', 'เรียน', existingDoc.sender, incomingRecord.sender);
    compareTextField(provided.subject, 'subject', 'เรื่อง', existingDoc.subject, incomingRecord.subject);
    compareTextField(provided.status, 'status', 'สถานะ', existingDoc.status, incomingRecord.status);
    compareTextField(provided.assignee, 'assignee', 'ผู้รับผิดชอบ', existingDoc.assignee, incomingRecord.assignee);
  } else if (importType === 'vouchers') {
    compareDateField(provided.voucherDate, 'voucher_date', 'วันที่จัดทำ', existingDoc.voucherDate, incomingRecord.voucher_date);
    compareTextField(provided.voucherMaker, 'voucher_maker', 'ผู้จัดทำ', existingDoc.voucherMaker, incomingRecord.voucher_maker);
    compareTextField(provided.voucherNo, 'voucher_no', 'เลขที่ผู้เบิก', existingDoc.voucherNo, incomingRecord.voucher_no);
    compareTextField(provided.voucherCategory, 'voucher_category', 'ประเภทฎีกา', existingDoc.voucherCategory, incomingRecord.voucher_category);
    compareTextField(provided.voucherPayee, 'voucher_payee', 'ผู้รับเงิน', existingDoc.voucherPayee, incomingRecord.voucher_payee);
    compareAmountField(provided.voucherAmount, existingDoc.voucherAmount, incomingRecord.voucher_amount);
    compareTextField(provided.voucherProject, 'voucher_project', 'ชื่อโครงการ', existingDoc.voucherProject, incomingRecord.voucher_project);
    compareTextField(provided.status, 'status', 'สถานะ', existingDoc.status, incomingRecord.status);
    compareTextField(provided.assignee, 'assignee', 'ผู้รับผิดชอบ', existingDoc.assignee, incomingRecord.assignee);
  } else if (importType === 'forms') {
    compareTextField(provided.memoWork, 'memo_work', 'งาน', existingDoc.memoWork, incomingRecord.memo_work);
    compareTextField(provided.formCode, 'form_code', 'รหัสแบบฟอร์ม', existingDoc.formCode, incomingRecord.form_code);
    compareTextField(provided.formName, 'form_name', 'ชื่อแบบฟอร์ม', existingDoc.formName, incomingRecord.form_name);
  }

  return { updates, fieldChanges };
}

function normalizeExcelHeaderKey(key: string): string {
  return String(key || '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('th-TH');
}

function parseExcelCurrencyAmount(rawVal: unknown): {
  provided: boolean;
  amount: number;
  invalidText?: string;
} {
  if (rawVal === undefined || rawVal === null) {
    return { provided: false, amount: 0 };
  }
  if (typeof rawVal === 'number') {
    if (!Number.isFinite(rawVal)) return { provided: false, amount: 0 };
    return { provided: true, amount: rawVal };
  }

  const rawText = String(rawVal)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
    .trim();
  if (!rawText || rawText === '-') {
    return { provided: false, amount: 0 };
  }

  const arabicText = rawText
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .replace(/\.-\s*$/, '');

  const cleaned = arabicText
    .replace(/(บาท|baht|thb|฿)/gi, '')
    .trim();

  const numMatch = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!numMatch) {
    return { provided: false, amount: 0, invalidText: rawText };
  }

  const parsed = parseFloat(numMatch[0]);
  if (!Number.isFinite(parsed)) {
    return { provided: false, amount: 0, invalidText: rawText };
  }
  return { provided: true, amount: parsed };
}

const KNOWN_IMPORT_HEADERS_BY_TYPE: Record<DocType, string[]> = {
  incoming: ['เลขรับส่วนกลาง', 'เลขที่รับส่วนกลาง', 'วันที่ลงรับ', 'เลขที่หนังสือ', 'ลงวันที่', 'เรื่อง', 'ผู้ส่ง', 'reg_no', 'doc_number', 'subject'],
  outgoing: ['เลขที่หนังสือส่ง', 'เลขที่หนังสือ', 'ลงวันที่', 'เรื่อง', 'ผู้รับ', 'doc_number', 'subject'],
  orders: ['เลขที่คำสั่ง', 'ลงวันที่', 'เรื่อง', 'เรื่องคำสั่ง', 'doc_number', 'subject'],
  memos: ['งาน', 'เลขที่บันทึก', 'ลงวันที่', 'เรียน', 'เรื่อง', 'memo_work', 'doc_number', 'subject'],
  vouchers: ['วันที่จัดทำ', 'ผู้จัดทำ', 'เลขที่ผู้เบิก', 'ประเภทฎีกา', 'ผู้รับเงิน', 'จำนวนเงิน', 'จำนวนเงิน (บาท)', 'ชื่อโครงการ', 'voucher_no', 'voucher_amount', 'voucher_project'],
  forms: ['งาน', 'รหัสแบบฟอร์ม', 'ชื่อแบบฟอร์ม', 'form_code', 'form_name'],
};

function readWorksheetRowsWithHeaderDetection(
  worksheet: XLSX.WorkSheet,
  importType: DocType
): {
  rows: { row: Record<string, unknown>; excelRowNumber: number }[];
  headerScore: number;
} {
  const defaultRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  const knownSet = new Set(
    (KNOWN_IMPORT_HEADERS_BY_TYPE[importType] || []).map((k) =>
      normalizeExcelHeaderKey(k).replace(/\s+/g, '')
    )
  );

  const firstSample = defaultRows[0] || {};
  const defaultHeaderScore = Object.keys(firstSample).reduce((acc, k) => {
    const compact = normalizeExcelHeaderKey(k).replace(/\s+/g, '');
    return knownSet.has(compact) ? acc + 1 : acc;
  }, 0);

  const refRange = worksheet['!ref'] ? XLSX.utils.decode_range(worksheet['!ref']) : null;
  const sheetStartRow = refRange ? refRange.s.r : 0;

  let headerRowIdx = sheetStartRow;
  let bestScore = defaultHeaderScore;
  let rows = defaultRows;

  if (defaultHeaderScore < 3) {
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
    });
    let bestMatrixIdx = -1;
    let matrixBestScore = defaultHeaderScore;
    const scanLimit = Math.min(matrix.length, 10);
    for (let r = 0; r < scanLimit; r++) {
      const cells = Array.isArray(matrix[r]) ? matrix[r] : [];
      let score = 0;
      cells.forEach((cell) => {
        const compact = normalizeExcelHeaderKey(String(cell ?? '')).replace(/\s+/g, '');
        if (compact && knownSet.has(compact)) {
          score += 1;
        }
      });
      if (score > matrixBestScore) {
        matrixBestScore = score;
        bestMatrixIdx = r;
      }
    }
    if (bestMatrixIdx > 0 && matrixBestScore >= 2) {
      headerRowIdx = sheetStartRow + bestMatrixIdx;
      bestScore = matrixBestScore;
      rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        range: headerRowIdx,
        defval: '',
      });
    }
  }

  const filtered = rows
    .map((row, rawIdx) => ({ row, excelRowNumber: headerRowIdx + rawIdx + 2 }))
    .filter(({ row }) =>
      Object.values(row).some((val) => String(val ?? '').trim() !== '')
    );

  return { rows: filtered, headerScore: bestScore };
}

function selectBestWorksheetRows(
  workbook: XLSX.WorkBook,
  importType: DocType
): { row: Record<string, unknown>; excelRowNumber: number }[] {
  let bestRows: { row: Record<string, unknown>; excelRowNumber: number }[] = [];
  let bestScore = -1;
  let bestIsPreferredName = false;

  workbook.SheetNames.forEach((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) return;
    const parsed = readWorksheetRowsWithHeaderDetection(worksheet, importType);
    if (parsed.rows.length === 0) return;

    const isPreferred = normalizeExcelHeaderKey(sheetName) === 'ข้อมูลนำเข้า';
    if (
      parsed.headerScore > bestScore ||
      (parsed.headerScore === bestScore && isPreferred && !bestIsPreferredName)
    ) {
      bestScore = parsed.headerScore;
      bestRows = parsed.rows;
      bestIsPreferredName = isPreferred;
    }
  });

  return bestRows;
}

export async function previewExcelImport(
  file: File,
  importType: DocType,
  selectedYearStr: string,
  existingDocs: SarabanDoc[]
): Promise<ExcelImportPreviewResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const indexedRows = selectBestWorksheetRows(workbook, importType);

  if (!indexedRows || indexedRows.length === 0) {
    throw new Error('ไม่พบข้อมูลภายในไฟล์ Excel ที่เลือก');
  }

  const createRowAccessor = (row: Record<string, unknown>) => {
    const byNorm = new Map<string, unknown>();
    const byCompact = new Map<string, unknown>();
    const entries: { norm: string; compact: string; value: unknown }[] = [];

    Object.entries(row).forEach(([rawKey, val]) => {
      const norm = normalizeExcelHeaderKey(rawKey);
      const compact = norm.replace(/\s+/g, '');
      if (!byNorm.has(norm)) byNorm.set(norm, val);
      if (!byCompact.has(compact)) byCompact.set(compact, val);
      entries.push({ norm, compact, value: val });
    });

    const getRaw = (keys: string[], prefixFallbacks: string[] = []): unknown => {
      for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(row, key)) {
          const direct = row[key];
          if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
            return direct;
          }
        }
        const norm = normalizeExcelHeaderKey(key);
        if (byNorm.has(norm)) {
          const val = byNorm.get(norm);
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return val;
          }
        }
        const compact = norm.replace(/\s+/g, '');
        if (byCompact.has(compact)) {
          const val = byCompact.get(compact);
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return val;
          }
        }
      }

      for (const prefix of prefixFallbacks) {
        const compactPrefix = normalizeExcelHeaderKey(prefix).replace(/\s+/g, '');
        const matched = entries.find(
          (e) =>
            e.compact.startsWith(compactPrefix) &&
            e.value !== undefined &&
            e.value !== null &&
            String(e.value).trim() !== ''
        );
        if (matched) return matched.value;
      }

      return undefined;
    };

    const readText = (
      keys: string[],
      fallback: string,
      prefixFallbacks: string[] = []
    ): { value: string; provided: boolean } => {
      const val = getRaw(keys, prefixFallbacks);
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return { value: normalizeWhitespace(String(val)), provided: true };
      }
      return { value: fallback, provided: false };
    };

    return { getRaw, readText };
  };

  const yearKind = DOC_TYPE_META[importType]?.yearKind || 'calendar';
  const systemIndex = buildSystemDuplicateIndex(existingDocs, importType, selectedYearStr);
  const fileIndex = createEmptyDuplicateIndex();
  let nextIncomingRegNo = getNextRegNoForYear(existingDocs, 'incoming', selectedYearStr);

  const previewRows: ExcelImportPreviewRow[] = indexedRows.map(({ row, excelRowNumber }, idx) => {
    const warnings: string[] = [];
    const { getRaw, readText } = createRowAccessor(row);
    const statusCell = readText(
      ['สถานะ', 'สถานะงาน', 'สถานะดำเนินการ', 'status'],
      importType === 'incoming' ? 'ลงรับแล้ว' : 'ออกเอกสาร'
    );
    const assigneeCell = readText(['ผู้รับผิดชอบ', 'ผู้รับผิดชอบงาน', 'assignee'], 'นิศาชล คงดี');

    const providedFields: ExcelImportProvidedFields = {
      status: statusCell.provided,
      assignee: assigneeCell.provided,
    };

    const rec: RawSarabanRecord = {
      id: Date.now() + idx,
      type: importType,
      year_str: yearKind === 'none' ? '' : selectedYearStr,
      status: statusCell.value,
      assignee: assigneeCell.value,
      due_date: '',
      ack_status: 'รอรับทราบ',
      ack_time: '-',
      file_name: '',
      file_url: '',
    };

    if (importType === 'incoming') {
      const regNoCell = readText(['เลขรับ', 'เลขรับกองช่าง', 'reg_no'], '-');
      const parsedExplicitRegNo = normalizeRegNoMatchKey(regNoCell.value);
      const centralCell = readText(
        ['เลขรับส่วนกลาง', 'เลขที่รับส่วนกลาง', 'เลขรับกลาง', 'central_reg_no'],
        '-'
      );
      const docNumberCell = readText(['เลขที่หนังสือ', 'doc_number'], '-');
      const subjectCell = readText(['เรื่อง', 'subject'], 'ไม่มีชื่อเรื่อง');
      const senderCell = readText(
        ['ผู้ส่ง', 'ผู้ส่ง / หน่วยงานต้นสังกัด', 'ผู้ส่ง / หน่วยงาน', 'sender'],
        '-'
      );
      const urgencyCell = readText(['ความเร่งด่วน', 'เร่งด่วน', 'urgency'], 'ปกติ');

      const receiveDateRes = parseExcelDateForImport(
        getRaw(['วันที่ลงรับ', 'วันที่รับ', 'receive_date'])
      );
      const docDateRes = parseExcelDateForImport(getRaw(['ลงวันที่', 'doc_date']));

      if (receiveDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุวันที่ลงรับ (กำหนดเป็นวันนี้)');
      } else if (receiveDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบวันที่ลงรับ "${receiveDateRes.rawText}" ไม่ถูกต้อง`);
      } else if (!doesIsoDateMatchTargetYear(receiveDateRes.iso, selectedYearStr, yearKind)) {
        warnings.push(`วันที่ลงรับอยู่นอกปี ${selectedYearStr}`);
      }

      if (docDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุลงวันที่หนังสือ (กำหนดเป็นวันนี้)');
      } else if (docDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบลงวันที่ "${docDateRes.rawText}" ไม่ถูกต้อง`);
      }

      rec.reg_no = parsedExplicitRegNo || '-';
      rec.central_reg_no = centralCell.value;
      rec.receive_date = receiveDateRes.iso;
      rec.doc_number = docNumberCell.value;
      rec.doc_date = docDateRes.iso;
      rec.subject = subjectCell.value;
      rec.sender = senderCell.value;
      rec.urgency = urgencyCell.value;

      providedFields.regNo = Boolean(parsedExplicitRegNo);
      providedFields.centralRegNo = centralCell.provided;
      providedFields.receiveDate = !receiveDateRes.issue;
      providedFields.docNumber = docNumberCell.provided;
      providedFields.docDate = !docDateRes.issue;
      providedFields.subject = subjectCell.provided;
      providedFields.sender = senderCell.provided;
      providedFields.urgency = urgencyCell.provided;

      if (rec.doc_number === '-' && rec.central_reg_no === '-' && !parsedExplicitRegNo) {
        warnings.push('ไม่พบเลขรับส่วนกลางและเลขที่หนังสือ');
      }
      if (rec.subject === 'ไม่มีชื่อเรื่อง') {
        warnings.push('ไม่ระบุชื่อเรื่อง');
      }
    } else if (importType === 'outgoing') {
      const docNumberCell = readText(['เลขที่หนังสือส่ง', 'เลขที่หนังสือ', 'doc_number'], '-');
      const subjectCell = readText(['เรื่อง', 'subject'], 'ไม่มีชื่อเรื่อง');
      const senderCell = readText(
        ['ผู้รับ', 'ผู้รับ / หน่วยงานรับ', 'ผู้รับ / หน่วยงาน', 'sender'],
        '-'
      );
      const docDateRes = parseExcelDateForImport(getRaw(['ลงวันที่', 'doc_date']));

      if (docDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุลงวันที่ (กำหนดเป็นวันนี้)');
      } else if (docDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบลงวันที่ "${docDateRes.rawText}" ไม่ถูกต้อง`);
      } else if (!doesIsoDateMatchTargetYear(docDateRes.iso, selectedYearStr, yearKind)) {
        warnings.push(`ลงวันที่อยู่นอกปี ${selectedYearStr}`);
      }

      rec.reg_no = '-';
      rec.doc_number = docNumberCell.value;
      rec.doc_date = docDateRes.iso;
      rec.subject = subjectCell.value;
      rec.sender = senderCell.value;

      providedFields.docNumber = docNumberCell.provided;
      providedFields.docDate = !docDateRes.issue;
      providedFields.subject = subjectCell.provided;
      providedFields.sender = senderCell.provided;

      if (rec.doc_number === '-') {
        warnings.push('ไม่พบเลขที่หนังสือส่ง');
      }
      if (rec.subject === 'ไม่มีชื่อเรื่อง') {
        warnings.push('ไม่ระบุชื่อเรื่อง');
      }
    } else if (importType === 'orders') {
      const docNumberCell = readText(['เลขที่คำสั่ง', 'doc_number'], '-');
      const subjectCell = readText(['เรื่อง', 'เรื่องคำสั่ง', 'subject'], 'ไม่มีชื่อเรื่อง');
      const docDateRes = parseExcelDateForImport(getRaw(['ลงวันที่', 'doc_date']));

      if (docDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุลงวันที่คำสั่ง (กำหนดเป็นวันนี้)');
      } else if (docDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบลงวันที่ "${docDateRes.rawText}" ไม่ถูกต้อง`);
      } else if (!doesIsoDateMatchTargetYear(docDateRes.iso, selectedYearStr, yearKind)) {
        warnings.push(`ลงวันที่อยู่นอกปี ${selectedYearStr}`);
      }

      rec.reg_no = '-';
      rec.doc_number = docNumberCell.value;
      rec.doc_date = docDateRes.iso;
      rec.subject = subjectCell.value;

      providedFields.docNumber = docNumberCell.provided;
      providedFields.docDate = !docDateRes.issue;
      providedFields.subject = subjectCell.provided;

      if (rec.doc_number === '-') {
        warnings.push('ไม่พบเลขที่คำสั่ง');
      }
      if (rec.subject === 'ไม่มีชื่อเรื่อง') {
        warnings.push('ไม่ระบุชื่อเรื่องคำสั่ง');
      }
    } else if (importType === 'memos') {
      const memoWorkCell = readText(['งาน', 'memo_work'], 'งานสารบรรณ');
      const docNumberCell = readText(['เลขที่บันทึก', 'doc_number'], '-');
      const senderCell = readText(['เรียน', 'sender'], '-');
      const subjectCell = readText(['เรื่อง', 'subject'], 'ไม่มีชื่อเรื่อง');
      const docDateRes = parseExcelDateForImport(getRaw(['ลงวันที่', 'doc_date']));

      if (docDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุลงวันที่บันทึก (กำหนดเป็นวันนี้)');
      } else if (docDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบลงวันที่ "${docDateRes.rawText}" ไม่ถูกต้อง`);
      } else if (!doesIsoDateMatchTargetYear(docDateRes.iso, selectedYearStr, yearKind)) {
        warnings.push(`ลงวันที่อยู่นอกปีงบฯ ${selectedYearStr}`);
      }

      rec.reg_no = '-';
      rec.memo_work = memoWorkCell.value;
      rec.doc_number = docNumberCell.value;
      rec.doc_date = docDateRes.iso;
      rec.sender = senderCell.value;
      rec.subject = subjectCell.value;

      providedFields.memoWork = memoWorkCell.provided;
      providedFields.docNumber = docNumberCell.provided;
      providedFields.docDate = !docDateRes.issue;
      providedFields.sender = senderCell.provided;
      providedFields.subject = subjectCell.provided;

      if (rec.doc_number === '-') {
        warnings.push('ไม่พบเลขที่บันทึกข้อความ');
      }
      if (rec.subject === 'ไม่มีชื่อเรื่อง') {
        warnings.push('ไม่ระบุชื่อเรื่อง');
      }
    } else if (importType === 'vouchers') {
      const voucherDateRes = parseExcelDateForImport(
        getRaw(['วันที่จัดทำ', 'วันที่ฎีกา', 'voucher_date'])
      );
      const makerCell = readText(['ผู้จัดทำ', 'voucher_maker'], '-');
      const noCell = readText(['เลขที่ผู้เบิก', 'เลขที่ฎีกา', 'voucher_no'], '-');
      const categoryCell = readText(['ประเภทฎีกา', 'ประเภท', 'voucher_category'], '-');
      const payeeCell = readText(['ผู้รับเงิน', 'เจ้าหนี้/ผู้รับเงิน', 'voucher_payee'], '-');
      const projectCell = readText(['ชื่อโครงการ', 'โครงการ', 'เรื่อง', 'voucher_project'], '-');

      const rawAmountCell = getRaw(
        [
          'จำนวนเงิน',
          'จำนวนเงิน (บาท)',
          'จำนวนเงิน(บาท)',
          'จำนวนเงินขอเบิก',
          'จำนวนเงินขอเบิก (บาท)',
          'ยอดเงิน',
          'ยอดขอเบิก',
          'ยอดเบิก',
          'เป็นเงิน',
          'รวมเป็นเงิน',
          'รวมเงิน',
          'งบประมาณ',
          'วงเงิน',
          'จำนวน (บาท)',
          'จำนวน(บาท)',
          'voucher_amount',
          'amount',
        ],
        ['จำนวนเงิน', 'ยอดเงิน', 'ยอดขอเบิก', 'ยอดเบิก', 'วงเงิน', 'งบประมาณ', 'รวมเป็นเงิน', 'รวมเงิน', 'เป็นเงิน']
      );
      const amountResult = parseExcelCurrencyAmount(rawAmountCell);

      if (voucherDateRes.issue === 'missing') {
        warnings.push('ไม่ระบุวันที่จัดทำฎีกา (กำหนดเป็นวันนี้)');
      } else if (voucherDateRes.issue === 'invalid') {
        warnings.push(`รูปแบบวันที่จัดทำ "${voucherDateRes.rawText}" ไม่ถูกต้อง`);
      } else if (!doesIsoDateMatchTargetYear(voucherDateRes.iso, selectedYearStr, yearKind)) {
        warnings.push(`วันที่จัดทำอยู่นอกปีงบฯ ${selectedYearStr}`);
      }

      rec.reg_no = '-';
      rec.voucher_date = voucherDateRes.iso;
      rec.voucher_maker = makerCell.value;
      rec.voucher_no = noCell.value;
      rec.voucher_category = categoryCell.value;
      rec.voucher_payee = payeeCell.value;
      rec.voucher_amount = amountResult.amount;
      rec.voucher_project = projectCell.value;

      providedFields.voucherDate = !voucherDateRes.issue;
      providedFields.voucherMaker = makerCell.provided;
      providedFields.voucherNo = noCell.provided;
      providedFields.voucherCategory = categoryCell.provided;
      providedFields.voucherPayee = payeeCell.provided;
      providedFields.voucherAmount = amountResult.provided;
      providedFields.voucherProject = projectCell.provided;

      if (rec.voucher_no === '-') {
        warnings.push('ไม่พบเลขที่ผู้เบิก');
      }
      if (amountResult.invalidText) {
        warnings.push(`รูปแบบจำนวนเงิน "${amountResult.invalidText}" ไม่ถูกต้อง`);
      } else if (!rec.voucher_amount || rec.voucher_amount <= 0) {
        warnings.push('จำนวนเงินขอเบิกเป็น 0 หรือไม่ถูกต้อง');
      }
      if (rec.voucher_project === '-') {
        warnings.push('ไม่ระบุชื่อโครงการ');
      }
    } else if (importType === 'forms') {
      const workCell = readText(['งาน', 'memo_work'], 'งานสารบรรณ');
      const codeCell = readText(['รหัสแบบฟอร์ม', 'เลขที่แบบ', 'form_code'], '-');
      const nameCell = readText(['ชื่อแบบฟอร์ม', 'เรื่อง', 'form_name'], 'ไม่มีชื่อแบบฟอร์ม');

      rec.reg_no = '-';
      rec.memo_work = workCell.value;
      rec.form_code = codeCell.value;
      rec.form_name = nameCell.value;

      providedFields.memoWork = workCell.provided;
      providedFields.formCode = codeCell.provided;
      providedFields.formName = nameCell.provided;

      if (rec.form_code === '-') {
        warnings.push('ไม่พบรหัสแบบฟอร์ม');
      }
    }

    const dupFields = toDuplicateCheckFields(rec);
    const fileHit = checkRecordAgainstDuplicateIndex(fileIndex, importType, dupFields);
    if (fileHit) {
      return {
        rowKey: `row-${excelRowNumber}-${idx}`,
        excelRowNumber,
        record: rec,
        providedFields,
        duplicateStatus: 'duplicate_in_file',
        duplicateReason: `${fileHit.reason} (ซ้ำภายในไฟล์ Excel)`,
        matchedDocSummary: fileHit.matchedLabel,
        fieldChanges: [],
        warnings,
        resolution: 'skip',
        selected: false,
      };
    }

    const systemHit = checkRecordAgainstDuplicateIndex(systemIndex, importType, dupFields);
    if (systemHit) {
      registerRecordIntoDuplicateIndex(
        fileIndex,
        importType,
        dupFields,
        formatRawRecordSummary(importType, rec, excelRowNumber)
      );

      const matchedDoc = systemHit.matchedDoc;
      const { fieldChanges } = matchedDoc
        ? computeExcelUpdateDiffAndPayload(rec, providedFields, importType, matchedDoc)
        : { fieldChanges: [] };

      return {
        rowKey: `row-${excelRowNumber}-${idx}`,
        excelRowNumber,
        record: rec,
        providedFields,
        duplicateStatus: 'duplicate_in_system',
        duplicateReason: `${systemHit.reason} (มีในระบบแล้ว)`,
        matchedDocSummary: systemHit.matchedLabel,
        matchedDoc,
        fieldChanges,
        warnings,
        resolution: 'skip',
        selected: false,
      };
    }

    registerRecordIntoDuplicateIndex(
      fileIndex,
      importType,
      dupFields,
      formatRawRecordSummary(importType, rec, excelRowNumber)
    );

    if (importType === 'incoming') {
      rec.reg_no = nextIncomingRegNo++;
    }

    return {
      rowKey: `row-${excelRowNumber}-${idx}`,
      excelRowNumber,
      record: rec,
      providedFields,
      duplicateStatus: 'unique',
      fieldChanges: [],
      warnings,
      resolution: 'import',
      selected: true,
    };
  });

  return {
    fileName: file.name,
    importType,
    yearStr: selectedYearStr,
    totalRows: previewRows.length,
    rows: previewRows,
  };
}

export interface FinalizedExcelUpdateItem {
  targetDocId: string | number;
  docType: string;
  updates: Partial<RawSarabanRecord>;
  updatedDoc: SarabanDoc;
  fieldChanges: ExcelImportFieldChange[];
}

export function finalizeExcelImportPlan(
  reviewedRows: ExcelImportPreviewRow[],
  importType: DocType,
  selectedYearStr: string,
  existingDocs: SarabanDoc[]
): {
  acceptedInserts: RawSarabanRecord[];
  acceptedUpdates: FinalizedExcelUpdateItem[];
  skippedDuplicates: { record: RawSarabanRecord; reason: string; matchedLabel: string }[];
  unchangedUpdateSkippedCount: number;
} {
  const systemIndex = buildSystemDuplicateIndex(existingDocs, importType, selectedYearStr);
  const existingById = new Map<string, SarabanDoc>();
  existingDocs.forEach((d) => existingById.set(String(d.id), d));

  const batchIndex = createEmptyDuplicateIndex();
  const yearKind = DOC_TYPE_META[importType]?.yearKind || 'calendar';
  let nextIncomingRegNo = getNextRegNoForYear(existingDocs, 'incoming', selectedYearStr);
  const baseTimestamp = Date.now();

  const acceptedInserts: RawSarabanRecord[] = [];
  const acceptedUpdates: FinalizedExcelUpdateItem[] = [];
  const skippedDuplicates: { record: RawSarabanRecord; reason: string; matchedLabel: string }[] = [];
  let unchangedUpdateSkippedCount = 0;

  reviewedRows.forEach((row) => {
    if (row.resolution === 'skip' || row.duplicateStatus === 'duplicate_in_file') {
      if (row.duplicateStatus !== 'unique') {
        skippedDuplicates.push({
          record: row.record,
          reason: row.duplicateReason || 'ข้ามรายการซ้ำ',
          matchedLabel: row.matchedDocSummary || '',
        });
      }
      return;
    }

    const dupFields = toDuplicateCheckFields(row.record);
    const batchHit = checkRecordAgainstDuplicateIndex(batchIndex, importType, dupFields);
    if (batchHit) {
      skippedDuplicates.push({
        record: row.record,
        reason: `${batchHit.reason} (ซ้ำภายในชุดนำเข้า)`,
        matchedLabel: batchHit.matchedLabel,
      });
      return;
    }

    if (row.resolution === 'update') {
      const targetDoc =
        (row.matchedDoc && existingById.get(String(row.matchedDoc.id))) ||
        checkRecordAgainstDuplicateIndex(systemIndex, importType, dupFields)?.matchedDoc;

      if (!targetDoc) {
        // Fallback: matched record was deleted concurrently; skip safely or treat as skip
        skippedDuplicates.push({
          record: row.record,
          reason: 'ไม่พบรายการเดิมในระบบเพื่ออัปเดต',
          matchedLabel: row.matchedDocSummary || '',
        });
        return;
      }

      registerRecordIntoDuplicateIndex(
        batchIndex,
        importType,
        dupFields,
        formatRawRecordSummary(importType, row.record, row.excelRowNumber)
      );

      const { updates, fieldChanges } = computeExcelUpdateDiffAndPayload(
        row.record,
        row.providedFields,
        importType,
        targetDoc
      );

      if (Object.keys(updates).length === 0) {
        unchangedUpdateSkippedCount += 1;
        return;
      }

      const mergedRaw: RawSarabanRecord = {
        ...docToRawRecord(targetDoc),
        ...updates,
      };
      acceptedUpdates.push({
        targetDocId: targetDoc.id,
        docType: targetDoc.type || importType,
        updates,
        updatedDoc: mapRawRecordToDoc(mergedRaw),
        fieldChanges,
      });
      return;
    }

    // row.resolution === 'import'
    const systemHit = checkRecordAgainstDuplicateIndex(systemIndex, importType, dupFields);
    if (systemHit) {
      skippedDuplicates.push({
        record: row.record,
        reason: `${systemHit.reason} (ซ้ำกับข้อมูลในระบบ)`,
        matchedLabel: systemHit.matchedLabel,
      });
      return;
    }

    registerRecordIntoDuplicateIndex(
      batchIndex,
      importType,
      dupFields,
      formatRawRecordSummary(importType, row.record, row.excelRowNumber)
    );

    const finalized: RawSarabanRecord = {
      ...row.record,
      id: baseTimestamp + acceptedInserts.length,
      type: importType,
      year_str: yearKind === 'none' ? '' : selectedYearStr,
      reg_no: importType === 'incoming' ? nextIncomingRegNo++ : '-',
    };
    acceptedInserts.push(finalized);
  });

  return {
    acceptedInserts,
    acceptedUpdates,
    skippedDuplicates,
    unchangedUpdateSkippedCount,
  };
}

export function finalizeExcelImportRecords(
  candidateRecords: RawSarabanRecord[],
  importType: DocType,
  selectedYearStr: string,
  existingDocs: SarabanDoc[]
): {
  acceptedRecords: RawSarabanRecord[];
  skippedDuplicates: { record: RawSarabanRecord; reason: string; matchedLabel: string }[];
} {
  const syntheticRows: ExcelImportPreviewRow[] = candidateRecords.map((record, idx) => ({
    rowKey: `synth-${idx}`,
    excelRowNumber: idx + 2,
    record,
    providedFields: {},
    duplicateStatus: 'unique',
    fieldChanges: [],
    warnings: [],
    resolution: 'import',
    selected: true,
  }));
  const plan = finalizeExcelImportPlan(syntheticRows, importType, selectedYearStr, existingDocs);
  return {
    acceptedRecords: plan.acceptedInserts,
    skippedDuplicates: plan.skippedDuplicates,
  };
}

export async function parseExcelToImportRecords(
  file: File,
  importType: DocType,
  selectedYearStr: string,
  existingDocs: SarabanDoc[]
): Promise<RawSarabanRecord[]> {
  const preview = await previewExcelImport(file, importType, selectedYearStr, existingDocs);
  const { acceptedInserts } = finalizeExcelImportPlan(
    preview.rows,
    importType,
    selectedYearStr,
    existingDocs
  );
  return acceptedInserts;
}

interface ExcelTemplateSpec {
  fileLabel: string;
  colWidths: number[];
  sampleRows: Record<string, string | number>[];
  guideRows: { คอลัมน์: string; ความจำเป็น: string; คำอธิบายและรูปแบบที่รองรับ: string }[];
}

export function downloadExcelImportTemplate(type: DocType): boolean {
  const currentYear = getCurrentYearForType(type);
  const currentADYear = Number(currentYear) - 543;
  const isoSample1 = `${currentADYear}-10-05`;
  const isoSample2 = `${currentADYear}-10-07`;
  const isoSample3 = `${currentADYear}-10-08`;

  const templates: Partial<Record<DocType, ExcelTemplateSpec>> = {
    incoming: {
      fileLabel: 'หนังสือรับ',
      colWidths: [20, 14, 22, 14, 44, 28, 14, 16, 18],
      sampleRows: [
        {
          เลขรับส่วนกลาง: `รับกลาง-101/${currentYear}`,
          วันที่ลงรับ: isoSample1,
          เลขที่หนังสือ: 'อบ 0023.23/ว 125',
          ลงวันที่: isoSample1,
          เรื่อง: 'ขอความอนุเคราะห์ตรวจสอบสภาพถนน คสล. หมู่ที่ 3',
          ผู้ส่ง: 'อำเภอพิบูลมังสาหาร',
          ความเร่งด่วน: 'ปกติ',
          สถานะ: 'ลงรับแล้ว',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
        {
          เลขรับส่วนกลาง: `รับกลาง-102/${currentYear}`,
          วันที่ลงรับ: isoSample2,
          เลขที่หนังสือ: 'มท 0808.2/ว 450',
          ลงวันที่: isoSample1,
          เรื่อง: 'แจ้งแนวทางปฏิบัติการจัดซื้อจัดจ้างประจำปีงบประมาณ',
          ผู้ส่ง: 'กรมส่งเสริมการปกครองท้องถิ่น',
          ความเร่งด่วน: 'ด่วน',
          สถานะ: 'ลงรับแล้ว',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
      ],
      guideRows: [
        { คอลัมน์: 'เลขรับส่วนกลาง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เลขที่รับจากสำนักปลัด/ส่วนกลาง (เลขรับกองช่างระบบจะรันต่อให้อัตโนมัติ)' },
        { คอลัมน์: 'วันที่ลงรับ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'รองรับ YYYY-MM-DD (เช่น 2026-10-05), DD/MM/YYYY, วันที่ไทย หรือ Date ใน Excel' },
        { คอลัมน์: 'เลขที่หนังสือ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เลขที่หนังสือต้นทาง เช่น อบ 0023.23/ว 125' },
        { คอลัมน์: 'ลงวันที่', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'วันที่ลงในหนังสือต้นทาง รูปแบบเดียวกับวันที่ลงรับ' },
        { คอลัมน์: 'เรื่อง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อเรื่องหนังสือ' },
        { คอลัมน์: 'ผู้ส่ง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อหน่วยงานหรือบุคคลต้นสังกัด' },
        { คอลัมน์: 'ความเร่งด่วน', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ปกติ / ด่วน / ด่วนมาก / ด่วนที่สุด (ค่าเริ่มต้น: ปกติ)' },
        { คอลัมน์: 'สถานะ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ลงรับแล้ว / อยู่ระหว่างดำเนินการ / ดำเนินการแล้ว (ค่าเริ่มต้น: ลงรับแล้ว)' },
        { คอลัมน์: 'ผู้รับผิดชอบ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้รับผิดชอบ (ค่าเริ่มต้น: นิศาชล คงดี)' },
      ],
    },
    outgoing: {
      fileLabel: 'หนังสือส่ง',
      colWidths: [20, 14, 46, 32, 16, 18],
      sampleRows: [
        {
          เลขที่หนังสือส่ง: 'อบ 87303/101',
          ลงวันที่: isoSample2,
          เรื่อง: 'ขอความอนุเคราะห์ทดสอบตัวอย่างเหล็กเสริม โครงการถนน คสล.',
          ผู้รับ: 'โยธาธิการและผังเมืองจังหวัดอุบลราชธานี',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
        {
          เลขที่หนังสือส่ง: 'อบ 87303/102',
          ลงวันที่: isoSample3,
          เรื่อง: 'ส่งมอบแบบแปลนและประมาณการโครงการซ่อมแซมระบบประปา',
          ผู้รับ: 'นายอำเภอพิบูลมังสาหาร',
          สถานะ: 'ดำเนินการแล้ว',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
      ],
      guideRows: [
        { คอลัมน์: 'เลขที่หนังสือส่ง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เลขที่หนังสือส่ง เช่น อบ 87303/101' },
        { คอลัมน์: 'ลงวันที่', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'รองรับ YYYY-MM-DD, DD/MM/YYYY, วันที่ไทย หรือ Date ใน Excel' },
        { คอลัมน์: 'เรื่อง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อเรื่องหนังสือส่ง' },
        { คอลัมน์: 'ผู้รับ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อหน่วยงานหรือผู้รับปลายทาง' },
        { คอลัมน์: 'สถานะ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ออกเอกสาร / อยู่ระหว่างดำเนินการ / ดำเนินการแล้ว (ค่าเริ่มต้น: ออกเอกสาร)' },
        { คอลัมน์: 'ผู้รับผิดชอบ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้รับผิดชอบ (ค่าเริ่มต้น: นิศาชล คงดี)' },
      ],
    },
    orders: {
      fileLabel: 'คำสั่ง',
      colWidths: [18, 14, 48, 16, 18],
      sampleRows: [
        {
          เลขที่คำสั่ง: `ที่ 12/${currentYear}`,
          ลงวันที่: isoSample1,
          เรื่อง: 'แต่งตั้งคณะกรรมการกำหนดราคากลางโครงการก่อสร้างถนน คสล.',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
        {
          เลขที่คำสั่ง: `ที่ 13/${currentYear}`,
          ลงวันที่: isoSample3,
          เรื่อง: 'แต่งตั้งผู้ควบคุมงานและคณะกรรมการตรวจรับพัสดุ',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
      ],
      guideRows: [
        { คอลัมน์: 'เลขที่คำสั่ง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: `เช่น ที่ 12/${currentYear}` },
        { คอลัมน์: 'ลงวันที่', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'รองรับ YYYY-MM-DD, DD/MM/YYYY, วันที่ไทย หรือ Date ใน Excel' },
        { คอลัมน์: 'เรื่อง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อเรื่องคำสั่ง' },
        { คอลัมน์: 'สถานะ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ค่าเริ่มต้น: ออกเอกสาร' },
        { คอลัมน์: 'ผู้รับผิดชอบ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้รับผิดชอบ (ค่าเริ่มต้น: นิศาชล คงดี)' },
      ],
    },
    memos: {
      fileLabel: 'บันทึกข้อความ',
      colWidths: [18, 22, 14, 34, 46, 16, 18],
      sampleRows: [
        {
          งาน: 'งานโยธา',
          เลขที่บันทึก: 'อบ 87303/10-07/01',
          ลงวันที่: isoSample2,
          เรียน: 'นายกองค์การบริหารส่วนตำบลไร่ใต้',
          เรื่อง: 'ขออนุมัติแต่งตั้งคณะกรรมการจัดทำขอบเขตของงาน (TOR)',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
        {
          งาน: 'งานไฟฟ้า',
          เลขที่บันทึก: 'อบ 87303/10-08/01',
          ลงวันที่: isoSample3,
          เรียน: 'นายกองค์การบริหารส่วนตำบลไร่ใต้',
          เรื่อง: 'ขออนุมัติจัดซื้อวัสดุไฟฟ้าเพื่อซ่อมแซมไฟฟ้าสาธารณะ',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
      ],
      guideRows: [
        { คอลัมน์: 'งาน', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เช่น งานโยธา, งานไฟฟ้า, งานประปา, งานธุรการ, งานสารบรรณ' },
        { คอลัมน์: 'เลขที่บันทึก', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เช่น อบ 87303/10-07/01' },
        { คอลัมน์: 'ลงวันที่', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'รองรับ YYYY-MM-DD, DD/MM/YYYY, วันที่ไทย หรือ Date ใน Excel' },
        { คอลัมน์: 'เรียน', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เช่น นายกองค์การบริหารส่วนตำบลไร่ใต้' },
        { คอลัมน์: 'เรื่อง', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อเรื่องบันทึกข้อความ' },
        { คอลัมน์: 'สถานะ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ค่าเริ่มต้น: ออกเอกสาร' },
        { คอลัมน์: 'ผู้รับผิดชอบ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้รับผิดชอบ (ค่าเริ่มต้น: นิศาชล คงดี)' },
      ],
    },
    vouchers: {
      fileLabel: 'ฎีกาเบิกจ่าย',
      colWidths: [14, 18, 20, 18, 28, 16, 44, 16, 18],
      sampleRows: [
        {
          วันที่จัดทำ: isoSample2,
          ผู้จัดทำ: 'นิศาชล คงดี',
          เลขที่ผู้เบิก: `ฎีกาที่ 1/${currentYear}`,
          ประเภทฎีกา: 'ค่าวัสดุก่อสร้าง',
          ผู้รับเงิน: 'หจก.ไร่ใต้การช่าง',
          จำนวนเงิน: 45000,
          ชื่อโครงการ: 'โครงการซ่อมแซมถนนลูกรังภายในตำบล',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
        {
          วันที่จัดทำ: isoSample3,
          ผู้จัดทำ: 'นิศาชล คงดี',
          เลขที่ผู้เบิก: `ฎีกาที่ 2/${currentYear}`,
          ประเภทฎีกา: 'ค่าจ้างเหมา',
          ผู้รับเงิน: 'ร้านพิบูลไฟฟ้าและวัสดุ',
          จำนวนเงิน: 28500.5,
          ชื่อโครงการ: 'โครงการซ่อมแซมระบบไฟฟ้าสาธารณะ หมู่ที่ 5',
          สถานะ: 'ออกเอกสาร',
          ผู้รับผิดชอบ: 'นิศาชล คงดี',
        },
      ],
      guideRows: [
        { คอลัมน์: 'วันที่จัดทำ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'รองรับ YYYY-MM-DD, DD/MM/YYYY, วันที่ไทย หรือ Date ใน Excel' },
        { คอลัมน์: 'ผู้จัดทำ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้จัดทำฎีกา' },
        { คอลัมน์: 'เลขที่ผู้เบิก', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: `เช่น ฎีกาที่ 1/${currentYear}` },
        { คอลัมน์: 'ประเภทฎีกา', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'เช่น ค่าวัสดุก่อสร้าง, ค่าจ้างเหมา, ค่าสาธารณูปโภค' },
        { คอลัมน์: 'ผู้รับเงิน', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อร้านค้า ห้างหุ้นส่วน หรือบุคคลผู้รับเงิน' },
        { คอลัมน์: 'จำนวนเงิน', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ตัวเลขจำนวนเงินขอเบิก (บาท) เช่น 45000 หรือ 28500.50' },
        { คอลัมน์: 'ชื่อโครงการ', ความจำเป็น: 'จำเป็น', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อโครงการหรือรายละเอียดการเบิกจ่าย' },
        { คอลัมน์: 'สถานะ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ออกเอกสาร / กำลังดำเนินการ / ดำเนินการแล้ว / เสร็จสิ้น (ค่าเริ่มต้น: ออกเอกสาร)' },
        { คอลัมน์: 'ผู้รับผิดชอบ', ความจำเป็น: 'ไม่บังคับ', คำอธิบายและรูปแบบที่รองรับ: 'ชื่อผู้รับผิดชอบ (ค่าเริ่มต้น: นิศาชล คงดี)' },
      ],
    },
  };

  const spec = templates[type];
  if (!spec) return false;

  const workbook = XLSX.utils.book_new();
  const dataSheet = XLSX.utils.json_to_sheet(spec.sampleRows);
  dataSheet['!cols'] = spec.colWidths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, dataSheet, 'ข้อมูลนำเข้า');

  const guideRowsWithNote = [
    ...spec.guideRows,
    {
      คอลัมน์: 'หมายเหตุสำคัญ',
      ความจำเป็น: '-',
      คำอธิบายและรูปแบบที่รองรับ:
        'ระบบจะอ่านข้อมูลจากชีตแรก ("ข้อมูลนำเข้า") เท่านั้น กรุณาลบหรือแก้ไขทับแถวตัวอย่าง 2 แถวแรกก่อนอัปโหลดนำเข้าจริง และห้ามเปลี่ยนชื่อหัวคอลัมน์แถวที่ 1',
    },
  ];
  const guideSheet = XLSX.utils.json_to_sheet(guideRowsWithNote);
  guideSheet['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 76 }];
  XLSX.utils.book_append_sheet(workbook, guideSheet, 'คำแนะนำการกรอก');

  const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `แบบฟอร์มนำเข้า_${spec.fileLabel}_${currentYear}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function exportRegisterCSV(docs: SarabanDoc[], type: DocType): boolean {
  const columnsByType: Record<string, [string, (d: SarabanDoc) => unknown][]> = {
    incoming: [
      ['เลขรับกองช่าง', (d) => d.regNo],
      ['เลขรับส่วนกลาง', (d) => d.centralRegNo],
      ['วันที่ลงรับ', (d) => formatThaiDate(d.receiveDate)],
      ['เลขที่หนังสือ', (d) => d.docNumber],
      ['ลงวันที่', (d) => formatThaiDate(d.docDate)],
      ['เรื่อง', (d) => d.subject],
      ['ผู้ส่ง', (d) => d.sender],
      ['ความเร่งด่วน', (d) => d.urgency],
      ['สถานะ', (d) => d.status],
    ],
    outgoing: [
      ['เลขที่หนังสือส่ง', (d) => d.docNumber],
      ['ลงวันที่', (d) => formatThaiDate(d.docDate)],
      ['เรื่อง', (d) => d.subject],
      ['ผู้รับ', (d) => d.sender],
      ['สถานะ', (d) => d.status],
    ],
    orders: [
      ['เลขที่คำสั่ง', (d) => d.docNumber],
      ['ลงวันที่', (d) => formatThaiDate(d.docDate)],
      ['เรื่อง', (d) => d.subject],
      ['สถานะ', (d) => d.status],
    ],
    memos: [
      ['งาน', (d) => d.memoWork],
      ['เลขที่บันทึก', (d) => d.docNumber],
      ['ลงวันที่', (d) => formatThaiDate(d.docDate)],
      ['เรียน', (d) => d.sender],
      ['เรื่อง', (d) => d.subject],
      ['สถานะ', (d) => d.status],
    ],
    vouchers: [
      ['วันที่จัดทำ', (d) => formatThaiDate(d.voucherDate)],
      ['ผู้จัดทำ', (d) => d.voucherMaker],
      ['เลขที่ผู้เบิก', (d) => d.voucherNo],
      ['ประเภทฎีกา', (d) => d.voucherCategory],
      ['ผู้รับเงิน', (d) => d.voucherPayee],
      ['จำนวนเงิน', (d) => d.voucherAmount],
      ['ชื่อโครงการ', (d) => d.voucherProject],
    ],
  };

  const columns = columnsByType[type];
  const filtered = docs.filter((d) => d.type === type);
  if (!columns || filtered.length === 0) return false;

  const escapeCSV = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = [
    columns.map(([heading]) => escapeCSV(heading)).join(','),
    ...filtered.map((record) => columns.map(([, getter]) => escapeCSV(getter(record))).join(',')),
  ];
  const csvContent = '\uFEFF' + rows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `saraban_${type}_${getTodayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
