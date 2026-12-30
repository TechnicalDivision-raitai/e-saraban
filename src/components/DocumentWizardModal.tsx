import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Link2,
  Loader2,
  Paperclip,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DocAttachment, DocStatus, DocType, SarabanDoc, UrgencyLevel } from '../types/saraban';
import {
  DOC_TYPE_META,
  URGENCY_LEVELS,
  WORKFLOW_STATUSES,
} from '../types/saraban';
import type { DocNumberDuplicateCheck } from '../utils/sarabanUtils';
import {
  findDuplicateDocumentsByNumber,
  formatFileSizeLabel,
  formatThaiDate,
  getAvailableYears,
  getCurrentYearForType,
  getDocAttachments,
  getNextMemoDocNumber,
  getNextRegNoForYear,
  getTodayISO,
  getUniqueNormalizedSuggestions,
  mergeDocAttachments,
  normalizeDateToISO,
  normalizeWhitespace,
  resolveManualAttachmentName,
  validateAttachmentUrl,
} from '../utils/sarabanUtils';
import type {
  ProcurementDocCategory,
  ProcurementSyncSelection,
  SarabanProcurementSyncRecord,
} from '../services/procurementSyncApi';
import { validateProcurementSyncSelection } from '../services/procurementSyncApi';
import type {
  ProjectDocCategory,
  ProjectSyncSelection,
  SarabanProjectSyncRecord,
} from '../services/projectSyncApi';
import { validateProjectSyncSelection } from '../services/projectSyncApi';
import { ProcurementSyncPanel } from './ProcurementSyncPanel';
import { ProjectSyncPanel } from './ProjectSyncPanel';
import { SmartAutocompleteInput } from './SmartAutocompleteInput';

export interface DocumentFormPayload {
  editId: string | number | null;
  type: DocType;
  yearStr: string;
  centralRegNo: string;
  receiveDate: string;
  sender: string;
  urgency: UrgencyLevel | string;
  docNumber: string;
  docDate: string;
  subject: string;
  status: DocStatus | string;
  assignee: string;
  dueDate: string;
  memoWork: string;
  formCode: string;
  formName: string;
  voucherDate: string;
  voucherMaker: string;
  voucherNo: string;
  voucherCategory: string;
  voucherPayee: string;
  voucherAmount: number;
  voucherProject: string;
  keptExistingAttachments: DocAttachment[];
  selectedFiles: File[];
  manualAttachments: DocAttachment[];
  trashRemovedDriveFiles: boolean;
  projectSync?: ProjectSyncSelection | null;
  procurementSync?: ProcurementSyncSelection | null;
}

interface DocumentWizardModalProps {
  isOpen: boolean;
  editingDoc: SarabanDoc | null;
  documents: SarabanDoc[];
  projectSyncMap?: Record<string, SarabanProjectSyncRecord>;
  procurementSyncMap?: Record<string, SarabanProcurementSyncRecord>;
  isSubmitting: boolean;
  uploadPhaseLabel: string;
  isDeletingProjectQueue?: boolean;
  isRefreshingQueueStatus?: boolean;
  isDeletingProcurementQueue?: boolean;
  isRefreshingProcurementQueueStatus?: boolean;
  onClose: () => void;
  onSubmit: (payload: DocumentFormPayload) => Promise<void>;
  onDeleteProjectQueue?: (record: SarabanProjectSyncRecord) => Promise<void>;
  onRefreshQueueStatus?: (options?: { silent?: boolean }) => Promise<void>;
  onDeleteProcurementQueue?: (record: SarabanProcurementSyncRecord) => Promise<void>;
  onRefreshProcurementQueueStatus?: (options?: { silent?: boolean }) => Promise<void>;
}

const DOC_TYPES_ORDER: DocType[] = [
  'incoming',
  'outgoing',
  'orders',
  'memos',
  'vouchers',
  'forms',
];

