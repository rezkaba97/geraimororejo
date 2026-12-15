import { AlertCircle, ArrowRight, ExternalLink, MapPin } from 'lucide-react';
import { motion } from 'motion/react';
import {
  OFFICIAL_LOGO_URL,
  STORE_ADDRESS,
  STORE_MAPS_URL,
  STORE_NAME,
} from '../types';
import { OperationalStatus } from '../utils/storeHelpers';

interface CoverScreenProps {
  operationalStatus: OperationalStatus;
  onEnterCatalog: () => void;
  onOpenAdmin: () => void;
}

export function CoverScreen({
  operationalStatus,
  onEnterCatalog,
  onOpenAdmin,
}: CoverScreenProps) {
  return (
    <div className="min-h-screen bg-white flex flex-col justify-between px-5 py-8 sm:py-12">
      <div className="h-4" aria-hidden="true" />

      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md mx-auto text-center space-y-6"
      >
        <div className="flex justify-center">
          <img
            src={OFFICIAL_LOGO_URL}
            alt={`Logo resmi ${STORE_NAME}`}
            className="h-28 sm:h-32 w-auto object-contain"
          />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">
            Selamat datang di {STORE_NAME}
          </h1>
        </div>

        <a
          href={STORE_MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="block bg-slate-50 hover:bg-red-50/50 border border-slate-200 hover:border-red-200 rounded-2xl p-4 sm:p-5 text-left transition-colors group"
        >
          <div className="flex items-start gap-3">
            <MapPin className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed group-hover:text-slate-950">
                {STORE_ADDRESS}
              </p>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                <span>Buka lokasi di Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </a>

        {!operationalStatus.isOpen && (
          <div
            role="status"
            className="bg-red-50 border border-red-200 rounded-xl p-4 text-left flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-red-900">
                Gerai sedang di luar jam operasional
              </p>
              <p className="text-xs sm:text-sm text-red-800 leading-relaxed">
                Pengambilan barang atau pengantaran dapat dilakukan besok ketika jam buka
                (08.00 - 17.00 WIB). Anda tetap dapat melihat katalog, dan opsi antar ke
                rumah otomatis dinonaktifkan.
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onEnterCatalog}
          className="w-full min-h-[48px] px-6 py-3 bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white text-sm sm:text-base font-semibold rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <span>Lanjut ke Katalog</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </motion.main>

      <footer className="pt-8 pb-2 flex justify-center">
        <button
          type="button"
          onClick={onOpenAdmin}
          className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
        >
          Kelola Barang
        </button>
      </footer>
    </div>
  );
}
