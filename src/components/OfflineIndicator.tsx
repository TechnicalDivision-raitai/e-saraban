import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-20 lg:bottom-5 left-4 z-[60] flex items-center gap-2 rounded-xl bg-[#D97706] border border-[#FBBF24] px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>โหมดออฟไลน์ — กำลังแสดงข้อมูลที่บันทึกไว้ในเครื่อง</span>
    </div>
  );
}
