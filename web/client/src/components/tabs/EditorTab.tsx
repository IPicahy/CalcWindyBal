import React, { useState } from 'react';
import { GameId, Language, ScopeTable, WeaponProfile } from '../../types/ballistics';
import { extrapolateSmooth, safeFloat } from '../../engine/ballistics';
import { GAME_CONFIGS } from '../../engine/games';
import { GameFeatureGuard } from '../GameFeatureGuard';
import { NumberInput } from '../NumberInput';
import { sanitizeImportedProfiles } from '../../utils/security';
import {
  Save,
  Copy,
  Trash2,
  Download,
  Upload,
  Plus,
  Check,
  Share2,
} from 'lucide-react';
import { SharePayload } from '../ShareToCommunityModal';

interface Props {
  activeGame: GameId;
  onChangeGame: (game: GameId) => void;
  onSwitchTab: (tabKey: string) => void;
  profiles: Record<string, WeaponProfile>;
  onSaveProfiles: (profiles: Record<string, WeaponProfile>, changedProfile?: WeaponProfile) => void;
  onShareToCommunity?: (payload: SharePayload) => void;
  lang: Language;
}

export const EditorTab: React.FC<Props> = ({
  activeGame,
  onChangeGame,
  onSwitchTab,
  profiles,
  onSaveProfiles,
  onShareToCommunity,
  lang,
}) => {
  const profileKeys = Object.keys(profiles);
  const [selectedKey, setSelectedKey] = useState<string>(profileKeys[0] || '');

  const activeProfile = profiles[selectedKey] || {
    id: 'custom',
    name: 'New Profile',
    v0: 850,
    k_drag: 0.2,
    wind_factor: 4.0,
    scope_table: { '100': 0 },
  };

  const [name, setName] = useState<string>(activeProfile.name);
  const [v0, setV0] = useState<number>(activeProfile.v0);
  const [kDrag, setKDrag] = useState<number>(activeProfile.k_drag);
  const [windFactor, setWindFactor] = useState<number>(activeProfile.wind_factor);
  const [scopeTable, setScopeTable] = useState<ScopeTable>({ ...activeProfile.scope_table });
  const [notification, setNotification] = useState<string | null>(null);

  const handleSelectProfile = (key: string) => {
    setSelectedKey(key);
    const p = profiles[key];
    if (p) {
      setName(p.name);
      setV0(p.v0);
      setKDrag(p.k_drag);
      setWindFactor(p.wind_factor);
      setScopeTable({ ...p.scope_table });
    }
  };

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 2000);
  };

  const handleAutoExtrapolate = () => {
    const smoothed = extrapolateSmooth(scopeTable, v0, kDrag);
    setScopeTable(smoothed);
    showNotification(lang === 'ru' ? 'Траектория рассчитана!' : 'Extrapolated!');
  };

  const handleSave = () => {
    const existing = profiles[selectedKey];
    const updated: WeaponProfile = {
      id: selectedKey,
      name,
      v0,
      k_drag: kDrag,
      wind_factor: windFactor,
      scope_table: scopeTable,
      gameTags: existing?.gameTags?.length ? existing.gameTags : [activeGame],
    };

    const newProfiles = { ...profiles, [name]: updated };
    if (name !== selectedKey) {
      delete newProfiles[selectedKey];
      setSelectedKey(name);
    }
    onSaveProfiles(newProfiles, updated);
    showNotification(lang === 'ru' ? 'Профиль сохранен' : 'Saved');
  };

  const handleClone = () => {
    const existing = profiles[selectedKey];
    const cloneName = `${name} (Копия)`;
    const cloned: WeaponProfile = {
      id: String(Date.now()),
      name: cloneName,
      v0,
      k_drag: kDrag,
      wind_factor: windFactor,
      scope_table: { ...scopeTable },
      gameTags: existing?.gameTags?.length ? existing.gameTags : [activeGame],
    };
    const newProfiles = { ...profiles, [cloneName]: cloned };
    onSaveProfiles(newProfiles, cloned);
    setSelectedKey(cloneName);
    setName(cloneName);
    showNotification(lang === 'ru' ? 'Склонировано' : 'Cloned');
  };

  const handleShareToCommunity = () => {
    onShareToCommunity?.({
      kind: 'weapon',
      defaultTitle: name,
      defaultDescription: `Пользовательский профиль баллистики (${GAME_CONFIGS[activeGame].name}) для ${name}. V0=${v0} м/с, k=${kDrag}.`,
      gameTag: GAME_CONFIGS[activeGame].mapGameTag,
      weaponType: 'rifle',
      caliber: '.308 Win / Custom',
      v0,
      kDrag,
      windFactor,
      scopeTable,
    });
  };

  const handleCreateNew = () => {
    const newName = lang === 'ru' ? 'Новая винтовка' : 'New Rifle';
    const newP: WeaponProfile = {
      id: String(Date.now()),
      name: newName,
      v0: 850,
      k_drag: 0.2,
      wind_factor: 4.0,
      scope_table: { '100': 0.0, '300': 1.0, '500': 2.5 },
      gameTags: [activeGame],
    };
    const newProfiles = { ...profiles, [newName]: newP };
    onSaveProfiles(newProfiles, newP);
    setSelectedKey(newName);
    setName(newName);
    setV0(newP.v0);
    setKDrag(newP.k_drag);
    setWindFactor(newP.wind_factor);
    setScopeTable(newP.scope_table);
    showNotification(lang === 'ru' ? 'Создан новый профиль' : 'New profile created');
  };

  const handleDelete = () => {
    if (profileKeys.length <= 1) {
      alert(lang === 'ru' ? 'Нельзя удалить единственный профиль' : 'Cannot delete the only profile');
      return;
    }
    const newProfiles = { ...profiles };
    delete newProfiles[selectedKey];
    onSaveProfiles(newProfiles);
    const nextKey = Object.keys(newProfiles)[0];
    handleSelectProfile(nextKey);
    showNotification(lang === 'ru' ? 'Удалено' : 'Deleted');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(profiles, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'windy_calc_profiles.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert(lang === 'ru' ? 'Размер JSON-файла не должен превышать 2 МБ' : 'File size exceeds 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawParsed = JSON.parse(String(event.target?.result || ''));
        const sanitized = sanitizeImportedProfiles(rawParsed);
        const merged = { ...profiles, ...sanitized };
        onSaveProfiles(merged);
        const firstKey = Object.keys(sanitized)[0];
        if (firstKey) handleSelectProfile(firstKey);
        showNotification(lang === 'ru' ? 'Загружено' : 'Imported');
      } catch (err: any) {
        alert(err?.message || (lang === 'ru' ? 'Ошибка файла' : 'File error'));
      }
    };
    reader.readAsText(file);
  };

  const allDists = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);

  const chartPoints = allDists
    .filter((d) => scopeTable[String(d)] !== undefined)
    .map((d) => {
      const drop = safeFloat(scopeTable[String(d)]);
      const x = 35 + ((d - 100) / 1900) * 410;
      const y = 15 + (drop / 60) * 130;
      return { d, drop, x, y };
    });

  const pathD = chartPoints.reduce(
    (acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`,
    ''
  );

  if (!GAME_CONFIGS[activeGame]?.supportsSniper) {
    return (
      <GameFeatureGuard
        feature="editor"
        activeGame={activeGame}
        lang={lang}
        onChangeGame={onChangeGame}
        onSwitchTab={onSwitchTab}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 text-slate-200">
      {/* Left Column */}
      <div className="lg:col-span-6 space-y-3">
        {/* Profile Selector */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">
              {lang === 'ru' ? 'Выбор профиля:' : 'Profile:'}
            </span>
            <button
              onClick={handleCreateNew}
              className="px-2 py-0.5 bg-[#262934] hover:bg-[#303442] text-slate-300 rounded text-xs border border-[#2c303d] flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>{lang === 'ru' ? 'Создать' : 'New'}</span>
            </button>
          </div>

          <select
            value={selectedKey}
            onChange={(e) => handleSelectProfile(e.target.value)}
            className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
          >
            {profileKeys.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 pt-1 border-t border-[#2c303d] text-xs">
            <button
              onClick={handleSave}
              className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{lang === 'ru' ? 'Сохранить' : 'Save'}</span>
            </button>
            <button
              onClick={handleClone}
              className="px-3 py-1.5 bg-[#262934] hover:bg-[#303442] text-slate-300 rounded border border-[#2c303d] flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{lang === 'ru' ? 'Клон' : 'Clone'}</span>
            </button>
            <button
              onClick={handleShareToCommunity}
              title={lang === 'ru' ? 'Поделиться с сообществом' : 'Share to Community Hub'}
              className="px-3 py-1.5 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 rounded border border-amber-600/40 flex items-center gap-1"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{lang === 'ru' ? 'Поделиться' : 'Share'}</span>
            </button>
            <button
              onClick={handleDelete}
              className="p-1.5 bg-[#262934] hover:bg-rose-950 text-slate-400 hover:text-rose-400 rounded border border-[#2c303d]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Profile Settings */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3 space-y-2.5 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">{lang === 'ru' ? 'Название:' : 'Name:'}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-slate-400 mb-1">V0 (м/с):</label>
              <NumberInput
                value={v0}
                onValueChange={setV0}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">k_drag:</label>
              <NumberInput
                step="0.01"
                value={kDrag}
                onValueChange={setKDrag}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">{lang === 'ru' ? 'Ветер (k):' : 'Wind (k):'}</label>
              <NumberInput
                step="0.1"
                value={windFactor}
                onValueChange={setWindFactor}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Drop Chart */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3 text-xs">
          <span className="text-slate-400 font-medium block mb-2">
            {lang === 'ru' ? 'График падения (MRAD / Дистанция)' : 'Drop Curve'}
          </span>
          <div className="bg-[#16181f] rounded border border-[#2c303d] p-1.5">
            <svg viewBox="0 0 460 160" className="w-full h-36">
              <line x1="35" y1="15" x2="445" y2="15" stroke="#272b38" strokeWidth="1" />
              <line x1="35" y1="55" x2="445" y2="55" stroke="#272b38" strokeWidth="1" />
              <line x1="35" y1="95" x2="445" y2="95" stroke="#272b38" strokeWidth="1" />
              <line x1="35" y1="135" x2="445" y2="135" stroke="#272b38" strokeWidth="1" />

              <text x="30" y="18" fill="#64748b" fontSize="9" textAnchor="end">0</text>
              <text x="30" y="58" fill="#64748b" fontSize="9" textAnchor="end">20</text>
              <text x="30" y="98" fill="#64748b" fontSize="9" textAnchor="end">40</text>
              <text x="30" y="138" fill="#64748b" fontSize="9" textAnchor="end">60</text>

              <text x="35" y="152" fill="#64748b" fontSize="9" textAnchor="middle">100m</text>
              <text x="240" y="152" fill="#64748b" fontSize="9" textAnchor="middle">1000m</text>
              <text x="445" y="152" fill="#64748b" fontSize="9" textAnchor="middle">2000m</text>

              {pathD && <path d={pathD} fill="none" stroke="#3b82f6" strokeWidth="2" />}
              {chartPoints.map((pt) => (
                <circle key={pt.d} cx={pt.x} cy={pt.y} r="2.5" fill="#f59e0b" />
              ))}
            </svg>
          </div>
        </div>

        {/* JSON Export/Import */}
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={handleExportJson}
            className="flex-1 py-1.5 bg-[#262934] hover:bg-[#303442] text-slate-300 rounded border border-[#2c303d] flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? 'Экспорт JSON' : 'Export JSON'}</span>
          </button>
          <label className="flex-1 py-1.5 bg-[#262934] hover:bg-[#303442] text-slate-300 rounded border border-[#2c303d] flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? 'Импорт JSON' : 'Import JSON'}</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>

        {notification && (
          <div className="p-2 bg-[#1b2b22] border border-emerald-700/60 rounded text-emerald-300 text-xs flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            <span>{notification}</span>
          </div>
        )}
      </div>

      {/* Right Column: Table & Extrapolate */}
      <div className="lg:col-span-6 bg-[#1f222b] border border-[#2c303d] rounded-lg p-3 flex flex-col text-xs">
        <div className="flex items-center justify-between mb-2">
          <span className="font-semibold text-slate-300">
            {lang === 'ru' ? 'Таблица поправок прицела (MRAD)' : 'Scope Table (MRAD)'}
          </span>
          <button
            onClick={handleAutoExtrapolate}
            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded transition-colors"
          >
            {lang === 'ru' ? 'Авто-экстраполяция' : 'Auto Extrapolate'}
          </button>
        </div>

        <p className="text-slate-400 mb-2">
          {lang === 'ru'
            ? 'Заполните хотя бы 2-3 дистанции и нажмите «Авто-экстраполяция» для расчета до 2000 м.'
            : 'Fill in at least 2-3 distances and click "Auto Extrapolate" to calculate up to 2000m.'}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 overflow-y-auto max-h-[440px] pr-1">
          {allDists.map((d) => {
            const val = scopeTable[String(d)] !== undefined ? scopeTable[String(d)] : '';
            return (
              <div
                key={d}
                className="bg-[#16181f] border border-[#2c303d] p-1.5 rounded flex items-center justify-between gap-1"
              >
                <span className="font-mono text-slate-300">{d} м</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="—"
                  value={val}
                  onChange={(e) => {
                    const newTable = { ...scopeTable };
                    if (e.target.value === '') {
                      delete newTable[String(d)];
                    } else {
                      newTable[String(d)] = safeFloat(e.target.value);
                    }
                    setScopeTable(newTable);
                  }}
                  className="w-14 bg-[#1f222b] border border-[#2c303d] rounded px-1 py-0.5 text-center font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
