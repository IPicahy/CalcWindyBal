import React, { useState } from 'react';
import { Language, TargetLog } from '../types/ballistics';
import { User, canModerateCommunity } from '../types/community';
import {
  publishCommunityMap,
  publishCommunityMission,
  publishCommunityWeapon,
} from '../services/api';
import { Check, Lock, Share2, ShieldCheck, X } from 'lucide-react';

export type SharePayload =
  | {
      kind: 'mission';
      defaultTitle: string;
      defaultDescription?: string;
      mapName: string;
      mapPresetId: string;
      targets: TargetLog[];
    }
  | {
      kind: 'map';
      defaultTitle: string;
      defaultDescription?: string;
      imageUrl: string;
      scalePxPerKm: number;
      gridSizeM: number;
      gameTag: string;
    }
  | {
      kind: 'weapon';
      defaultTitle: string;
      defaultDescription?: string;
      gameTag: string;
      weaponType: 'rifle' | 'mortar';
      caliber: string;
      v0?: number;
      kDrag?: number;
      windFactor?: number;
      gravityFactor?: number;
      twistStep?: number;
      bulletWeight?: number;
      scopeTable?: Record<number, number>;
      mortarData?: any;
    };

interface Props {
  payload: SharePayload | null;
  currentUser: User | null;
  onClose: () => void;
  onOpenAuth: () => void;
  lang: Language;
  onSuccess?: (message: string) => void;
}

