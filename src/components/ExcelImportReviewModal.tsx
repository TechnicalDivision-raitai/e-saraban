import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DOC_TYPE_META } from '../types/saraban';
import type {
  ExcelImportPreviewResult,
  ExcelImportPreviewRow,
  ExcelImportResolution,
} from '../utils/sarabanUtils';
import { formatThaiDate } from '../utils/sarabanUtils';
import { DocTypeBadge } from './StatusBadges';

interface ExcelImportReviewModalProps {
  preview: ExcelImportPreviewResult | null;
  nextIncomingRegNo: number;
  isSubmitting: boolean;
  submitProgressLabel?: string;
  onClose: () => void;
  onConfirmImport: (reviewedRows: ExcelImportPreviewRow[]) => Promise<void>;
}

type ReviewFilterTab = 'all' | 'ready' | 'duplicate' | 'update' | 'warning';

export function ExcelImportReviewModal({
  preview,
  nextIncomingRegNo,
  isSubmitting,
  submitProgressLabel,
  onClose,
  onConfirmImport,
}: ExcelImportReviewModalProps) {
  const [rows, setRows] = useState<ExcelImportPreviewRow[]>([]);
  const [filterTab, setFilterTab] = useState<ReviewFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (preview) {
      setRows(preview.rows);
      setFilterTab('all');
      setSearchQuery('');
    } else {
      setRows([]);
    }
  }, [preview]);

  const counts = useMemo(() => {
    let uniqueCount = 0;
    let insertCount = 0;
    let updateCount = 0;
    let duplicateSystemCount = 0;
    let duplicateSystemChangedCount = 0;
    let duplicateFileCount = 0;
    let warningCount = 0;

    rows.forEach((row) => {
      if (row.duplicateStatus === 'unique') {
        uniqueCount += 1;
        if (row.resolution === 'import') insertCount += 1;
      } else if (row.duplicateStatus === 'duplicate_in_system') {
        duplicateSystemCount += 1;
        if (row.fieldChanges.length > 0) duplicateSystemChangedCount += 1;
        if (row.resolution === 'update') updateCount += 1;
      } else {
        duplicateFileCount += 1;
      }
      if (row.warnings.length > 0) {
        warningCount += 1;
      }
    });

    const skippedCount = rows.length - insertCount - updateCount;

    return {
      total: rows.length,
      uniqueCount,
      insertCount,
      updateCount,
      skippedCount,
      duplicateTotal: duplicateSystemCount + duplicateFileCount,
      duplicateSystemCount,
      duplicateSystemChangedCount,
      duplicateFileCount,
      warningCount,
      totalActionCount: insertCount + updateCount,
    };
  }, [rows]);

  const projectedIncomingRegNoMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!preview || preview.importType !== 'incoming') return map;
    let cursor = Math.max(1, nextIncomingRegNo || 1);
    rows.forEach((row) => {
      if (row.duplicateStatus === 'unique' && row.resolution === 'import') {
        map.set(row.rowKey, cursor++);
      }
    });
    return map;
  }, [preview, rows, nextIncomingRegNo]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('th-TH');
    return rows.filter((row) => {
      if (filterTab === 'ready' && row.duplicateStatus !== 'unique') return false;
      if (filterTab === 'duplicate' && row.duplicateStatus === 'unique') return false;
      if (filterTab === 'update' && row.resolution !== 'update') return false;
      if (filterTab === 'warning' && row.warnings.length === 0) return false;

      if (!q) return true;
      const r = row.record;
      const haystack = [
        row.excelRowNumber,
        r.reg_no,
        r.central_reg_no,
        r.doc_number,
        r.subject,
        r.sender,
        r.memo_work,
        r.voucher_no,
        r.voucher_category,
        r.voucher_payee,
        r.voucher_project,
        r.voucher_maker,
        r.form_code,
        r.form_name,
        r.status,
        r.assignee,
        row.duplicateReason,
        row.matchedDocSummary,
        ...row.fieldChanges.map((c) => `${c.label} ${c.oldDisplay} ${c.newDisplay}`),
        ...row.warnings,
      ]
        .map((v) => String(v || '').toLocaleLowerCase('th-TH'))
        .join(' ');
      return haystack.includes(q);
    });
  }, [rows, filterTab, searchQuery]);

  if (!preview) return null;

  const meta = DOC_TYPE_META[preview.importType];
  const isFiscal = meta?.yearKind === 'fiscal';
  const showYearText =
    meta?.yearKind === 'none'
      ? 'ไม่แยกปี'
      : `${isFiscal ? 'ปีงบฯ' : 'ปี'} ${preview.yearStr}`;

  const setRowResolution = (rowKey: string, resolution: ExcelImportResolution) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        if (row.duplicateStatus === 'duplicate_in_file') return row;
        if (row.duplicateStatus === 'unique') {
          const nextRes: ExcelImportResolution = resolution === 'import' ? 'import' : 'skip';
          return { ...row, resolution: nextRes, selected: nextRes === 'import' };
        }
        if (resolution === 'update' && row.fieldChanges.length === 0) {
          return row;
        }
        const nextRes: ExcelImportResolution = resolution === 'update' ? 'update' : 'skip';
        return { ...row, resolution: nextRes, selected: false };
      })
    );
  };

  const handleBulkUnique = (shouldImport: boolean) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.duplicateStatus !== 'unique') return row;
        return {
          ...row,
          resolution: shouldImport ? 'import' : 'skip',
          selected: shouldImport,
        };
      })
    );
  };

  const handleBulkSystemDuplicates = (mode: 'update_changed' | 'skip_all') => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.duplicateStatus !== 'duplicate_in_system') return row;
        if (mode === 'update_changed') {
          const canUpdate = row.fieldChanges.length > 0;
          return {
            ...row,
            resolution: canUpdate ? 'update' : 'skip',
            selected: false,
          };
        }
        return {
          ...row,
          resolution: 'skip',
          selected: false,
        };
      })
    );
  };

  const getConfirmButtonLabel = () => {
    if (counts.insertCount > 0 && counts.updateCount > 0) {
      return `ยืนยันนำเข้า ${counts.insertCount} และอัปเดต ${counts.updateCount} รายการ`;
    }
    if (counts.updateCount > 0) {
      return `ยืนยันอัปเดตข้อมูล (${counts.updateCount} รายการ)`;
    }
    return `ยืนยันนำเข้าข้อมูล (${counts.insertCount} รายการ)`;
  };

  const renderTypeColumns = (row: ExcelImportPreviewRow) => {
    const rec = row.record;
    const type = preview.importType;

    if (type === 'incoming') {
      const projectedReg =
        row.duplicateStatus === 'duplicate_in_system' && row.matchedDoc?.regNo
          ? row.matchedDoc.regNo
          : projectedIncomingRegNoMap.get(row.rowKey);

      return (
        <>
          <td className="px-3 py-2.5 text-center whitespace-nowrap tabular-nums">
            {projectedReg !== undefined && projectedReg !== '-' ? (
              <span
                className={`font-bold ${
                  row.resolution === 'update' ? 'text-[#1D4ED8]' : 'text-[#242038]'
                }`}
              >
                {projectedReg}/{preview.yearStr}
              </span>
            ) : (
              <span className="text-slate-400">-</span>
            )}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {rec.central_reg_no || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.receive_date)}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
            {rec.doc_number || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.doc_date)}
          </td>
          <td className="px-3 py-2.5 min-w-[220px] max-w-[320px]">
            <div className="text-xs font-semibold text-[#242038] leading-snug">
              {rec.subject || '-'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ผู้ส่ง: {rec.sender || '-'} · ความเร็ว: {rec.urgency || 'ปกติ'}
            </div>
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.status || '-'}</div>
            <div className="text-[11px] text-slate-500">{rec.assignee || '-'}</div>
          </td>
        </>
      );
    }

    if (type === 'outgoing') {
      return (
        <>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
            {rec.doc_number || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.doc_date)}
          </td>
          <td className="px-3 py-2.5 min-w-[240px] max-w-[340px]">
            <div className="text-xs font-semibold text-[#242038] leading-snug">
              {rec.subject || '-'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ผู้รับ: {rec.sender || '-'}
            </div>
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.status || '-'}</div>
            <div className="text-[11px] text-slate-500">{rec.assignee || '-'}</div>
          </td>
        </>
      );
    }

    if (type === 'orders') {
      return (
        <>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
            {rec.doc_number || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.doc_date)}
          </td>
          <td className="px-3 py-2.5 min-w-[260px] max-w-[380px]">
            <div className="text-xs font-semibold text-[#242038] leading-snug">
              {rec.subject || '-'}
            </div>
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.status || '-'}</div>
            <div className="text-[11px] text-slate-500">{rec.assignee || '-'}</div>
          </td>
        </>
      );
    }

    if (type === 'memos') {
      return (
        <>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-medium text-[#4A4173]">
            {rec.memo_work || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
            {rec.doc_number || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.doc_date)}
          </td>
          <td className="px-3 py-2.5 min-w-[240px] max-w-[340px]">
            <div className="text-xs font-semibold text-[#242038] leading-snug">
              {rec.subject || '-'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              เรียน: {rec.sender || '-'}
            </div>
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.status || '-'}</div>
            <div className="text-[11px] text-slate-500">{rec.assignee || '-'}</div>
          </td>
        </>
      );
    }

    if (type === 'vouchers') {
      const amount = Number(rec.voucher_amount || 0);
      return (
        <>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatThaiDate(rec.voucher_date)}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
            {rec.voucher_no || '-'}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.voucher_category || '-'}</div>
            <div className="text-[11px] text-slate-500">ผู้จัดทำ: {rec.voucher_maker || '-'}</div>
          </td>
          <td className="px-3 py-2.5 min-w-[230px] max-w-[330px]">
            <div className="text-xs font-semibold text-[#242038] leading-snug">
              {rec.voucher_project || '-'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ผู้รับเงิน: {rec.voucher_payee || '-'}
            </div>
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-right text-xs font-bold text-[#242038] tabular-nums">
            {amount.toLocaleString('th-TH', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
            <div>{rec.status || '-'}</div>
            <div className="text-[11px] text-slate-500">{rec.assignee || '-'}</div>
          </td>
        </>
      );
    }

    return (
      <>
        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-700">
          {rec.memo_work || '-'}
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-[#242038] tabular-nums">
          {rec.form_code || '-'}
        </td>
        <td className="px-3 py-2.5 min-w-[240px] text-xs font-semibold text-[#242038]">
          {rec.form_name || '-'}
        </td>
      </>
    );
  };

  const renderTableHeaders = () => {
    const type = preview.importType;
    if (type === 'incoming') {
      return (
        <>
          <th className="px-3 py-2.5 text-center whitespace-nowrap">เลขรับ</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขรับส่วนกลาง</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">วันที่ลงรับ</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขที่หนังสือ</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">ลงวันที่</th>
          <th className="px-3 py-2.5 text-left">เรื่อง / ผู้ส่ง</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">สถานะ / ผู้รับผิดชอบ</th>
        </>
      );
    }
    if (type === 'outgoing') {
      return (
        <>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขที่หนังสือส่ง</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">ลงวันที่</th>
          <th className="px-3 py-2.5 text-left">เรื่อง / ผู้รับ</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">สถานะ / ผู้รับผิดชอบ</th>
        </>
      );
    }
    if (type === 'orders') {
      return (
        <>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขที่คำสั่ง</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">ลงวันที่</th>
          <th className="px-3 py-2.5 text-left">เรื่องคำสั่ง</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">สถานะ / ผู้รับผิดชอบ</th>
        </>
      );
    }
    if (type === 'memos') {
      return (
        <>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">งาน</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขที่บันทึก</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">ลงวันที่</th>
          <th className="px-3 py-2.5 text-left">เรื่อง / เรียน</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">สถานะ / ผู้รับผิดชอบ</th>
        </>
      );
    }
    if (type === 'vouchers') {
      return (
        <>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">วันที่จัดทำ</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">เลขที่ผู้เบิก</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">ประเภท / ผู้จัดทำ</th>
          <th className="px-3 py-2.5 text-left">ชื่อโครงการ / ผู้รับเงิน</th>
          <th className="px-3 py-2.5 text-right whitespace-nowrap">จำนวนเงิน (บาท)</th>
          <th className="px-3 py-2.5 text-left whitespace-nowrap">สถานะ / ผู้รับผิดชอบ</th>
        </>
      );
    }
    return (
      <>
        <th className="px-3 py-2.5 text-left whitespace-nowrap">งาน</th>
        <th className="px-3 py-2.5 text-left whitespace-nowrap">รหัสแบบฟอร์ม</th>
        <th className="px-3 py-2.5 text-left">ชื่อแบบฟอร์ม</th>
      </>
    );
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#2F2A44]/60 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-[#D8D3E8] shadow-2xl w-full max-w-6xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#FAF9FC] border-b border-[#E5E2F0] px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <FileSpreadsheet className="w-5 h-5 text-[#6B6293] shrink-0" />
              <h3 className="text-base sm:text-lg font-bold text-[#242038]">
                ตรวจสอบความถูกต้องก่อนนำเข้าข้อมูล Excel
              </h3>
              <DocTypeBadge type={preview.importType} />
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-600 flex-wrap">
              <span
                className="font-medium text-[#242038] truncate max-w-[360px]"
                title={preview.fileName}
              >
                ไฟล์: {preview.fileName}
              </span>
              <span aria-hidden="true">·</span>
              <span>หมวดหมู่: {meta?.label || preview.importType}</span>
              <span aria-hidden="true">·</span>
              <span>เป้าหมาย: {showYearText}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่างตรวจสอบการนำเข้า"
            className="w-9 h-9 rounded-xl border border-[#E2DFEE] bg-white hover:bg-[#F1EFF7] text-[#242038] flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#E5E2F0] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E5E2F0] shrink-0">
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500">รายการทั้งหมดในไฟล์</div>
            <div className="text-lg font-bold text-[#242038] tabular-nums mt-0.5">
              {counts.total} รายการ
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              <span>เพิ่มรายการใหม่ (ไม่ซ้ำ)</span>
            </div>
            <div className="text-lg font-bold text-[#15803D] tabular-nums mt-0.5">
              {counts.insertCount} / {counts.uniqueCount} รายการ
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>อัปเดตข้อมูลเดิม (จากซ้ำในระบบ)</span>
            </div>
            <div
              className={`text-lg font-bold tabular-nums mt-0.5 ${
                counts.updateCount > 0 ? 'text-[#1D4ED8]' : 'text-slate-700'
              }`}
            >
              {counts.updateCount} / {counts.duplicateSystemCount} รายการ
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626]" />
              <span>ข้ามซ้ำ / คำเตือนข้อมูล</span>
            </div>
            <div className="text-sm font-bold text-[#242038] tabular-nums mt-1">
              <span className={counts.skippedCount > 0 ? 'text-[#DC2626]' : 'text-slate-700'}>
                ข้าม {counts.skippedCount}
              </span>
              <span className="text-slate-400 mx-1.5">·</span>
              <span className={counts.warningCount > 0 ? 'text-[#B45309]' : 'text-slate-600'}>
                คำเตือน {counts.warningCount}
              </span>
            </div>
          </div>
        </div>

        {/* Duplicate Policy & Update Notice Banner */}
        {counts.duplicateTotal > 0 && (
          <div className="px-5 py-2.5 bg-[#FFFBEB] border-b border-[#FDE68A] text-xs text-[#78350F] flex items-start gap-2 shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">ตรวจพบข้อมูลซ้ำ {counts.duplicateTotal} รายการ:</strong>{' '}
              โดยค่าเริ่มต้นระบบจะ <strong>ข้าม</strong> เพื่อป้องกันข้อมูลซ้ำ แต่สำหรับรายการที่พบในระบบแล้ว ({counts.duplicateSystemCount} รายการ · เปลี่ยนแปลงข้อมูล {counts.duplicateSystemChangedCount} รายการ) คุณสามารถกดเลือก{' '}
              <strong>อัปเดต</strong> เพื่อแก้ไขทับเฉพาะช่องที่มีข้อมูลเปลี่ยนแปลงได้ (ไฟล์แนบและประวัติรับทราบเดิมจะถูกคงไว้)
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="px-5 py-3 bg-[#FAF9FC] border-b border-[#E5E2F0] flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#ECEAF4] rounded-xl overflow-x-auto">
            {(
              [
                { id: 'all', label: `ทั้งหมด (${counts.total})` },
                { id: 'ready', label: `รายการใหม่ (${counts.uniqueCount})` },
                { id: 'duplicate', label: `ซ้ำในระบบ/ไฟล์ (${counts.duplicateTotal})` },
                { id: 'update', label: `เลือกอัปเดต (${counts.updateCount})` },
                { id: 'warning', label: `มีคำเตือน (${counts.warningCount})` },
              ] as { id: ReviewFilterTab; label: string }[]
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    active
                      ? 'bg-white text-[#242038] shadow-sm'
                      : 'text-slate-600 hover:text-[#242038]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-[#6B6293] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาในตัวอย่าง..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#DCD8EB] bg-white text-xs text-[#242038] focus:outline-none focus:border-[#6B6293]"
              />
            </div>

            {counts.uniqueCount > 0 && (
              <>
                <button
                  type="button"
                  disabled={isSubmitting || counts.insertCount === counts.uniqueCount}
                  onClick={() => handleBulkUnique(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#C9C4DC] bg-white hover:bg-[#F1EFF7] text-xs font-semibold text-[#242038] whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  เพิ่มใหม่ทั้งหมด
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || counts.insertCount === 0}
                  onClick={() => handleBulkUnique(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2DFEE] bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  ล้างเพิ่มใหม่
                </button>
              </>
            )}

            {counts.duplicateSystemChangedCount > 0 && (
              <button
                type="button"
                disabled={
                  isSubmitting || counts.updateCount === counts.duplicateSystemChangedCount
                }
                onClick={() => handleBulkSystemDuplicates('update_changed')}
                className="px-2.5 py-1.5 rounded-lg border border-[#93C5FD] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-xs font-semibold text-[#1E40AF] whitespace-nowrap shrink-0 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>อัปเดตเฉพาะที่เปลี่ยน ({counts.duplicateSystemChangedCount})</span>
              </button>
            )}

            {counts.updateCount > 0 && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleBulkSystemDuplicates('skip_all')}
                className="px-2.5 py-1.5 rounded-lg border border-[#FCA5A5] bg-white hover:bg-[#FEF2F2] text-xs font-semibold text-[#991B1B] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                ข้ามซ้ำทั้งหมด
              </button>
            )}
          </div>
        </div>

        {/* Review Table */}
        <div className="flex-1 min-h-0 overflow-auto bg-white saraban-scroll">
          {filteredRows.length === 0 ? (
            <div className="py-14 px-6 text-center text-sm text-slate-500">
              ไม่พบรายการตามตัวกรองที่เลือก
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F4F2FA] border-b border-[#E5E2F0] text-xs font-bold text-[#3F3668]">
                <tr>
                  <th className="px-3 py-2.5 text-center whitespace-nowrap">การดำเนินการ</th>
                  <th className="px-3 py-2.5 text-center whitespace-nowrap w-14">แถว</th>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">ผลการตรวจสอบ / เปรียบเทียบ</th>
                  {renderTableHeaders()}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAF4] text-xs">
                {filteredRows.map((row) => {
                  const isSystemDup = row.duplicateStatus === 'duplicate_in_system';
                  const isFileDup = row.duplicateStatus === 'duplicate_in_file';
                  const isUpdating = isSystemDup && row.resolution === 'update';
                  const hasChanges = row.fieldChanges.length > 0;
                  const hasWarnings = row.warnings.length > 0;

                  const rowBgClass = isFileDup
                    ? 'bg-[#FEF2F2]/70 text-slate-600'
                    : isUpdating
                      ? 'bg-[#EFF6FF]/65 hover:bg-[#EFF6FF]'
                      : isSystemDup
                        ? 'bg-[#FEF2F2]/45 text-slate-600'
                        : row.resolution === 'import'
                          ? 'bg-white hover:bg-[#FAF9FC]'
                          : 'bg-slate-50/70 text-slate-500';

                  return (
                    <tr key={row.rowKey} className={rowBgClass}>
                      <td className="px-3 py-2.5 text-center align-top whitespace-nowrap">
                        {isFileDup ? (
                          <span
                            title="ซ้ำกันเองภายในไฟล์ Excel จึงไม่สามารถนำเข้าหรืออัปเดตได้"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FEE2E2] text-[#991B1B] text-[11px] font-semibold"
                          >
                            <Ban className="w-3 h-3" />
                            <span>ซ้ำในไฟล์</span>
                          </span>
                        ) : isSystemDup ? (
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#ECEAF4] border border-[#D8D3E8]">
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => setRowResolution(row.rowKey, 'skip')}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                row.resolution === 'skip'
                                  ? 'bg-white text-[#991B1B] shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              ข้าม
                            </button>
                            <button
                              type="button"
                              disabled={isSubmitting || !hasChanges}
                              title={
                                hasChanges
                                  ? 'อัปเดตข้อมูลที่เปลี่ยนแปลงทับรายการเดิมในระบบ'
                                  : 'ข้อมูลในไฟล์ตรงกับรายการเดิมทุกช่องแล้ว'
                              }
                              onClick={() => setRowResolution(row.rowKey, 'update')}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                row.resolution === 'update'
                                  ? 'bg-[#2563EB] text-white shadow-sm'
                                  : 'text-slate-700 hover:text-[#1D4ED8]'
                              }`}
                            >
                              อัปเดต
                            </button>
                          </div>
                        ) : (
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.resolution === 'import'}
                              disabled={isSubmitting}
                              onChange={(e) =>
                                setRowResolution(
                                  row.rowKey,
                                  e.target.checked ? 'import' : 'skip'
                                )
                              }
                              aria-label={`เลือกแถวที่ ${row.excelRowNumber}`}
                              className="w-4 h-4 accent-[#6B6293] rounded cursor-pointer"
                            />
                            <span className="text-[11px] font-semibold text-[#242038]">
                              {row.resolution === 'import' ? 'เพิ่มใหม่' : 'ข้าม'}
                            </span>
                          </label>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-center align-top font-semibold text-slate-600 tabular-nums">
                        #{row.excelRowNumber}
                      </td>

                      <td className="px-3 py-2.5 align-top min-w-[230px] max-w-[300px]">
                        {isFileDup ? (
                          <div className="space-y-1">
                            <div className="inline-flex items-center gap-1 font-bold text-[#DC2626]">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              <span>ซ้ำกันเองในไฟล์ (ถูกข้าม)</span>
                            </div>
                            {row.duplicateReason && (
                              <div className="text-[11px] text-[#991B1B] leading-snug">
                                {row.duplicateReason}
                              </div>
                            )}
                            {row.matchedDocSummary && (
                              <div className="text-[11px] text-slate-600 leading-snug">
                                ตรงกับ: {row.matchedDocSummary}
                              </div>
                            )}
                          </div>
                        ) : isSystemDup ? (
                          <div className="space-y-1.5">
                            <div
                              className={`inline-flex items-center gap-1 font-bold ${
                                isUpdating ? 'text-[#1D4ED8]' : 'text-[#DC2626]'
                              }`}
                            >
                              {isUpdating ? (
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {isUpdating
                                  ? 'จะอัปเดตทับรายการเดิม'
                                  : 'ซ้ำกับข้อมูลในระบบ (ข้าม)'}
                              </span>
                            </div>

                            {row.duplicateReason && (
                              <div className="text-[11px] text-slate-700 leading-snug">
                                {row.duplicateReason}
                              </div>
                            )}

                            {row.matchedDocSummary && (
                              <div className="text-[11px] text-slate-500 leading-snug">
                                รายการเดิม: {row.matchedDocSummary}
                              </div>
                            )}

                            {hasChanges ? (
                              <div className="pt-1 border-t border-[#E5E2F0] space-y-1">
                                <div className="text-[11px] font-semibold text-[#1E40AF]">
                                  จุดที่เปลี่ยนแปลง ({row.fieldChanges.length} ช่อง):
                                </div>
                                {row.fieldChanges.map((change) => (
                                  <div
                                    key={change.field}
                                    className="text-[11px] leading-snug text-slate-700 flex flex-wrap items-center gap-1"
                                  >
                                    <span className="font-semibold text-slate-800">
                                      {change.label}:
                                    </span>
                                    <span className="line-through text-slate-400 tabular-nums">
                                      {change.oldDisplay}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-[#2563EB] shrink-0" />
                                    <span className="font-bold text-[#1D4ED8] tabular-nums">
                                      {change.newDisplay}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500 italic">
                                ข้อมูลตรงกับรายการเดิมทุกช่อง (ไม่มีข้อมูลใหม่ให้อัปเดต)
                              </div>
                            )}
                          </div>
                        ) : row.resolution === 'import' ? (
                          <div className="space-y-1">
                            <div className="inline-flex items-center gap-1 font-bold text-[#15803D]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>พร้อมเพิ่มรายการใหม่</span>
                            </div>
                            {hasWarnings && (
                              <div className="space-y-0.5">
                                {row.warnings.map((w, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-start gap-1 text-[11px] text-[#B45309] leading-snug"
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                    <span>{w}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-slate-500 font-semibold">ไม่นำเข้า (ข้ามโดยผู้ใช้)</div>
                            {hasWarnings && (
                              <div className="text-[11px] text-[#B45309] leading-snug">
                                {row.warnings.join(' · ')}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {renderTypeColumns(row)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#FAF9FC] border-t border-[#E5E2F0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            {submitProgressLabel ? (
              <span className="font-semibold text-[#1D4ED8]">{submitProgressLabel}</span>
            ) : (
              <span>
                เพิ่มใหม่ {counts.insertCount} รายการ · อัปเดตทับรายการเดิม {counts.updateCount} รายการ · ข้าม {counts.skippedCount} รายการ
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#C9C4DC] bg-white hover:bg-[#F5F4F9] text-[#242038] text-sm font-medium whitespace-nowrap disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={isSubmitting || counts.totalActionCount === 0}
              onClick={() => onConfirmImport(rows)}
              className="px-5 py-2 rounded-xl bg-[#6B6293] hover:bg-[#574F7D] border border-[#524A75] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{submitProgressLabel || 'กำลังบันทึกข้อมูล...'}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="tabular-nums">{getConfirmButtonLabel()}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
