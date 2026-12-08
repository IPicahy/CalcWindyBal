import React from 'react';
import { ArrowLeft, ArrowRight, Compass, Crosshair } from 'lucide-react';
import { Language } from '../types/ballistics';
import { APP_PAGES, PageKey } from '../routes';
import { AppLink } from './AppLink';

interface Props {
  lang: Language;
  pathname: string;
  onNavigate: (page: PageKey) => void;
}

export const NotFoundPage: React.FC<Props> = ({ lang, pathname, onNavigate }) => {
  const isRu = lang === 'ru';

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      onNavigate('landing');
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-3xl mx-auto">
      <div className="bg-[#191b22] border border-[#2c303d] p-5 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-5 pb-5 border-b border-[#252834]">
          <div className="w-full sm:w-auto sm:min-w-[132px] px-5 py-3.5 bg-[#13151b] border border-amber-500/45 flex sm:flex-col items-center justify-center gap-3 sm:gap-1 shrink-0">
            <span className="text-4xl sm:text-5xl font-black font-mono leading-none text-amber-400 tracking-wider">
              404
            </span>
            <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400">
              Not Found
            </span>
          </div>

          <div className="space-y-2 min-w-0 flex-1">
            <div className="text-[11px] font-mono uppercase tracking-widest text-blue-400 font-bold">
              HTTP 404 • {isRu ? 'МАРШРУТ НЕ НАЙДЕН' : 'ROUTE NOT FOUND'}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-100">
              {isRu ? 'Страница не найдена' : 'Page not found'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {isRu
                ? 'Запрошенный адрес не существует на сайте или был перемещён. Проверьте правильность ссылки или перейдите в нужный раздел.'
                : 'The requested URL does not exist or has been moved. Check the link or select a section below.'}
            </p>
            <div className="inline-block max-w-full break-all px-2.5 py-1 bg-[#13151b] border border-[#2c303d] text-xs font-mono text-rose-300">
              {isRu ? 'Адрес:' : 'Path:'} {pathname || '/'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <AppLink
            to="sniper"
            onNavigate={onNavigate}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 border border-blue-400/50 transition-colors"
          >
            <Crosshair className="w-4 h-4" />
            <span>{isRu ? 'Перейти в Снайпер' : 'Go to Sniper'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </AppLink>

          <AppLink
            to="landing"
            onNavigate={onNavigate}
            className="px-4 py-2 bg-[#222530] hover:bg-[#2a2e3c] text-slate-200 font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 border border-[#2c303d] transition-colors"
          >
            <Compass className="w-4 h-4 text-blue-400" />
            <span>{isRu ? 'На главную' : 'Overview'}</span>
          </AppLink>

          <button
            type="button"
            onClick={handleBack}
            className="px-4 py-2 bg-[#222530] hover:bg-[#2a2e3c] text-slate-300 hover:text-white font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 border border-[#2c303d] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isRu ? 'Назад' : 'Back'}</span>
          </button>
        </div>

        <div className="pt-4 border-t border-[#252834] space-y-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            {isRu ? 'Доступные разделы сайта:' : 'Available pages:'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {APP_PAGES.map((p) => (
              <AppLink
                key={p.key}
                to={p.key}
                onNavigate={onNavigate}
                className="px-3 py-2 bg-[#13151b] hover:bg-[#1e222e] border border-[#252834] hover:border-blue-500/60 text-xs font-mono text-slate-200 hover:text-blue-300 transition-colors flex flex-col gap-0.5"
              >
                <span className="font-bold">{isRu ? p.labelRu : p.labelEn}</span>
                <span className="text-[10px] text-slate-500">{p.path}</span>
              </AppLink>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