const ShareModalForm: React.FC<{
  payload: SharePayload;
  currentUser: User | null;
  onClose: () => void;
  onOpenAuth: () => void;
  lang: Language;
  onSuccess?: (message: string) => void;
}> = ({ payload, currentUser, onClose, onOpenAuth, lang, onSuccess }) => {
  const [title, setTitle] = useState<string>(payload.defaultTitle);
  const [description, setDescription] = useState<string>(payload.defaultDescription || '');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const isMod = canModerateCommunity(currentUser);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    if (!title.trim()) {
      setError(lang === 'ru' ? 'Введите название публикации' : 'Title is required');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let status: string | undefined = 'pending';
      if (payload.kind === 'map') {
        if (!payload.imageUrl || !payload.scalePxPerKm || payload.scalePxPerKm <= 0) {
          throw new Error(lang === 'ru' ? 'Сначала загрузите карту и откалибруйте масштаб' : 'Missing map or scale');
        }
        const created = await publishCommunityMap({
          title: title.trim(),
          description: description.trim(),
          imageUrl: payload.imageUrl,
          scalePxPerKm: payload.scalePxPerKm,
          gridSizeM: payload.gridSizeM,
          gameTag: payload.gameTag,
        });
        status = created.moderation_status;
      } else if (payload.kind === 'mission') {
        if (!payload.targets || payload.targets.length === 0) {
          throw new Error(lang === 'ru' ? 'Добавьте хотя бы один замер или цель' : 'Add at least one target');
        }
        const created = await publishCommunityMission({
          title: title.trim(),
          description: description.trim(),
          mapName: payload.mapName,
          mapPresetId: payload.mapPresetId,
          targets: payload.targets,
        });
        status = created.moderation_status;
      } else {
        const created = await publishCommunityWeapon({
          title: title.trim(),
          description: description.trim(),
          gameTag: payload.gameTag,
          weaponType: payload.weaponType,
          caliber: payload.caliber,
          v0: payload.v0,
          kDrag: payload.kDrag,
          windFactor: payload.windFactor,
          gravityFactor: payload.gravityFactor,
          twistStep: payload.twistStep,
          bulletWeight: payload.bulletWeight,
          scopeTable: payload.scopeTable,
          mortarData: payload.mortarData,
        });
        status = created.moderation_status;
      }

      const msg =
        status === 'pending'
          ? lang === 'ru'
            ? 'Отправлено на модерацию! Появится в Сообществе сразу после одобрения модератором.'
            : 'Submitted for moderation! It will appear once approved by a moderator.'
          : lang === 'ru'
          ? 'Успешно опубликовано в Хабе Сообщества!'
          : 'Published to Community Hub!';

      setSubmittedMsg(msg);
      onSuccess?.(msg);
    } catch (err: any) {
      setError(err?.message || 'Ошибка публикации');
    } finally {
      setSubmitting(false);
    }
  };

  const kindLabel =
    payload.kind === 'map'
      ? lang === 'ru'
        ? 'КАРТА С КАЛИБРОВКОЙ'
        : 'CALIBRATED MAP'
      : payload.kind === 'mission'
      ? lang === 'ru'
        ? 'ЗАМЕРЫ И ЦЕЛИ'
        : 'MEASUREMENTS & TARGETS'
      : lang === 'ru'
      ? 'ПРОФИЛЬ ОРУЖИЯ'
      : 'WEAPON PROFILE';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#191b22] border border-[#2c303d] w-full max-w-lg font-mono text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3.5 bg-[#13151c] border-b border-[#2c303d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-blue-400" />
            <span className="font-bold text-xs uppercase tracking-wider">
              {lang === 'ru' ? 'ПОДЕЛИТЬСЯ С СООБЩЕСТВОМ' : 'SHARE TO COMMUNITY'}
            </span>
            <span className="px-1.5 py-0.5 text-[10px] bg-blue-950/60 border border-blue-500/40 text-blue-300 font-bold">
              {kindLabel}
            </span>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {!currentUser ? (
            <div className="bg-[#13151c] border border-amber-500/40 p-4 space-y-3 text-center">
              <Lock className="w-6 h-6 text-amber-400 mx-auto" />
              <div className="text-slate-200 font-bold">
                {lang === 'ru'
                  ? 'Для публикации в Мастерскую требуется вход в аккаунт'
                  : 'Sign in to share with the community'}
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider text-xs"
              >
                {lang === 'ru' ? 'Войти / Регистрация' : 'Sign In / Register'}
              </button>
            </div>
          ) : submittedMsg ? (
            <div className="bg-emerald-950/50 border border-emerald-500/60 p-4 space-y-3 text-center">
              <Check className="w-7 h-7 text-emerald-400 mx-auto" />
              <p className="text-emerald-200 leading-relaxed font-bold">{submittedMsg}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase text-xs"
              >
                {lang === 'ru' ? 'Закрыть' : 'Close'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {/* Preview summary */}
              <div className="bg-[#13151c] border border-[#2c303d] p-2.5 text-[11px] text-slate-300 space-y-1">
                {payload.kind === 'map' && (
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      Игра: <b className="text-blue-400">{payload.gameTag}</b>
                    </span>
                    <span>
                      Масштаб: <b className="text-amber-400">{Math.round(payload.scalePxPerKm)} px/км</b>
                    </span>
                  </div>
                )}
                {payload.kind === 'mission' && (
                  <div>
                    Карта: <b className="text-emerald-400">{payload.mapName}</b> • Записей:{' '}
                    <b>{payload.targets.length}</b>
                  </div>
                )}
                {payload.kind === 'weapon' && (
                  <div>
                    <b>{payload.gameTag}</b> • {payload.caliber}{' '}
                    {payload.v0 ? `• V0: ${payload.v0} м/с` : ''}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 uppercase mb-1">
                  {lang === 'ru' ? 'Название:' : 'Title:'}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-[#13151c] border border-[#2c303d] px-2.5 py-1.5 text-slate-100 focus:border-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 uppercase mb-1">
                  {lang === 'ru' ? 'Описание / заметки для игроков:' : 'Description / Tactical Notes:'}
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    lang === 'ru'
                      ? 'Позиции, ориентиры, ветер или особенности пристрелки...'
                      : 'Landmarks, range notes...'
                  }
                  className="w-full bg-[#13151c] border border-[#2c303d] px-2.5 py-1.5 text-slate-100 focus:border-blue-500 outline-none resize-none"
                />
              </div>

              <div className="flex items-start gap-2 bg-[#13151c] border border-[#2c303d] p-2 text-[10px] text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  {isMod
                    ? lang === 'ru'
                      ? 'Вы авторизованы как модератор — публикация будет сразу одобрена.'
                      : 'Moderator account: published immediately.'
                    : lang === 'ru'
                    ? 'Все пользовательские публикации сначала проходят премодерацию и появляются в Хабе после одобрения.'
                    : 'All user submissions go through moderation before appearing publicly.'}
                </span>
              </div>

              {error && (
                <div className="bg-rose-950/60 border border-rose-500/60 p-2 text-[11px] text-rose-300">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 bg-[#13151c] border border-[#2c303d] text-slate-300 hover:border-slate-500 text-xs"
                >
                  {lang === 'ru' ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold uppercase text-xs flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? lang === 'ru'
                        ? 'Отправка...'
                        : 'Sending...'
                      : lang === 'ru'
                      ? 'Опубликовать'
                      : 'Publish'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export const ShareToCommunityModal: React.FC<Props> = ({
  payload,
  currentUser,
  onClose,
  onOpenAuth,
  lang,
  onSuccess,
}) => {
  if (!payload) return null;
  const resetKey = `${payload.kind}:${payload.defaultTitle}:${
    payload.kind === 'mission' ? payload.targets.length : payload.kind === 'map' ? payload.scalePxPerKm : payload.caliber
  }`;
  return (
    <ShareModalForm
      key={resetKey}
      payload={payload}
      currentUser={currentUser}
      onClose={onClose}
      onOpenAuth={onOpenAuth}
      lang={lang}
      onSuccess={onSuccess}
    />
  );
};
