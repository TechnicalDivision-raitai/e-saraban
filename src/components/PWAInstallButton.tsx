import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'sidebar' | 'mobileDrawer' | 'login';
  collapsed?: boolean;
  onActionDone?: () => void;
}

export function PWAInstallButton({
  variant = 'topbar',
  collapsed = false,
  onActionDone,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Hide install button once running inside an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onActionDone?.();
      }
      return;
    }
    setCopiedUrl(false);
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {}
  };

  const renderTrigger = () => {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={handleClick}
          title="ติดตั้งแอปลงหน้าจอหลัก"
          className={`w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/35 text-white text-xs font-semibold transition-colors whitespace-nowrap ${
            collapsed ? 'px-2' : ''
          }`}
        >
          <Download className="w-4 h-4 shrink-0 text-emerald-200" />
          {!collapsed && <span>ติดตั้งแอป</span>}
        </button>
      );
    }

    if (variant === 'mobileDrawer') {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2.5 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/35 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4 shrink-0 text-emerald-200" />
          <span>ติดตั้งแอปลงหน้าจอหลัก</span>
        </button>
      );
    }

    if (variant === 'login') {
      return (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2 px-3 rounded-xl border border-[#DCD8EB] bg-[#F8F7FB] hover:bg-[#ECEAF4] text-[#4A4369] text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2"
        >
          <Download className="w-3.5 h-3.5 text-[#6B6293] shrink-0" />
          <span>ติดตั้งแอปลงหน้าจอหลัก (PWA)</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleClick}
        title="ติดตั้งแอปลงหน้าจอหลัก"
        className="px-3 py-1.5 rounded-xl border border-[#DCD8EB] bg-[#F8F7FB] hover:bg-[#ECEAF4] text-[#3F3668] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#6B6293] shrink-0" />
        <span className="hidden sm:inline">ติดตั้งแอป</span>
      </button>
    );
  };

  return (
    <>
      {renderTrigger()}

      {showGuideModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#242038]/60 backdrop-blur-xs p-4"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white border border-[#E5E2F0] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gradient-to-r from-[#6B6293] to-[#534A7A] px-5 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold leading-tight">
                      ติดตั้งแอปลงหน้าจอหลัก
                    </h3>
                    <p className="text-[11px] text-white/80">
                      e-Saraban กองช่าง อบต.ไร่ใต้
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="ปิดหน้าต่าง"
                  className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs sm:text-sm text-[#242038]">
                {isInIframe && (
                  <div className="p-3 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-[#78350F] text-xs space-y-2">
                    <p className="font-semibold">
                      ขณะนี้แอปเปิดอยู่ภายในกรอบพรีวิว (iFrame)
                    </p>
                    <p className="leading-relaxed">
                      เบราว์เซอร์จะอนุญาตให้ติดตั้งเป็นแอปเมื่อเปิดลิงก์ในแท็บเบราว์เซอร์หลักโดยตรง กรุณาคัดลอกลิงก์ไปเปิดใน Chrome, Edge หรือ Safari
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#F59E0B] text-[#78350F] font-semibold hover:bg-amber-50 transition-colors"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>คัดลอกลิงก์แล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>คัดลอกลิงก์แอป</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {isIOS ? (
                  <div className="space-y-2.5">
                    <div className="font-bold text-[#3F3668]">
                      ขั้นตอนติดตั้งบน iPhone / iPad (Safari)
                    </div>
                    <ol className="space-y-2 text-xs text-slate-700 list-decimal list-inside leading-relaxed">
                      <li>
                        แตะปุ่ม{' '}
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F1EFF7] border border-[#DCD8EB] font-semibold text-[#3F3668]">
                          <Share className="w-3 h-3" /> แชร์ (Share)
                        </span>{' '}
                        ในแถบเครื่องมือของ Safari
                      </li>
                      <li>
                        เลื่อนลงแล้วเลือก{' '}
                        <strong className="text-[#242038]">
                          เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)
                        </strong>
                      </li>
                      <li>
                        แตะ <strong className="text-[#242038]">เพิ่ม (Add)</strong>{' '}
                        เพื่อสร้างไอคอนแอปบนหน้าจอหลัก
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="font-bold text-[#3F3668]">
                      ขั้นตอนติดตั้งลงหน้าจอหลัก
                    </div>
                    <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                      <li>
                        <strong className="text-[#242038]">Android (Chrome):</strong>{' '}
                        แตะเมนู <strong>⋮</strong> มุมขวาบน แล้วเลือก{' '}
                        <strong>เพิ่มลงในหน้าจอหลัก / ติดตั้งแอป</strong>
                      </li>
                      <li>
                        <strong className="text-[#242038]">คอมพิวเตอร์ (Chrome / Edge):</strong>{' '}
                        คลิกไอคอนติดตั้งแอปด้านขวาของแถบที่อยู่เว็บไซต์ (Address Bar) หรือเมนู <strong>⋮ → บันทึกและแชร์ → ติดตั้งแอป</strong>
                      </li>
                      <li>
                        <strong className="text-[#242038]">iPhone / iPad (Safari):</strong>{' '}
                        แตะปุ่ม <strong>แชร์ (Share)</strong> แล้วเลือก{' '}
                        <strong>เพิ่มไปยังหน้าจอโฮม</strong>
                      </li>
                    </ul>
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowGuideModal(false)}
                    className="px-4 py-2 rounded-xl bg-[#6B6293] hover:bg-[#574F7D] text-white text-xs font-semibold transition-colors"
                  >
                    เข้าใจแล้ว
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