export function DocumentWizardModal({
  isOpen,
  editingDoc,
  documents,
  projectSyncMap = {},
  procurementSyncMap = {},
  isSubmitting,
  uploadPhaseLabel,
  isDeletingProjectQueue = false,
  isRefreshingQueueStatus = false,
  isDeletingProcurementQueue = false,
  isRefreshingProcurementQueueStatus = false,
  onClose,
  onSubmit,
  onDeleteProjectQueue,
  onRefreshQueueStatus,
  onDeleteProcurementQueue,
  onRefreshProcurementQueueStatus,
}: DocumentWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState('');

  const [docType, setDocType] = useState<DocType>('incoming');
  const [yearStr, setYearStr] = useState(() => getCurrentYearForType('incoming'));
  const [centralRegNo, setCentralRegNo] = useState('');
  const [receiveDate, setReceiveDate] = useState('');
  const [sender, setSender] = useState('');
  const [urgency, setUrgency] = useState<string>('ปกติ');
  const [docNumber, setDocNumber] = useState('');
  const [docDate, setDocDate] = useState('');
  const [isDocDateManual, setIsDocDateManual] = useState(false);
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState<string>('ลงรับแล้ว');
  const [assignee, setAssignee] = useState('นิศาชล คงดี');
  const [dueDate, setDueDate] = useState('');
  const [memoWork, setMemoWork] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [voucherDate, setVoucherDate] = useState('');
  const [voucherMaker, setVoucherMaker] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [voucherCategory, setVoucherCategory] = useState('');
  const [voucherPayee, setVoucherPayee] = useState('');
  const [voucherAmount, setVoucherAmount] = useState('');
  const [voucherProject, setVoucherProject] = useState('');

  const [attachmentMode, setAttachmentMode] = useState<'upload' | 'url'>('upload');
  const [keptExistingAttachments, setKeptExistingAttachments] = useState<DocAttachment[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [manualAttachments, setManualAttachments] = useState<DocAttachment[]>([]);
  const [manualFileUrl, setManualFileUrl] = useState('');
  const [manualFileName, setManualFileName] = useState('');
  const [trashRemovedDriveFiles, setTrashRemovedDriveFiles] = useState(true);

  const createDefaultProjectSync = (
    targetType: DocType,
    voucherAmt = ''
  ): ProjectSyncSelection => {
    const defaultCategory: ProjectDocCategory =
      targetType === 'vouchers'
        ? 'disbursement'
        : targetType === 'orders'
        ? 'tor_order'
        : 'other';
    return {
      enabled: false,
      fiscalYearFilter: 'all',
      project: null,
      docCategory: defaultCategory,
      fields: {
        installment: '1',
        result: 'pass',
        status: 'pending',
        remunerationType: 'inspection',
        ...(voucherAmt ? { amount: voucherAmt } : {}),
      },
    };
  };

  const [projectSync, setProjectSync] = useState<ProjectSyncSelection>(() =>
    createDefaultProjectSync('incoming')
  );

  const createDefaultProcurementSync = (
    targetType: DocType,
    voucherAmt = '',
    voucherNoStr = '',
    orderNoStr = '',
    orderDateStr = '',
    docDateStr = '',
    assigneeStr = ''
  ): ProcurementSyncSelection => {
    const defaultCategory: ProcurementDocCategory =
      targetType === 'vouchers'
        ? 'disbursement'
        : targetType === 'orders'
        ? 'tor_order'
        : 'general_approval';
    const cleanVoucherNo = voucherNoStr && voucherNoStr !== '-' ? voucherNoStr : '';
    const cleanOrderNo =
      targetType === 'orders' && orderNoStr && orderNoStr !== '-' ? orderNoStr : '';
    const cleanOrderDate =
      targetType === 'orders' && orderDateStr && orderDateStr !== '-'
        ? normalizeDateToISO(orderDateStr)
        : '';
    const cleanApprovalDate =
      docDateStr && docDateStr !== '-' ? normalizeDateToISO(docDateStr) : '';
    const cleanAssignee =
      assigneeStr && assigneeStr !== '-' ? normalizeWhitespace(assigneeStr) : '';

    return {
      enabled: false,
      fiscalYearFilter: 'all',
      procurement: null,
      docCategory: defaultCategory,
      fields: {
        ...(cleanApprovalDate ? { approvalDate: cleanApprovalDate } : {}),
        ...(cleanAssignee ? { responsibleName: cleanAssignee } : {}),
        ...(cleanOrderNo ? { orderNo: cleanOrderNo } : {}),
        ...(cleanOrderDate ? { orderDate: cleanOrderDate } : {}),
        ...(targetType === 'orders' && cleanAssignee ? { assigneeName: cleanAssignee } : {}),
        ...(voucherAmt && Number(voucherAmt) > 0 ? { amount: voucherAmt } : {}),
        ...(cleanVoucherNo ? { voucherNo: cleanVoucherNo } : {}),
      },
    };
  };

  const [procurementSync, setProcurementSync] = useState<ProcurementSyncSelection>(() =>
    createDefaultProcurementSync('incoming')
  );

  useEffect(() => {
    if (!isOpen) return;
    setStepError('');
    setAttachmentMode('upload');
    setKeptExistingAttachments(editingDoc ? getDocAttachments(editingDoc) : []);
    setSelectedFiles([]);
    setManualAttachments([]);
    setManualFileUrl('');
    setManualFileName('');
    setTrashRemovedDriveFiles(true);

    if (editingDoc) {
      const toText = (val: unknown, fallback = ''): string => {
        if (val === undefined || val === null) return fallback;
        const text = String(val);
        return text === '' ? fallback : text;
      };
      const t = (editingDoc.type as DocType) || 'incoming';
      const rawCentralRegNo = toText(editingDoc.centralRegNo);
      const rawReceiveDate = toText(editingDoc.receiveDate);
      setStep(2);
      setDocType(t);
      setYearStr(toText(editingDoc.yearStr, getCurrentYearForType(t)));
      setCentralRegNo(rawCentralRegNo.trim() === '-' ? '' : rawCentralRegNo);
      setReceiveDate(rawReceiveDate.trim() === '-' ? '' : rawReceiveDate);
      setSender(toText(editingDoc.sender));
      setUrgency(toText(editingDoc.urgency, 'ปกติ'));
      setDocNumber(toText(editingDoc.docNumber));
      setDocDate(toText(editingDoc.docDate));
      setIsDocDateManual(Boolean(editingDoc.docDate));
      setSubject(toText(editingDoc.subject));
      setStatus(toText(editingDoc.status, 'ลงรับแล้ว'));
      setAssignee(toText(editingDoc.assignee, 'นิศาชล คงดี'));
      setDueDate(toText(editingDoc.dueDate));
      setMemoWork(toText(editingDoc.memoWork));
      setFormCode(toText(editingDoc.formCode));
      setFormName(toText(editingDoc.formName));
      setVoucherDate(toText(editingDoc.voucherDate));
      setVoucherMaker(toText(editingDoc.voucherMaker));
      setVoucherNo(toText(editingDoc.voucherNo));
      setVoucherCategory(toText(editingDoc.voucherCategory));
      setVoucherPayee(toText(editingDoc.voucherPayee));
      setVoucherAmount(editingDoc.voucherAmount ? String(editingDoc.voucherAmount) : '');
      setVoucherProject(toText(editingDoc.voucherProject));
      const existingRecord = projectSyncMap[String(editingDoc.id)];
      const baseSync = createDefaultProjectSync(
        t,
        editingDoc.voucherAmount ? String(editingDoc.voucherAmount) : ''
      );
      if (existingRecord) {
        baseSync.docCategory = existingRecord.docCategory;
        baseSync.fiscalYearFilter = String(existingRecord.fiscalYear || 'all');
        baseSync.project = {
          id: existingRecord.projectId,
          projectCode: existingRecord.projectCode,
          fiscalYear: existingRecord.fiscalYear,
          name: existingRecord.projectName,
          status: '',
          contractNo: '',
        };
      }
      setProjectSync(baseSync);

      const existingProcRecord = procurementSyncMap[String(editingDoc.id)];
      const baseProcSync = createDefaultProcurementSync(
        t,
        editingDoc.voucherAmount ? String(editingDoc.voucherAmount) : '',
        editingDoc.voucherNo || '',
        editingDoc.docNumber || '',
        editingDoc.docDate || '',
        editingDoc.docDate || editingDoc.receiveDate || '',
        editingDoc.assignee || ''
      );
      if (existingProcRecord) {
        baseProcSync.docCategory =
          existingProcRecord.docCategory === 'ref_price'
            ? 'tor_approval'
            : existingProcRecord.docCategory;
        baseProcSync.fiscalYearFilter =
          existingProcRecord.fiscalYear && existingProcRecord.fiscalYear > 0
            ? String(existingProcRecord.fiscalYear)
            : 'all';
        baseProcSync.procurement = {
          id: existingProcRecord.procurementId,
          projectCode: existingProcRecord.projectCode,
          fiscalYear: existingProcRecord.fiscalYear,
          name: existingProcRecord.procurementName,
          status: '',
          statusLabel: '',
          method: '',
          budget: 0,
        };
      }
      setProcurementSync(baseProcSync);
    } else {
      const todayISO = getTodayISO();
      setStep(1);
      setDocType('incoming');
      setYearStr(getCurrentYearForType('incoming'));
      setCentralRegNo('');
      setReceiveDate(todayISO);
      setSender('');
      setUrgency('ปกติ');
      setDocNumber('');
      setDocDate(todayISO);
      setIsDocDateManual(false);
      setSubject('');
      setStatus('ลงรับแล้ว');
      setAssignee('นิศาชล คงดี');
      setDueDate('');
      setMemoWork('');
      setFormCode('');
      setFormName('');
      setVoucherDate('');
      setVoucherMaker('');
      setVoucherNo('');
      setVoucherCategory('');
      setVoucherPayee('');
      setVoucherAmount('');
      setVoucherProject('');
      setProjectSync(createDefaultProjectSync('incoming'));
      setProcurementSync(
        createDefaultProcurementSync('incoming', '', '', '', '', todayISO, 'นิศาชล คงดี')
      );
    }
  }, [isOpen, editingDoc]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentYearForDocType = getCurrentYearForType(docType);

  const yearOptions = useMemo(() => {
    const list = getAvailableYears(documents, true, currentYearForDocType);
    if (yearStr && !list.includes(yearStr)) {
      return [yearStr, ...list];
    }
    return list;
  }, [documents, currentYearForDocType, yearStr]);

  const suggestions = useMemo(() => {
    const subjectDocTypes = new Set<string>(['incoming', 'outgoing', 'orders', 'memos']);
    const buildSubjectSuggestions = (targetType: DocType) => {
      const sameType = getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === targetType).map((d) => d.subject)
      );
      const sameKeys = new Set(sameType.map((s) => s.toLocaleLowerCase('th-TH')));
      const otherTypes = getUniqueNormalizedSuggestions(
        documents
          .filter((d) => subjectDocTypes.has(d.type) && d.type !== targetType)
          .map((d) => d.subject)
      ).filter((s) => !sameKeys.has(s.toLocaleLowerCase('th-TH')));
      return [...sameType, ...otherTypes];
    };

    return {
      incomingSenders: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'incoming').map((d) => d.sender)
      ),
      outgoingRecipients: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'outgoing').map((d) => d.sender)
      ),
      incomingSubjects: buildSubjectSuggestions('incoming'),
      outgoingSubjects: buildSubjectSuggestions('outgoing'),
      orderSubjects: buildSubjectSuggestions('orders'),
      memoSubjects: buildSubjectSuggestions('memos'),
      memoWorks: getUniqueNormalizedSuggestions([
        'งานธุรการ',
        'งานโยธา',
        'งานประปา',
        'งานไฟฟ้า',
        'งานผังเมือง',
        'งานสาธารณูปโภค',
        'งานสารบรรณ',
        ...documents
          .filter((d) => d.type === 'memos' || d.type === 'forms')
          .map((d) => d.memoWork),
      ]),
      memoAddressees: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'memos').map((d) => d.sender)
      ),
      voucherMakers: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'vouchers').map((d) => d.voucherMaker)
      ),
      voucherCategories: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'vouchers').map((d) => d.voucherCategory)
      ),
      voucherPayees: getUniqueNormalizedSuggestions(
        documents.filter((d) => d.type === 'vouchers').map((d) => d.voucherPayee)
      ),
      assignees: getUniqueNormalizedSuggestions([
        'นิศาชล คงดี',
        ...documents.map((d) => d.assignee),
      ]),
    };
  }, [documents]);

  const previewRegNo = useMemo(() => {
    if (docType !== 'incoming') return '-';
    if (editingDoc) return `${editingDoc.regNo} - ${yearStr}`;
    const next = getNextRegNoForYear(documents, 'incoming', yearStr);
    return `${next} - ${yearStr}`;
  }, [docType, editingDoc, documents, yearStr]);

  const autoMemoDocNumber = useMemo(() => {
    if (docType !== 'memos') return '';
    const effectiveDate = docDate || getTodayISO();
    if (
      editingDoc &&
      editingDoc.type === 'memos' &&
      normalizeDateToISO(effectiveDate) === normalizeDateToISO(editingDoc.docDate) &&
      /^อบ\s*87303\/\d{2}-\d{2}\/\d+$/.test(String(editingDoc.docNumber || '').trim())
    ) {
      return String(editingDoc.docNumber).trim();
    }
    return getNextMemoDocNumber(documents, effectiveDate, editingDoc?.id);
  }, [docType, docDate, documents, editingDoc]);

  useEffect(() => {
    if (docType === 'memos' && autoMemoDocNumber && docNumber !== autoMemoDocNumber) {
      setDocNumber(autoMemoDocNumber);
    }
  }, [docType, autoMemoDocNumber, docNumber]);

  const centralRegNoCheck = useMemo<DocNumberDuplicateCheck>(() => {
    if (docType !== 'incoming') {
      return { hasInput: false, sameYearMatches: [], otherYearMatches: [] };
    }
    return findDuplicateDocumentsByNumber({
      documents,
      type: 'incoming',
      field: 'centralRegNo',
      value: centralRegNo,
      yearStr,
      excludeId: editingDoc?.id,
    });
  }, [docType, documents, centralRegNo, yearStr, editingDoc?.id]);

  const primaryDocNumberCheck = useMemo<DocNumberDuplicateCheck>(() => {
    if (docType === 'forms') {
      return findDuplicateDocumentsByNumber({
        documents,
        type: 'forms',
        field: 'formCode',
        value: formCode,
        excludeId: editingDoc?.id,
      });
    }
    if (docType === 'vouchers') {
      return findDuplicateDocumentsByNumber({
        documents,
        type: 'vouchers',
        field: 'voucherNo',
        value: voucherNo,
        yearStr,
        excludeId: editingDoc?.id,
      });
    }
    const currentValue = docType === 'memos' ? autoMemoDocNumber : docNumber;
    return findDuplicateDocumentsByNumber({
      documents,
      type: docType,
      field: 'docNumber',
      value: currentValue,
      yearStr,
      excludeId: editingDoc?.id,
      includeOtherYears: docType === 'incoming',
    });
  }, [
    docType,
    documents,
    docNumber,
    autoMemoDocNumber,
    formCode,
    voucherNo,
    yearStr,
    editingDoc?.id,
  ]);

  if (!isOpen) return null;

  const getNumberInputStateClass = (check: DocNumberDuplicateCheck, isReadOnly = false) => {
    if (check.sameYearMatches.length > 0) {
      return isReadOnly
        ? 'border-rose-400 bg-rose-50/70 text-rose-900'
        : 'border-rose-400 focus:border-rose-500 bg-rose-50/40';
    }
    if (check.otherYearMatches.length > 0) {
      return 'border-amber-400 focus:border-amber-500 bg-amber-50/30';
    }
    return isReadOnly
      ? 'border-[#C9C4DC] bg-[#F5F4FA] text-[#3F3668]'
      : 'border-[#C9C4DC] focus:border-[#6B6293]';
  };

  const formatDuplicateMatchSummary = (match: SarabanDoc): string => {
    if (match.type === 'incoming') {
      const regText = match.regNo && match.regNo !== '-' ? `เลขรับ ${match.regNo}/${match.yearStr}` : '';
      const dateText = match.docDate ? `ลงวันที่ ${formatThaiDate(match.docDate)}` : '';
      const subjectText = match.subject ? `เรื่อง: ${match.subject}` : '';
      return [regText, subjectText, dateText].filter(Boolean).join(' · ');
    }
    if (match.type === 'outgoing') {
      const subjectText = match.subject ? `เรื่อง: ${match.subject}` : '';
      const recipientText = match.sender ? `ผู้รับ: ${match.sender}` : '';
      const dateText = match.docDate ? `ลงวันที่ ${formatThaiDate(match.docDate)}` : '';
      return [subjectText, recipientText, dateText].filter(Boolean).join(' · ');
    }
    if (match.type === 'orders') {
      const subjectText = match.subject ? `เรื่อง: ${match.subject}` : '';
      const dateText = match.docDate ? `ลงวันที่ ${formatThaiDate(match.docDate)}` : '';
      return [subjectText, dateText].filter(Boolean).join(' · ');
    }
    if (match.type === 'memos') {
      const workText = match.memoWork ? `${match.memoWork}` : '';
      const subjectText = match.subject ? `เรื่อง: ${match.subject}` : '';
      const dateText = match.docDate ? `ลงวันที่ ${formatThaiDate(match.docDate)}` : '';
      return [workText, subjectText, dateText].filter(Boolean).join(' · ');
    }
    if (match.type === 'forms') {
      const workText = match.memoWork ? `${match.memoWork}` : '';
      const nameText = match.formName ? `แบบฟอร์ม: ${match.formName}` : '';
      return [workText, nameText].filter(Boolean).join(' · ');
    }
    const projectText = match.voucherProject ? `โครงการ: ${match.voucherProject}` : '';
    const payeeText = match.voucherPayee ? `ผู้รับเงิน: ${match.voucherPayee}` : '';
    const dateText = match.voucherDate ? `วันที่ ${formatThaiDate(match.voucherDate)}` : '';
    return [projectText, payeeText, dateText].filter(Boolean).join(' · ');
  };

  const renderDuplicateFeedback = (check: DocNumberDuplicateCheck, fieldLabel: string) => {
    if (!check.hasInput) return null;

    const yearScopeLabel =
      typeMeta.yearKind === 'fiscal'
        ? `ปีงบประมาณ ${yearStr}`
        : typeMeta.yearKind === 'calendar'
          ? `ปี ${yearStr}`
          : 'ทะเบียนแบบฟอร์ม';

    if (check.sameYearMatches.length > 0) {
      const visibleMatches = check.sameYearMatches.slice(0, 3);
      const extraCount = check.sameYearMatches.length - visibleMatches.length;
      return (
        <div
          role="alert"
          className="mt-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 space-y-1"
        >
          <div className="flex items-center gap-1.5 font-bold text-rose-700">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              พบ{fieldLabel}ซ้ำใน{yearScopeLabel} ({check.sameYearMatches.length} รายการ)
            </span>
          </div>
          <ul className="space-y-0.5 pl-5 list-disc text-[11px] text-rose-800">
            {visibleMatches.map((match) => (
              <li key={String(match.id)} className="leading-snug break-words">
                {formatDuplicateMatchSummary(match)}
              </li>
            ))}
          </ul>
          {extraCount > 0 && (
            <div className="pl-5 text-[11px] font-medium text-rose-700">
              และอีก {extraCount} รายการ
            </div>
          )}
        </div>
      );
    }

    if (check.otherYearMatches.length > 0) {
      const years = [...new Set(check.otherYearMatches.map((m) => m.yearStr).filter(Boolean))].join(', ');
      const visibleMatches = check.otherYearMatches.slice(0, 2);
      return (
        <div
          role="status"
          className="mt-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-1"
        >
          <div className="flex items-center gap-1.5 font-bold text-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              พบ{fieldLabel}นี้ในปีอื่น ({years}) — ตรวจสอบหากเป็นฉบับเดียวกัน
            </span>
          </div>
          <ul className="space-y-0.5 pl-5 list-disc text-[11px] text-amber-900/90">
            {visibleMatches.map((match) => (
              <li key={String(match.id)} className="leading-snug break-words">
                {formatDuplicateMatchSummary(match)}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    return (
      <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>ไม่พบ{fieldLabel}ซ้ำใน{yearScopeLabel}</span>
      </div>
    );
  };

  const handleSelectType = (nextType: DocType) => {
    setDocType(nextType);
    if (!editingDoc) {
      setStatus(['outgoing', 'orders', 'memos'].includes(nextType) ? 'ออกเอกสาร' : 'ลงรับแล้ว');
      if (DOC_TYPE_META[nextType].yearKind !== 'none') {
        setYearStr(getCurrentYearForType(nextType));
      }
      if (nextType === 'incoming') {
        const nextReceive = receiveDate || getTodayISO();
        if (!receiveDate) setReceiveDate(nextReceive);
        if (!isDocDateManual) setDocDate(nextReceive);
      } else if (nextType === 'memos' && !docDate) {
        setDocDate(getTodayISO());
      }
      setProjectSync(createDefaultProjectSync(nextType, voucherAmount));
      setProcurementSync(
        createDefaultProcurementSync(
          nextType,
          voucherAmount,
          voucherNo,
          docNumber,
          docDate,
          docDate || getTodayISO(),
          assignee
        )
      );
    }
  };

  const validateStep2 = (): string | null => {
    if (docType === 'incoming') {
      if (!String(centralRegNo ?? '').trim()) return 'กรุณาระบุเลขที่รับส่วนกลาง';
      if (!receiveDate) return 'กรุณาระบุวันที่ลงรับ';
      if (!String(sender ?? '').trim()) return 'กรุณาระบุผู้ส่ง / หน่วยงานต้นสังกัด';
      if (!String(docNumber ?? '').trim()) return 'กรุณาระบุเลขที่หนังสือ';
      if (!docDate) return 'กรุณาระบุลงวันที่';
      if (!String(subject ?? '').trim()) return 'กรุณาระบุเรื่องหนังสือ';
    } else if (docType === 'outgoing') {
      if (!String(docNumber ?? '').trim()) return 'กรุณาระบุเลขที่หนังสือส่ง';
      if (!docDate) return 'กรุณาระบุลงวันที่';
      if (!String(subject ?? '').trim()) return 'กรุณาระบุเรื่องหนังสือส่ง';
      if (!String(sender ?? '').trim()) return 'กรุณาระบุผู้รับ / หน่วยงานรับ';
    } else if (docType === 'orders') {
      if (!String(docNumber ?? '').trim()) return 'กรุณาระบุเลขที่คำสั่ง';
      if (!docDate) return 'กรุณาระบุลงวันที่';
      if (!String(subject ?? '').trim()) return 'กรุณาระบุเรื่องคำสั่ง';
    } else if (docType === 'memos') {
      if (!String(memoWork ?? '').trim()) return 'กรุณาระบุประเภทงาน';
      if (!docDate) return 'กรุณาระบุลงวันที่';
      if (!String(autoMemoDocNumber ?? '').trim()) return 'กรุณาระบุเลขที่บันทึก';
      if (!String(sender ?? '').trim()) return 'กรุณาระบุช่องเรียน';
      if (!String(subject ?? '').trim()) return 'กรุณาระบุเรื่องบันทึกข้อความ';
    } else if (docType === 'forms') {
      if (!String(memoWork ?? '').trim()) return 'กรุณาระบุงาน';
      if (!String(formCode ?? '').trim()) return 'กรุณาระบุเลขที่แบบ';
      if (!String(formName ?? '').trim()) return 'กรุณาระบุชื่อแบบฟอร์ม';
    } else if (docType === 'vouchers') {
      if (!voucherDate) return 'กรุณาระบุวันที่จัดทำ';
      if (!String(voucherMaker ?? '').trim()) return 'กรุณาระบุผู้จัดทำฎีกา';
      if (!String(voucherNo ?? '').trim()) return 'กรุณาระบุเลขที่ผู้เบิก';
      if (!String(voucherCategory ?? '').trim()) return 'กรุณาระบุประเภทฎีกา';
      if (!String(voucherPayee ?? '').trim()) return 'กรุณาระบุผู้รับเงิน';
      if (!voucherAmount || Number.isNaN(Number(voucherAmount))) return 'กรุณาระบุจำนวนเงินขอเบิก';
      if (!String(voucherProject ?? '').trim()) return 'กรุณาระบุชื่อโครงการ';
    }
    return null;
  };

  const handleNextStep = () => {
    setStepError('');
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2) {
      const err = validateStep2();
      if (err) {
        setStepError(err);
        return;
      }
      setStep(3);
    }
  };

  const manualUrlValidation = validateAttachmentUrl(manualFileUrl);
  const hasManualUrlInput = manualFileUrl.trim() !== '';

  const getCombinedManualAttachments = (): DocAttachment[] => {
    if (hasManualUrlInput && manualUrlValidation.valid && manualUrlValidation.normalizedUrl) {
      return mergeDocAttachments(manualAttachments, [
        {
          fileName: resolveManualAttachmentName(
            manualFileName,
            manualUrlValidation.normalizedUrl
          ),
          fileUrl: manualUrlValidation.normalizedUrl,
        },
      ]);
    }
    return manualAttachments;
  };

  const handleAddManualAttachment = () => {
    if (!hasManualUrlInput) return;
    if (!manualUrlValidation.valid || !manualUrlValidation.normalizedUrl) {
      setStepError(manualUrlValidation.error || 'กรุณาตรวจสอบลิงก์ URL ไฟล์แนบ');
      return;
    }
    setStepError('');
    setManualAttachments((prev) =>
      mergeDocAttachments(prev, [
        {
          fileName: resolveManualAttachmentName(
            manualFileName,
            manualUrlValidation.normalizedUrl
          ),
          fileUrl: manualUrlValidation.normalizedUrl,
        },
      ])
    );
    setManualFileUrl('');
    setManualFileName('');
  };

  const buildPayload = (): DocumentFormPayload => {
    return {
      editId: editingDoc ? editingDoc.id : null,
      type: docType,
      yearStr: String(yearStr ?? ''),
      centralRegNo: String(centralRegNo ?? '').trim(),
      receiveDate,
      sender: normalizeWhitespace(sender),
      urgency,
      docNumber:
        docType === 'memos'
          ? String(autoMemoDocNumber ?? '').trim()
          : String(docNumber ?? '').trim(),
      docDate: docType === 'memos' ? docDate || getTodayISO() : docDate,
      subject: String(subject ?? '').trim(),
      status,
      assignee: normalizeWhitespace(assignee) || 'นิศาชล คงดี',
      dueDate,
      memoWork: normalizeWhitespace(memoWork),
      formCode: String(formCode ?? '').trim(),
      formName: String(formName ?? '').trim(),
      voucherDate,
      voucherMaker: normalizeWhitespace(voucherMaker),
      voucherNo: String(voucherNo ?? '').trim(),
      voucherCategory: normalizeWhitespace(voucherCategory),
      voucherPayee: normalizeWhitespace(voucherPayee),
      voucherAmount: parseFloat(voucherAmount || '0') || 0,
      voucherProject: String(voucherProject ?? '').trim(),
      keptExistingAttachments,
      selectedFiles,
      manualAttachments: getCombinedManualAttachments(),
      trashRemovedDriveFiles:
        editingDoc && keptExistingAttachments.length < initialExistingAttachments.length
          ? trashRemovedDriveFiles
          : false,
      projectSync:
        ['outgoing', 'memos', 'orders', 'vouchers'].includes(docType) && projectSync.enabled
          ? projectSync
          : null,
      procurementSync:
        ['outgoing', 'memos', 'orders', 'vouchers'].includes(docType) && procurementSync.enabled
          ? procurementSync
          : null,
    };
  };

  const handleSaveFromStep2 = async () => {
    setStepError('');
    const err = validateStep2();
    if (err) {
      setStepError(err);
      return;
    }
    if (hasManualUrlInput && !manualUrlValidation.valid) {
      setStep(3);
      setStepError(manualUrlValidation.error || 'กรุณาตรวจสอบลิงก์ URL ไฟล์แนบ');
      return;
    }
    if (['outgoing', 'memos', 'orders', 'vouchers'].includes(docType)) {
      if (projectSync.enabled) {
        const syncErr = validateProjectSyncSelection(projectSync);
        if (syncErr) {
          setStep(3);
          setStepError(syncErr);
          return;
        }
      }
      if (procurementSync.enabled) {
        const procErr = validateProcurementSyncSelection(procurementSync);
        if (procErr) {
          setStep(3);
          setStepError(procErr);
          return;
        }
      }
    }
    await onSubmit(buildPayload());
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNextStep();
      return;
    }
    const err = validateStep2();
    if (err) {
      setStep(2);
      setStepError(err);
      return;
    }
    if (hasManualUrlInput && !manualUrlValidation.valid) {
      setStepError(manualUrlValidation.error || 'กรุณาตรวจสอบลิงก์ URL ไฟล์แนบ');
      return;
    }
    if (['outgoing', 'memos', 'orders', 'vouchers'].includes(docType)) {
      const syncErr = validateProjectSyncSelection(projectSync);
      if (syncErr) {
        setStepError(syncErr);
        return;
      }
      const procErr = validateProcurementSyncSelection(procurementSync);
      if (procErr) {
        setStepError(procErr);
        return;
      }
    }
    await onSubmit(buildPayload());
  };

  const typeMeta = DOC_TYPE_META[docType];
  const initialExistingAttachments = editingDoc ? getDocAttachments(editingDoc) : [];
  const keptUrlSet = new Set(keptExistingAttachments.map((a) => a.fileUrl));

  const stepLabels: { num: 1 | 2 | 3; title: string }[] = [
    { num: 1, title: '1. ประเภทและปี' },
    { num: 2, title: '2. รายละเอียดหนังสือ' },
    { num: 3, title: '3. มอบหมายและแนบไฟล์' },
  ];

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#2F2A44]/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-white/85 ring-1 ring-[#C9C4DC]/60 shadow-2xl w-full max-w-3xl max-h-[93dvh] flex flex-col overflow-hidden my-auto">
        {/* Bright #B5B1C8 Signature Header */}
        <div className="bg-[#B5B1C8] px-5 sm:px-6 py-4 text-[#242038] flex items-center justify-between border-none shrink-0">
          <div>
            <h3 className="font-bold text-base sm:text-lg">
              {editingDoc ? 'แก้ไขข้อมูลทะเบียนเอกสาร' : 'ลงทะเบียนหนังสือใหม่'}
            </h3>
            <p className="text-xs text-[#3F3959]">
              ทำตามทีละขั้นตอนเพื่อความครบถ้วนและรันเลขทะเบียนอัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 rounded-lg bg-white/85 hover:bg-white border border-white/90 text-[#242038] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Step Indicator Bar */}
        <div className="px-5 sm:px-6 py-3 bg-[#FAF9FC] border-b border-[#ECEAF4] grid grid-cols-3 gap-2 shrink-0">
          {stepLabels.map((item) => {
            const isCurrent = step === item.num;
            const isDone = step > item.num;
            const clickable = Boolean(editingDoc) || item.num <= step;
            return (
              <button
                key={item.num}
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (clickable) {
                    setStepError('');
                    setStep(item.num);
                  }
                }}
                className={`px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap truncate ${
                  isCurrent
                    ? 'bg-[#6B6293] border-[#524A75] text-white shadow-xs'
                    : isDone
                    ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#14532D]'
                    : 'bg-white border-[#E2DFEE] text-slate-500'
                }`}
              >
                {isDone && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{item.title}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleFinalSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 saraban-scroll">
            {stepError && (
              <div className="px-4 py-3 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] text-[#7F1D1D] text-sm font-semibold">
                {stepError}
              </div>
            )}

            {/* STEP 1 */}
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-bold text-[#242038] mb-2.5">
                    เลือกประเภทหนังสือ / ทะเบียนเอกสาร
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {DOC_TYPES_ORDER.map((t) => {
                      const meta = DOC_TYPE_META[t];
                      const active = docType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleSelectType(t)}
                          className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                            active
                              ? 'border-[#6B6293] bg-[#F5F4FA] shadow-[0_0_12px_rgba(107,98,147,0.22)]'
                              : 'border-[#E5E2F0] bg-white hover:border-[#B5B1C8] hover:bg-[#FAF9FC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-xs font-bold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {active && (
                              <span className="w-5 h-5 rounded-full bg-[#6B6293] text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {meta.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {typeMeta.yearKind !== 'none' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className="block text-sm font-bold text-[#242038] mb-1.5">
                        {typeMeta.yearKind === 'fiscal' ? 'ปีงบประมาณ' : 'ปีปฏิทิน'}
                      </label>
                      <select
                        value={yearStr}
                        onChange={(e) => setYearStr(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] bg-[#FAF9FC] text-[#242038] text-sm font-bold focus:outline-none focus:border-[#6B6293]"
                      >
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {typeMeta.yearKind === 'fiscal' ? `ปีงบฯ ${y}` : `ปี ${y}`}
                            {y === currentYearForDocType ? ' (ปีปัจจุบัน)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {docType === 'incoming' && (
                      <div className="p-3.5 rounded-xl border border-[#DCD8EB] bg-[#FAF9FC] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#242038]">
                            เลขรับกองช่าง (รันอัตโนมัติ)
                          </div>
                          <div className="text-[11px] text-[#574F7D]">
                            อ้างอิงลำดับตามปีปฏิทินที่เลือก
                          </div>
                        </div>
                        <div className="px-4 py-1.5 rounded-lg bg-[#6B6293] border border-[#524A75] text-white font-bold text-base tabular-nums whitespace-nowrap">
                          {previewRegNo}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2 */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 rounded-xl border border-[#E5E2F0] bg-[#FAF9FC]">
                  <div className="text-xs font-bold text-[#242038]">
                    กำลังกรอกข้อมูล: {typeMeta.label}{' '}
                    {typeMeta.yearKind !== 'none' ? `(${yearStr})` : ''}
                  </div>
                  {docType === 'incoming' && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#6B6293] text-white text-xs font-bold tabular-nums">
                      เลขรับ: {previewRegNo}
                    </span>
                  )}
                  {docType === 'memos' && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#6B6293] text-white text-xs font-bold tabular-nums">
                      เลขที่บันทึก: {autoMemoDocNumber}
                    </span>
                  )}
                </div>

                {docType === 'incoming' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่รับส่วนกลาง *
                        </label>
                        <input
                          type="text"
                          value={centralRegNo}
                          onChange={(e) => setCentralRegNo(e.target.value)}
                          placeholder="เช่น รับกลาง-102/2569"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(centralRegNoCheck)}`}
                        />
                        {renderDuplicateFeedback(centralRegNoCheck, 'เลขที่รับส่วนกลาง')}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          วันที่ลงรับ *
                        </label>
                        <input
                          type="date"
                          value={receiveDate}
                          onChange={(e) => {
                            const nextReceiveDate = e.target.value;
                            setReceiveDate(nextReceiveDate);
                            if ((!editingDoc && !isDocDateManual) || !docDate) {
                              setDocDate(nextReceiveDate);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ผู้ส่ง / หน่วยงานต้นสังกัด *
                        </label>
                        <SmartAutocompleteInput
                          value={sender}
                          onChange={setSender}
                          suggestions={suggestions.incomingSenders}
                          placeholder="เช่น อำเภอพิบูลมังสาหาร"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ความเร่งด่วน
                        </label>
                        <select
                          value={urgency}
                          onChange={(e) => setUrgency(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm bg-white focus:outline-none"
                        >
                          {URGENCY_LEVELS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่หนังสือ *
                        </label>
                        <input
                          type="text"
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="เช่น อบ 0023.23/ว 36"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่หนังสือ')}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ลงวันที่ *
                        </label>
                        <input
                          type="date"
                          value={docDate}
                          onChange={(e) => {
                            const nextDocDate = e.target.value;
                            setDocDate(nextDocDate);
                            setIsDocDateManual(Boolean(nextDocDate) && nextDocDate !== receiveDate);
                          }}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        เรื่อง *
                      </label>
                      <SmartAutocompleteInput
                        value={subject}
                        onChange={setSubject}
                        suggestions={suggestions.incomingSubjects}
                        matchMode="startsWith"
                        multiline
                        rows={2}
                        placeholder="ระบุเรื่องหนังสือ"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {docType === 'outgoing' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่หนังสือส่ง *
                        </label>
                        <input
                          type="text"
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="เช่น อบ 0023.23/12"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่หนังสือส่ง')}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ลงวันที่ *
                        </label>
                        <input
                          type="date"
                          value={docDate}
                          onChange={(e) => setDocDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        เรื่อง *
                      </label>
                      <SmartAutocompleteInput
                        value={subject}
                        onChange={setSubject}
                        suggestions={suggestions.outgoingSubjects}
                        matchMode="startsWith"
                        placeholder="ระบุเรื่องหนังสือส่ง"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        ผู้รับ / หน่วยงานรับ *
                      </label>
                      <SmartAutocompleteInput
                        value={sender}
                        onChange={setSender}
                        suggestions={suggestions.outgoingRecipients}
                        placeholder="เช่น ท้องถิ่นจังหวัดอุบลราชธานี"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {docType === 'orders' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่คำสั่ง *
                        </label>
                        <input
                          type="text"
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="เช่น ที่ 5/2569"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่คำสั่ง')}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ลงวันที่ *
                        </label>
                        <input
                          type="date"
                          value={docDate}
                          onChange={(e) => setDocDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        เรื่องคำสั่ง *
                      </label>
                      <SmartAutocompleteInput
                        value={subject}
                        onChange={setSubject}
                        suggestions={suggestions.orderSubjects}
                        matchMode="startsWith"
                        placeholder="ระบุเรื่องคำสั่ง"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {docType === 'memos' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          งาน (ระบุประเภทงาน) *
                        </label>
                        <SmartAutocompleteInput
                          value={memoWork}
                          onChange={setMemoWork}
                          suggestions={suggestions.memoWorks}
                          placeholder="เช่น งานโยธา, งานธุรการ"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่บันทึก (รันอัตโนมัติตามวันที่) *
                        </label>
                        <input
                          type="text"
                          value={autoMemoDocNumber}
                          readOnly
                          title="ระบบรันเลขที่บันทึกข้อความให้อัตโนมัติตามวันที่ลงหนังสือ"
                          placeholder="อบ 87303/MM-DD/01"
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-bold tabular-nums text-sm cursor-not-allowed focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck, true)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่บันทึก')}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ลงวันที่ *
                        </label>
                        <input
                          type="date"
                          value={docDate}
                          onChange={(e) => setDocDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เรียน *
                        </label>
                        <SmartAutocompleteInput
                          value={sender}
                          onChange={setSender}
                          suggestions={suggestions.memoAddressees}
                          placeholder="เช่น นายกองค์การบริหารส่วนตำบลไร่ใต้"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        เรื่อง *
                      </label>
                      <SmartAutocompleteInput
                        value={subject}
                        onChange={setSubject}
                        suggestions={suggestions.memoSubjects}
                        matchMode="startsWith"
                        placeholder="ระบุเรื่องบันทึกข้อความ"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {docType === 'forms' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          งาน *
                        </label>
                        <input
                          type="text"
                          value={memoWork}
                          onChange={(e) => setMemoWork(e.target.value)}
                          placeholder="เช่น งานโยธา, งานประปา"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่แบบ *
                        </label>
                        <input
                          type="text"
                          value={formCode}
                          onChange={(e) => setFormCode(e.target.value)}
                          placeholder="เช่น แบบ ปร.1"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่แบบ')}
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        ชื่อแบบฟอร์ม *
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="ระบุชื่อแบบฟอร์มเอกสาร"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {docType === 'vouchers' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          วันที่จัดทำ *
                        </label>
                        <input
                          type="date"
                          value={voucherDate}
                          onChange={(e) => setVoucherDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ผู้จัดทำ *
                        </label>
                        <SmartAutocompleteInput
                          value={voucherMaker}
                          onChange={setVoucherMaker}
                          suggestions={suggestions.voucherMakers}
                          placeholder="ระบุชื่อผู้จัดทำฎีกา"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          เลขที่ผู้เบิก *
                        </label>
                        <input
                          type="text"
                          value={voucherNo}
                          onChange={(e) => setVoucherNo(e.target.value)}
                          placeholder="เช่น ฎีกาที่ 12/2569"
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-colors ${getNumberInputStateClass(primaryDocNumberCheck)}`}
                        />
                        {renderDuplicateFeedback(primaryDocNumberCheck, 'เลขที่ผู้เบิก')}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ประเภทฎีกา *
                        </label>
                        <SmartAutocompleteInput
                          value={voucherCategory}
                          onChange={setVoucherCategory}
                          suggestions={suggestions.voucherCategories}
                          placeholder="เช่น ค่าวัสดุ, ค่าจ้างเหมา"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          ผู้รับเงิน *
                        </label>
                        <SmartAutocompleteInput
                          value={voucherPayee}
                          onChange={setVoucherPayee}
                          suggestions={suggestions.voucherPayees}
                          placeholder="ระบุชื่อผู้รับเงิน"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 mb-1">
                          จำนวนเงินขอเบิก (บาท) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={voucherAmount}
                          onChange={(e) => setVoucherAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-slate-800 mb-1">
                        ชื่อโครงการ *
                      </label>
                      <input
                        type="text"
                        value={voucherProject}
                        onChange={(e) => setVoucherProject(e.target.value)}
                        placeholder="ระบุชื่อโครงการ"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] text-sm focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* STEP 3 */}
            {step === 3 && (
              <div className="space-y-5">
                {docType !== 'forms' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border border-[#E5E2F0] bg-[#FAF9FC]">
                    <div>
                      <label className="block text-xs font-bold text-[#242038] mb-1.5">
                        ผู้รับผิดชอบ
                      </label>
                      <SmartAutocompleteInput
                        value={assignee}
                        onChange={setAssignee}
                        suggestions={suggestions.assignees}
                        placeholder="ระบุชื่อผู้รับผิดชอบ"
                        className="w-full px-3 py-2 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] bg-white text-sm focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#242038] mb-1.5">
                        สถานะดำเนินการ
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] bg-white text-sm font-semibold focus:outline-none"
                      >
                        {WORKFLOW_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#242038] mb-1.5">
                        กำหนดแล้วเสร็จ (ถ้ามี)
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] bg-white text-sm focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* File Upload / Direct URL Attachment Section */}
                <div className="p-4 rounded-xl border border-[#D7D2E6] bg-[#F5F4F9] shadow-[0_2px_10px_rgba(36,32,56,0.03)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#242038]">
                      {attachmentMode === 'url' ? (
                        <Link2 className="w-4 h-4 text-[#6B6293]" />
                      ) : (
                        <FileUp className="w-4 h-4 text-[#6B6293]" />
                      )}
                      <span>
                        {attachmentMode === 'url'
                          ? 'แปะลิงก์ URL ไฟล์แนบ (Google Drive / ลิงก์ภายนอก)'
                          : 'แนบไฟล์เอกสารเพื่ออัปโหลดขึ้น Google Drive'}
                      </span>
                    </div>

                    <div
                      role="tablist"
                      aria-label="วิธีแนบไฟล์เอกสาร"
                      className="inline-flex rounded-xl bg-white p-1 border border-[#D7D2E6]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={attachmentMode === 'upload'}
                        onClick={() => {
                          setAttachmentMode('upload');
                          setStepError('');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                          attachmentMode === 'upload'
                            ? 'bg-[#6B6293] text-white shadow-xs'
                            : 'text-[#574F7D] hover:bg-[#F4F2FA]'
                        }`}
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>อัปโหลดไฟล์</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={attachmentMode === 'url'}
                        onClick={() => {
                          setAttachmentMode('url');
                          setStepError('');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                          attachmentMode === 'url'
                            ? 'bg-[#6B6293] text-white shadow-xs'
                            : 'text-[#574F7D] hover:bg-[#F4F2FA]'
                        }`}
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>แปะลิงก์ URL (ไฟล์ใหญ่)</span>
                      </button>
                    </div>
                  </div>

                  {initialExistingAttachments.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[#242038]">
                        ไฟล์แนบเดิมในรายการ ({keptExistingAttachments.length}/{initialExistingAttachments.length} ไฟล์)
                      </div>
                      {initialExistingAttachments.map((att, idx) => {
                        const isKept = keptUrlSet.has(att.fileUrl);
                        if (!isKept) {
                          return (
                            <div
                              key={`${att.fileUrl}-${idx}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]"
                            >
                              <span className="text-xs font-semibold text-[#78350F] truncate">
                                จะนำไฟล์ “{att.fileName}” ออกเมื่อบันทึก
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setKeptExistingAttachments((prev) =>
                                    mergeDocAttachments(prev, [att])
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#F59E0B] text-[#78350F] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>คืนค่า</span>
                              </button>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={`${att.fileUrl}-${idx}`}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-[#D7D2E6]"
                          >
                            <a
                              href={att.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-[#574F7D] hover:underline flex items-center gap-2 min-w-0"
                            >
                              <Paperclip className="w-4 h-4 shrink-0" />
                              <span className="truncate">
                                {idx + 1}. {att.fileName || 'เปิดดูไฟล์ใน Drive'}
                              </span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                setKeptExistingAttachments((prev) =>
                                  prev.filter((item) => item.fileUrl !== att.fileUrl)
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#FEE2E2] hover:bg-[#DC2626] text-[#991B1B] hover:text-white border border-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>นำออก</span>
                            </button>
                          </div>
                        );
                      })}
                      {editingDoc && keptExistingAttachments.length < initialExistingAttachments.length && (
                        <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-[#D7D2E6] cursor-pointer hover:bg-[#FAF9FC] transition-colors">
                          <input
                            type="checkbox"
                            checked={trashRemovedDriveFiles}
                            onChange={(e) => setTrashRemovedDriveFiles(e.target.checked)}
                            className="mt-0.5 w-3.5 h-3.5 accent-[#6B6293] rounded"
                          />
                          <span className="text-[11px] font-semibold text-[#242038] leading-snug">
                            ย้ายไฟล์ที่นำออกใน Google Drive ลงถังขยะด้วย (เฉพาะไฟล์ในโฟลเดอร์ระบบ)
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {attachmentMode === 'upload' ? (
                    <>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                        onChange={(e) => {
                          const picked = Array.from(e.target.files || []);
                          if (picked.length > 0) {
                            setSelectedFiles((prev) => {
                              const seen = new Set(
                                prev.map((f) => `${f.name}|${f.size}|${f.lastModified}`)
                              );
                              const next = [...prev];
                              picked.forEach((f) => {
                                const key = `${f.name}|${f.size}|${f.lastModified}`;
                                if (!seen.has(key)) {
                                  seen.add(key);
                                  next.push(f);
                                }
                              });
                              return next;
                            });
                          }
                          e.target.value = '';
                        }}
                        className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#6B6293] file:text-white hover:file:bg-[#574F7D] bg-white rounded-xl border border-[#C9C4DC] p-1.5"
                      />

                      {selectedFiles.length > 0 ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold text-[#14532D]">
                            <span>ไฟล์ใหม่ที่จะอัปโหลด ({selectedFiles.length} ไฟล์)</span>
                            <button
                              type="button"
                              onClick={() => setSelectedFiles([])}
                              className="text-[#7F1D1D] underline font-semibold"
                            >
                              ล้างไฟล์ทั้งหมด
                            </button>
                          </div>
                          {selectedFiles.map((file, idx) => (
                            <div
                              key={`${file.name}-${file.size}-${file.lastModified}`}
                              className="text-xs font-semibold text-[#14532D] bg-[#DCFCE7] border border-[#86EFAC] px-3 py-2 rounded-lg flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                {idx + 1}. {file.name} ({formatFileSizeLabel(file.size)})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-[#7F1D1D] hover:underline shrink-0"
                              >
                                นำออก
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#574F7D]">
                          เลือกได้หลายไฟล์พร้อมกันหรือกดเลือกเพิ่มทีละไฟล์ (รองรับ PDF, Word, Excel, รูปภาพ สูงสุดไฟล์ละ 25 MB) · คงไฟล์แนบเดิมไว้โดยอัตโนมัติ
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-xs font-bold text-[#242038] mb-1">
                          ลิงก์ URL ไฟล์แนบ (Google Drive หรือลิงก์เอกสาร)
                        </label>
                        <input
                          type="url"
                          value={manualFileUrl}
                          onChange={(e) => {
                            setManualFileUrl(e.target.value);
                            if (stepError) setStepError('');
                          }}
                          placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                          className={`w-full px-3.5 py-2 rounded-xl border bg-white text-sm focus:outline-none transition-colors ${
                            hasManualUrlInput && !manualUrlValidation.valid
                              ? 'border-rose-400 focus:border-rose-500 bg-rose-50/40'
                              : 'border-[#C9C4DC] focus:border-[#6B6293]'
                          }`}
                        />
                        {hasManualUrlInput && !manualUrlValidation.valid && (
                          <p className="mt-1 text-xs font-semibold text-rose-700">
                            {manualUrlValidation.error}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                        <div className="flex-1">
                          <label className="block text-xs font-bold text-[#242038] mb-1">
                            ชื่อไฟล์ที่ต้องการแสดง (ไม่บังคับ)
                          </label>
                          <input
                            type="text"
                            value={manualFileName}
                            onChange={(e) => setManualFileName(e.target.value)}
                            placeholder="เช่น แบบแปลนถนน คสล. หมู่ 3.pdf"
                            className="w-full px-3.5 py-2 rounded-xl border border-[#C9C4DC] focus:border-[#6B6293] bg-white text-sm focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!hasManualUrlInput || !manualUrlValidation.valid}
                          onClick={handleAddManualAttachment}
                          className="px-3.5 py-2 rounded-xl bg-[#6B6293] hover:bg-[#574F7D] text-white text-xs font-bold whitespace-nowrap disabled:opacity-45 transition-colors"
                        >
                          + เพิ่มลิงก์ในรายการ
                        </button>
                      </div>

                      {hasManualUrlInput && manualUrlValidation.valid && (
                        <div className="text-xs font-semibold text-[#14532D] bg-[#DCFCE7] border border-[#86EFAC] px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2">
                          <span className="truncate flex items-center gap-1.5 min-w-0">
                            <Link2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              ลิงก์ที่พร้อมบันทึก:{' '}
                              {resolveManualAttachmentName(
                                manualFileName,
                                manualUrlValidation.normalizedUrl
                              )}
                            </span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={manualUrlValidation.normalizedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#15803D] hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>ทดสอบลิงก์</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setManualFileUrl('');
                                setManualFileName('');
                              }}
                              className="text-[#7F1D1D] underline"
                            >
                              ล้างช่อง
                            </button>
                          </div>
                        </div>
                      )}

                      {manualAttachments.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold text-[#14532D]">
                            <span>ลิงก์ที่เพิ่มในรายการแล้ว ({manualAttachments.length} ลิงก์)</span>
                            <button
                              type="button"
                              onClick={() => setManualAttachments([])}
                              className="text-[#7F1D1D] underline font-semibold"
                            >
                              ล้างลิงก์ทั้งหมด
                            </button>
                          </div>
                          {manualAttachments.map((att, idx) => (
                            <div
                              key={`${att.fileUrl}-${idx}`}
                              className="text-xs font-semibold text-[#14532D] bg-[#DCFCE7] border border-[#86EFAC] px-3 py-2 rounded-lg flex items-center justify-between gap-2"
                            >
                              <span className="truncate flex items-center gap-1.5 min-w-0">
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {idx + 1}. {att.fileName}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setManualAttachments((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="text-[#7F1D1D] hover:underline shrink-0"
                              >
                                นำออก
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {!hasManualUrlInput && manualAttachments.length === 0 && (
                        <p className="text-xs text-[#574F7D]">
                          สามารถเพิ่มได้หลายลิงก์โดยกดปุ่ม “+ เพิ่มลิงก์ในรายการ” หรือวางลิงก์เดียวแล้วกดบันทึกได้ทันที (แนะนำตั้งสิทธิ์แชร์เป็น “ทุกคนที่มีลิงก์สามารถดูได้”)
                        </p>
                      )}
                    </div>
                  )}

                  {attachmentMode === 'upload' && manualAttachments.length > 0 && (
                    <div className="text-xs font-semibold text-[#14532D] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 rounded-lg">
                      มีลิงก์ URL ที่เพิ่มไว้แล้วอีก {manualAttachments.length} ลิงก์ (จะบันทึกแนบรวมไปด้วย)
                    </div>
                  )}
                  {attachmentMode === 'url' && selectedFiles.length > 0 && (
                    <div className="text-xs font-semibold text-[#14532D] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 rounded-lg">
                      มีไฟล์จากเครื่องที่เลือกไว้แล้วอีก {selectedFiles.length} ไฟล์ (จะอัปโหลดรวมไปด้วย)
                    </div>
                  )}
                </div>

                {/* Project & Procurement Sync Queue Sections */}
                {['outgoing', 'memos', 'orders', 'vouchers'].includes(docType) && (
                  <div className="space-y-3">
                    <ProjectSyncPanel
                      value={projectSync}
                      onChange={setProjectSync}
                      existingSync={editingDoc ? projectSyncMap[String(editingDoc.id)] || null : null}
                      disabled={isSubmitting}
                      onDeleteSyncedQueue={onDeleteProjectQueue}
                      isDeletingQueue={isDeletingProjectQueue}
                      onRefreshQueueStatus={
                        onRefreshQueueStatus
                          ? () => onRefreshQueueStatus({ silent: false })
                          : undefined
                      }
                      isRefreshingQueueStatus={isRefreshingQueueStatus}
                    />
                    <ProcurementSyncPanel
                      value={procurementSync}
                      onChange={setProcurementSync}
                      existingSync={
                        editingDoc ? procurementSyncMap[String(editingDoc.id)] || null : null
                      }
                      disabled={isSubmitting}
                      onDeleteSyncedQueue={onDeleteProcurementQueue}
                      isDeletingQueue={isDeletingProcurementQueue}
                      onRefreshQueueStatus={
                        onRefreshProcurementQueueStatus
                          ? () => onRefreshProcurementQueueStatus({ silent: false })
                          : undefined
                      }
                      isRefreshingQueueStatus={isRefreshingProcurementQueueStatus}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <div className="px-5 sm:px-6 py-4 bg-[#F8F7FB] border-t border-[#E5E2F0] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setStepError('');
                    setStep((prev) => (prev === 3 ? 2 : 1));
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#D7D2E6] bg-white hover:bg-[#ECEAF4] text-[#242038] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>ย้อนกลับ</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-[#D7D2E6] bg-white hover:bg-[#F5F4F9] text-[#242038] text-sm font-medium transition-colors"
              >
                ยกเลิก
              </button>

              {step === 1 && (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="px-5 py-2.5 rounded-xl bg-[#6B6293] hover:bg-[#574F7D] border border-[#524A75] shadow-[0_2px_8px_rgba(107,98,147,0.22)] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>ถัดไป</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {step === 2 && (
                <>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleNextStep}
                    className="px-4 py-2.5 rounded-xl border border-[#8E86B4] bg-[#ECEAF4] hover:bg-[#E2DFEE] text-[#242038] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <span>ถัดไป</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSaveFromStep2}
                    className="px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] border border-[#166534] shadow-[0_2px_8px_rgba(21,128,61,0.22)] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{uploadPhaseLabel || 'กำลังบันทึก...'}</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>{editingDoc ? 'บันทึกการแก้ไข' : 'บันทึกหนังสือ'}</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {step === 3 && (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#6B6293] hover:bg-[#574F7D] border border-[#524A75] shadow-[0_2px_8px_rgba(107,98,147,0.22)] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{uploadPhaseLabel || 'กำลังบันทึก...'}</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{editingDoc ? 'บันทึกการแก้ไข' : 'บันทึกหนังสือ'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
