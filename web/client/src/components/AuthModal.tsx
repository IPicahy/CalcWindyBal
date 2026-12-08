import React, { useState, useEffect } from 'react';
import { User, UserRole, ClusterConfig, getUserRole, isAdminUser } from '../types/community';
import { Language } from '../types/ballistics';
import {
  loginUser,
  registerUser,
  updateUserProfile,
  changeUserPassword,
  fetchAdminUsers,
  updateAdminUserRole,
  deleteAdminUser,
  fetchClusterStatus,
  saveClusterConfiguration,
  triggerClusterSync,
  downloadDatabaseSnapshot,
  uploadDatabaseSnapshot,
} from '../services/api';
import {
  X,
  User as UserIcon,
  Lock,
  Crosshair,
  Radio,
  Bomb,
  Shield,
  Check,
  Server,
  Database,
  Globe,
  RefreshCw,
  Download,
  Upload,
  Trash2,
  Award,
  Settings,
  Key,
  Users,
  LogOut,
  Heart,
  AlertTriangle,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
  lang: Language;
  currentUser?: User | null;
  onLogout?: () => void;
}

export const AuthModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  lang,
  currentUser,
  onLogout,
}) => {
  // Guest tabs: 'login' | 'register'
  const [guestTab, setGuestTab] = useState<'login' | 'register'>('login');
  // Logged-in tabs: 'profile' | 'security' | 'cluster' | 'admin_users'
  const [cabinetTab, setCabinetTab] = useState<'profile' | 'security' | 'cluster' | 'admin_users'>('profile');
  const activeCabinetTab =
    currentUser && !isAdminUser(currentUser) && (cabinetTab === 'cluster' || cabinetTab === 'admin_users')
      ? 'profile'
      : cabinetTab;

  // Auth form fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('player');
  const [clanTag, setClanTag] = useState('');
  const [preferredGame, setPreferredGame] = useState('Arma Reforger');
  const [region, setRegion] = useState<'RU' | 'GLOBAL'>('RU');
  const [bio, setBio] = useState('');
  const [avatarColor, setAvatarColor] = useState('#3b82f6');

  // Confirmation warning modal state for admin user management
  const [confirmAction, setConfirmAction] = useState<{
    type: 'set_role' | 'delete_user';
    targetRole?: UserRole;
    user: User;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Password change fields
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Status messages
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Cluster & Admin state
  const [clusterData, setClusterData] = useState<{
    config: ClusterConfig;
    stats: any;
    pendingQueueCount: number;
    pendingQueuePreview: any[];
  } | null>(null);
  const [editClusterCfg, setEditClusterCfg] = useState<Partial<ClusterConfig>>({});
  const [adminUsers, setAdminUsers] = useState<User[]>([]);
  const [syncingCluster, setSyncingCluster] = useState(false);

  // Sync profile form when currentUser changes or modal opens
  useEffect(() => {
    if (isOpen && currentUser) {
      setUsername(currentUser.username || '');
      setRole(currentUser.role || 'player');
      setClanTag(currentUser.clan_tag || '');
      setPreferredGame(currentUser.preferred_game || 'Arma Reforger');
      setRegion((currentUser.region as 'RU' | 'GLOBAL') || 'RU');
      setBio(currentUser.bio || '');
      setAvatarColor(currentUser.avatar_color || '#3b82f6');
      setError(null);
      setSuccessMsg(null);
    } else if (isOpen && !currentUser) {
      setError(null);
      setSuccessMsg(null);
    }
  }, [isOpen, currentUser]);

  // Load cluster status when viewing cluster tab (Admin only)
  useEffect(() => {
    if (!isOpen) return;
    if (isAdminUser(currentUser) && cabinetTab === 'cluster') {
      loadClusterInfo();
    }
    if (isAdminUser(currentUser) && cabinetTab === 'admin_users') {
      loadAdminUsers();
    }
  }, [isOpen, cabinetTab, currentUser]);

  const loadClusterInfo = async () => {
    try {
      const data = await fetchClusterStatus();
      setClusterData(data);
      setEditClusterCfg(data.config || {});
    } catch (e: any) {
      console.warn('Cluster status error:', e);
    }
  };

  const loadAdminUsers = async () => {
    try {
      const list = await fetchAdminUsers();
      setAdminUsers(list);
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (!isOpen) return null;

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setError(null);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  // Guest Login / Register Submit
  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (guestTab === 'login') {
        const res = await loginUser(username, password);
        onSuccess(res.user);
        onClose();
      } else {
        const res = await registerUser(username, password, role, {
          clanTag,
          bio,
          preferredGame,
          region,
        });
        onSuccess(res.user);
        onClose();
      }
    } catch (err: any) {
      setError(err.message || 'Ошибка аутентификации');
    } finally {
      setLoading(false);
    }
  };

  // Update Profile Submit
  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const updated = await updateUserProfile({
        username,
        clanTag,
        bio,
        preferredGame,
        role,
        avatarColor,
        region,
      });
      onSuccess(updated);
      showSuccess(lang === 'ru' ? 'Профиль бойца успешно обновлён во всех публикациях!' : 'Profile updated!');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Change Password Submit
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await changeUserPassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      showSuccess(lang === 'ru' ? 'Пароль успешно изменён!' : 'Password changed!');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Save Cluster Config
  const handleSaveCluster = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await saveClusterConfiguration(editClusterCfg);
      await loadClusterInfo();
      showSuccess(lang === 'ru' ? 'Конфигурация 3-серверного кластера БД сохранена!' : 'Cluster config saved!');
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Trigger Cluster Sync with Server #3
  const handleSyncCluster = async () => {
    setSyncingCluster(true);
    setError(null);
    try {
      const res = await triggerClusterSync(editClusterCfg.centralDbUrl);
      await loadClusterInfo();
      showSuccess(res.message || 'Синхронизация выполнена!');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncingCluster(false);
    }
  };

  // Export DB Snapshot JSON
  const handleExportSnapshot = async () => {
    try {
      const snap = await downloadDatabaseSnapshot();
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `windycalc_central_db_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showSuccess(lang === 'ru' ? 'Полный слепок БД скачан!' : 'DB Snapshot downloaded!');
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Import DB Snapshot JSON
  const handleImportSnapshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        const res = await uploadDatabaseSnapshot(parsed);
        await loadClusterInfo();
        showSuccess(
          lang === 'ru'
            ? `Импортировано и синхронизировано записей: ${res.importedRecords}`
            : `Imported ${res.importedRecords} records!`
        );
      } catch (err: any) {
        setError(err.message || 'Ошибка чтения файла снапшота БД');
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    setError(null);
    try {
      if (confirmAction.type === 'set_role' && confirmAction.targetRole) {
        const targetRole = confirmAction.targetRole;
        await updateAdminUserRole(confirmAction.user.id, targetRole, targetRole === 'admin');
        const roleLabels: Record<UserRole, string> = {
          admin: lang === 'ru' ? 'Администратора' : 'Admin',
          moderator: lang === 'ru' ? 'Модератора' : 'Moderator',
          player: lang === 'ru' ? 'Игрока' : 'Player',
        };
        showSuccess(
          lang === 'ru'
            ? `Пользователю ${confirmAction.user.username} назначена роль ${roleLabels[targetRole]}!`
            : `Updated role for ${confirmAction.user.username} to ${roleLabels[targetRole]}!`
        );
      } else if (confirmAction.type === 'delete_user') {
        await deleteAdminUser(confirmAction.user.id);
        showSuccess(
          lang === 'ru'
            ? `Аккаунт ${confirmAction.user.username} успешно удалён из базы данных!`
            : `User account ${confirmAction.user.username} deleted from database!`
        );
      }
      await loadAdminUsers();
      setConfirmAction(null);
    } catch (err: any) {
      setError(err.message || 'Ошибка выполнения действия');
    } finally {
      setActionLoading(false);
    }
  };

  const colorPalette = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4'];

  // Shared Cluster View JSX (accessible both in Cabinet and Guest view)
  const renderClusterArchitecture = () => (
    <div className="space-y-4 text-xs font-mono">
      {/* Visual 3-Server Topology Diagram */}
      <div className="bg-[#14161d] border border-[#2c303d] p-4">
        <div className="text-[11px] font-bold text-blue-400 uppercase tracking-wider mb-3 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" />
            {lang === 'ru'
              ? 'ТОПОЛОГИЯ 3 СЕРВЕРОВ (РФ БЕЛЫЙ СПИСОК + МИР + ЕДИНАЯ БД #3)'
              : '3-SERVER CLUSTER TOPOLOGY (RU + GLOBAL + CENTRAL DB #3)'}
          </span>
          <span className="px-2 py-0.5 bg-emerald-950/80 border border-emerald-600/60 text-emerald-400 text-[10px]">
            ● РЕПЛИКАЦИЯ АКТИВНА
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
          {/* Server #1: RU Node */}
          <div
            className={`p-3 border ${
              editClusterCfg.nodeRegion === 'RU'
                ? 'bg-blue-950/30 border-blue-500'
                : 'bg-[#191b22] border-[#2c303d]'
            } flex flex-col justify-between`}
          >
            <div>
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="text-blue-400 font-bold">СЕРВЕР #1 [RU-NODE]</span>
                {editClusterCfg.nodeRegion === 'RU' && (
                  <span className="bg-blue-600 text-white px-1.5 py-0.2 text-[9px] font-bold">ТЕКУЩИЙ</span>
                )}
              </div>
              <div className="font-bold text-slate-100 text-xs mb-1">Сайт для РФ (Белые списки)</div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Работает внутри периметра РФ. Использует кэш SQLite для 0мс отклика при блокировках ТСПУ и синхронизируется с Сервером #3.
              </p>
            </div>
            <div className="mt-2 pt-2 border-t border-[#2c303d] text-[10px] text-slate-400 truncate">
              URL: <span className="text-slate-200">{editClusterCfg.ruNodeUrl || 'https://windycalc.ru'}</span>
            </div>
          </div>

          {/* Server #3: Central Database Master */}
          <div
            className={`p-3 border-2 ${
              editClusterCfg.nodeRegion === 'CENTRAL_DB'
                ? 'bg-amber-950/40 border-amber-400'
                : 'bg-[#1b1e28] border-amber-500/70'
            } flex flex-col justify-between relative`}
          >
            <div>
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="text-amber-400 font-bold flex items-center gap-1">
                  <Database className="w-3 h-3" /> СЕРВЕР #3 [CENTRAL DB]
                </span>
                <span className="text-emerald-400 font-bold">MASTER</span>
              </div>
              <div className="font-bold text-white text-xs mb-1">Единое Ядро Базы Данных</div>
              <p className="text-[10px] text-slate-300 leading-relaxed">
                Хранит все аккаунты, карты, оружие и замеры. Принимает запросы от Сервера #1 (РФ) и Сервера #2 (Зарубеж) по HTTPS/REST и PostgreSQL.
              </p>
            </div>
            <div className="mt-2 pt-2 border-t border-[#2c303d] text-[10px] text-amber-300 truncate">
              DB: <span>{editClusterCfg.centralDbUrl || 'http://185.200.0.3:3001'}</span>
            </div>
          </div>

          {/* Server #2: Global/EU Node */}
          <div
            className={`p-3 border ${
              editClusterCfg.nodeRegion === 'GLOBAL'
                ? 'bg-emerald-950/30 border-emerald-500'
                : 'bg-[#191b22] border-[#2c303d]'
            } flex flex-col justify-between`}
          >
            <div>
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <Globe className="w-3 h-3" /> СЕРВЕР #2 [GLOBAL-NODE]
                </span>
                {editClusterCfg.nodeRegion === 'GLOBAL' && (
                  <span className="bg-emerald-600 text-white px-1.5 py-0.2 text-[9px] font-bold">ТЕКУЩИЙ</span>
                )}
              </div>
              <div className="font-bold text-slate-100 text-xs mb-1">Зарубежный сайт (EU / US)</div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Обслуживает иностранных игроков без ограничений. Обращается к Серверу #3 за общими картами, профилями оружия и аккаунтами.
              </p>
            </div>
            <div className="mt-2 pt-2 border-t border-[#2c303d] text-[10px] text-slate-400 truncate">
              URL: <span className="text-slate-200">{editClusterCfg.globalNodeUrl || 'https://windycalc.com'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Live DB Counters */}
      {clusterData?.stats && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">Аккаунты</span>
            <b className="text-sm text-blue-400">{clusterData.stats.usersCount}</b>
          </div>
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">Карты</span>
            <b className="text-sm text-emerald-400">{clusterData.stats.mapsCount}</b>
          </div>
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">Оружие</span>
            <b className="text-sm text-amber-400">{clusterData.stats.weaponsCount || 0}</b>
          </div>
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">Миссии</span>
            <b className="text-sm text-purple-400">{clusterData.stats.missionsCount}</b>
          </div>
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">В очереди</span>
            <b className="text-sm text-rose-400">{clusterData.pendingQueueCount || 0}</b>
          </div>
          <div className="bg-[#14161d] border border-[#2c303d] p-2.5 text-center">
            <span className="text-[10px] text-slate-500 block">Размер БД</span>
            <b className="text-sm text-slate-200">{Math.round((clusterData.stats.dbSizeBytes || 0) / 1024)} КБ</b>
          </div>
        </div>
      )}

      {/* Sync & Snapshot Actions */}
      <div className="bg-[#14161d] border border-[#2c303d] p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-bold text-slate-200">Операции репликации с Сервером БД #3</div>
          <div className="text-[10px] text-slate-500">
            Последняя синхронизация:{' '}
            {clusterData?.config?.lastSyncAt
              ? new Date(clusterData.config.lastSyncAt).toLocaleString()
              : 'Реплика актуальна'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncCluster}
            disabled={syncingCluster}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] uppercase flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingCluster ? 'animate-spin' : ''}`} />
            <span>{syncingCluster ? 'Синхронизация...' : 'Синхронизировать с БД #3'}</span>
          </button>

          {isAdminUser(currentUser) && (
            <>
              <button
                type="button"
                onClick={handleExportSnapshot}
                className="px-3 py-1.5 bg-[#222530] hover:bg-[#2b3040] border border-[#2c303d] text-amber-400 font-bold text-[11px] uppercase flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Экспорт БД</span>
              </button>
              <label className="px-3 py-1.5 bg-[#222530] hover:bg-[#2b3040] border border-[#2c303d] text-emerald-400 font-bold text-[11px] uppercase flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Импорт БД</span>
                <input type="file" accept=".json" onChange={handleImportSnapshot} className="hidden" />
              </label>
            </>
          )}
        </div>
      </div>

      {/* Cluster Connection Settings Form (for Admin) */}
      {isAdminUser(currentUser) && (
        <form onSubmit={handleSaveCluster} className="bg-[#14161d] border border-[#2c303d] p-4 space-y-3">
          <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
            Настройка подключения текущего сервера к Центральной БД (Сервер #3):
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-slate-400 text-[10px] mb-1">Роль этого сервера:</label>
              <select
                value={editClusterCfg.nodeRegion || 'RU'}
                onChange={(e) => setEditClusterCfg({ ...editClusterCfg, nodeRegion: e.target.value as any })}
                className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 text-xs"
              >
                <option value="RU">Сервер #1: RU-Node (РФ)</option>
                <option value="GLOBAL">Сервер #2: Global-Node (Зарубеж)</option>
                <option value="CENTRAL_DB">Сервер #3: Central DB Master</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] mb-1">Режим БД:</label>
              <select
                value={editClusterCfg.dbMode || 'regional_node'}
                onChange={(e) => setEditClusterCfg({ ...editClusterCfg, dbMode: e.target.value as any })}
                className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 text-xs"
              >
                <option value="regional_node">Региональный узел + Реплика (РФ/EU)</option>
                <option value="central_master">Центральный Мастер БД (Сервер #3)</option>
                <option value="postgres_direct">Прямой PostgreSQL (TCP 5432)</option>
                <option value="standalone">Выделенный сервер (SQLite)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] mb-1">ID Узла (Node ID):</label>
              <input
                type="text"
                value={editClusterCfg.nodeId || ''}
                onChange={(e) => setEditClusterCfg({ ...editClusterCfg, nodeId: e.target.value })}
                className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-slate-400 text-[10px] mb-1">
                Адрес Центрального Сервера БД #3 (HTTPS/REST шлюз):
              </label>
              <input
                type="text"
                placeholder="http://185.200.0.3:3001"
                value={editClusterCfg.centralDbUrl || ''}
                onChange={(e) => setEditClusterCfg({ ...editClusterCfg, centralDbUrl: e.target.value })}
                className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] mb-1">
                PostgreSQL URI на Сервере #3 (для прямого коннекта):
              </label>
              <input
                type="text"
                placeholder="postgresql://windy_admin:pass@185.200.0.3:5432/windycalc"
                value={editClusterCfg.postgresUrl || ''}
                onChange={(e) => setEditClusterCfg({ ...editClusterCfg, postgresUrl: e.target.value })}
                className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] uppercase"
            >
              Сохранить настройки кластера
            </button>
          </div>
        </form>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 select-none overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`bg-[#191b22] border border-[#2c303d] border-t-2 border-t-blue-500 w-full ${
          currentUser ? 'max-w-3xl' : 'max-w-md'
        } p-6 shadow-2xl relative my-auto max-h-[92vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white bg-[#16181f] border border-[#2c303d] hover:border-slate-500 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Notifications */}
        {error && (
          <div className="bg-rose-950/70 border border-rose-700 text-rose-200 text-xs p-2.5 mb-4 font-mono">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="bg-emerald-950/70 border border-emerald-600 text-emerald-200 text-xs p-2.5 mb-4 font-mono flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ================================================================ */}
        {/* CASE 1: USER IS LOGGED IN -> PERSONAL CABINET & CLUSTER MANAGER */}
        {/* ================================================================ */}
        {currentUser ? (
          <div>
            {/* User Header Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#2c303d] pr-14">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 flex items-center justify-center font-mono font-black text-lg text-white border border-white/20"
                  style={{ backgroundColor: currentUser.avatar_color || '#3b82f6' }}
                >
                  {currentUser.username.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    {currentUser.clan_tag && (
                      <span className="text-amber-400 font-mono font-bold text-sm">
                        [{currentUser.clan_tag}]
                      </span>
                    )}
                    <h2 className="text-lg font-bold font-mono text-white">
                      {currentUser.username}
                    </h2>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase border ${
                        getUserRole(currentUser) === 'admin'
                          ? 'bg-amber-950/60 border-amber-500 text-amber-300'
                          : getUserRole(currentUser) === 'moderator'
                          ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300'
                          : 'bg-blue-950/60 border-blue-500 text-blue-300'
                      }`}
                    >
                      {getUserRole(currentUser) === 'admin'
                        ? 'АДМИНИСТРАТОР'
                        : getUserRole(currentUser) === 'moderator'
                        ? 'МОДЕРАТОР'
                        : 'ИГРОК'}
                    </span>
                    <span className="px-1.5 py-0.5 bg-[#14161d] border border-[#2c303d] text-[10px] font-mono text-slate-400">
                      {currentUser.region === 'GLOBAL' ? 'GLOBAL' : 'RU-NODE'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">
                    {currentUser.bio || 'Пользователь Windy Calc'}
                  </p>
                </div>
              </div>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-1.5 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-800 text-rose-300 font-mono text-xs font-bold uppercase flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'ru' ? 'Выйти' : 'Logout'}</span>
                </button>
              )}
            </div>

            {getUserRole(currentUser) === 'moderator' && (
              <div className="mb-4 px-3 py-2 bg-emerald-950/30 border border-emerald-700/60 text-emerald-300 text-[11px] font-mono flex items-center gap-2">
                <Shield className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>
                  {lang === 'ru'
                    ? 'Права Модератора сообщества: редактирование и удаление любых карт, замеров, профилей оружия и комментариев в Мастерской (без доступа к кластеру БД и управлению аккаунтами).'
                    : 'Community Moderator: can edit and remove any workshop maps, missions, weapon profiles, and comments (no DB cluster or user account admin access).'}
                </span>
              </div>
            )}

            {/* Author Workshop Statistics Bar */}
            {currentUser.stats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5 font-mono">
                <div className="bg-[#14161d] border border-[#2c303d] p-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Публикаций:</span>
                  <b className="text-sm text-white">{currentUser.stats.totalItems}</b>
                </div>
                <div className="bg-[#14161d] border border-[#2c303d] p-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Карт / Оружия:</span>
                  <b className="text-sm text-blue-400">
                    {currentUser.stats.mapsCount} / {currentUser.stats.weaponsCount}
                  </b>
                </div>
                <div className="bg-[#14161d] border border-[#2c303d] p-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Получено лайков:</span>
                  <b className="text-sm text-rose-400 flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 fill-rose-500/30" />
                    {currentUser.stats.totalLikesReceived}
                  </b>
                </div>
                <div className="bg-[#14161d] border border-[#2c303d] p-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Загрузок работ:</span>
                  <b className="text-sm text-emerald-400">{currentUser.stats.totalDownloadsReceived}</b>
                </div>
              </div>
            )}

            {/* Cabinet Navigation Tabs */}
            <div className="flex flex-wrap bg-[#14161d] border border-[#2c303d] p-1 mb-5 text-xs font-mono gap-1">
              <button
                type="button"
                onClick={() => setCabinetTab('profile')}
                className={`flex-1 py-1.5 px-2 uppercase font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeCabinetTab === 'profile' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{lang === 'ru' ? 'Профиль' : 'Profile'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCabinetTab('security')}
                className={`flex-1 py-1.5 px-2 uppercase font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeCabinetTab === 'security' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Key className="w-3.5 h-3.5" />
                <span>{lang === 'ru' ? 'Пароль' : 'Security'}</span>
              </button>

              {isAdminUser(currentUser) && (
                <>
                  <button
                    type="button"
                    onClick={() => setCabinetTab('cluster')}
                    className={`flex-1 py-1.5 px-2 uppercase font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      activeCabinetTab === 'cluster' ? 'bg-amber-600 text-white' : 'text-amber-400 hover:text-amber-300'
                    }`}
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Кластер БД (Админ)' : 'DB Cluster (Admin)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCabinetTab('admin_users')}
                    className={`flex-1 py-1.5 px-2 uppercase font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      activeCabinetTab === 'admin_users' ? 'bg-emerald-600 text-white' : 'text-emerald-400 hover:text-emerald-300'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Игроки' : 'Users'}</span>
                  </button>
                </>
              )}
            </div>

            {/* TAB 1: PROFILE EDIT */}
            {activeCabinetTab === 'profile' && (
              <form onSubmit={handleProfileSave} className="space-y-4 text-xs font-mono">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Позывной (Логин):</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Клан-тэг (Отряд):</label>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="SSO / 75th / GRU"
                      value={clanTag}
                      onChange={(e) => setClanTag(e.target.value)}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-amber-400 font-bold focus:border-blue-500 focus:outline-none uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Региональный узел:</label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value as 'RU' | 'GLOBAL')}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="RU">Сервер #1 (РФ / Белый список)</option>
                      <option value="GLOBAL">Сервер #2 (Зарубежный / Global)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Основная игра:</label>
                    <select
                      value={preferredGame}
                      onChange={(e) => setPreferredGame(e.target.value)}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="Arma Reforger">Arma Reforger</option>
                      <option value="Arma 3">Arma 3</option>
                      <option value="DayZ">DayZ</option>
                      <option value="Squad">Squad</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Цвет эмблемы:</label>
                    <div className="flex items-center gap-2 pt-1">
                      {colorPalette.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatarColor(c)}
                          className={`w-6 h-6 border-2 transition-transform ${
                            avatarColor === c ? 'border-white scale-110' : 'border-transparent opacity-70'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">О себе:</label>
                  <textarea
                    rows={2}
                    placeholder="Любимые винтовки, дистанции..."
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>{loading ? 'Сохранение...' : 'Сохранить профиль'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: SECURITY / PASSWORD */}
            {cabinetTab === 'security' && (
              <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md text-xs font-mono">
                <div>
                  <label className="block text-slate-400 mb-1">Текущий пароль:</label>
                  <input
                    type="password"
                    required
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Новый пароль (мин. 8 символов):</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider"
                >
                  Обновить пароль
                </button>
              </form>
            )}

            {/* TAB 3: 3-SERVER CLUSTER ARCHITECTURE (ADMIN ONLY) */}
            {cabinetTab === 'cluster' && isAdminUser(currentUser) && renderClusterArchitecture()}

            {/* TAB 4: ADMIN USER MANAGEMENT */}
            {cabinetTab === 'admin_users' && isAdminUser(currentUser) && (
              <div className="space-y-3 text-xs font-mono">
                <div className="text-slate-400 text-[11px]">
                  Управление аккаунтами и ролями единой базы данных ({adminUsers.length} бойцов):
                </div>
                <div className="overflow-x-auto border border-[#2c303d]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#14161d] text-slate-400 border-b border-[#2c303d]">
                      <tr>
                        <th className="p-2">Позывной</th>
                        <th className="p-2">Клан</th>
                        <th className="p-2">Узел</th>
                        <th className="p-2">Роль</th>
                        <th className="p-2">Работ</th>
                        <th className="p-2 text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2c303d]">
                      {adminUsers.map((u) => {
                        const userRole = getUserRole(u);
                        return (
                          <tr key={u.id} className="hover:bg-[#14161d]/60">
                            <td className="p-2 font-bold text-slate-100">{u.username}</td>
                            <td className="p-2 text-amber-400">{u.clan_tag ? `[${u.clan_tag}]` : '-'}</td>
                            <td className="p-2 text-slate-400">{u.region || 'RU'}</td>
                            <td className="p-2">
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-bold uppercase border ${
                                  userRole === 'admin'
                                    ? 'bg-amber-950 text-amber-300 border-amber-600/50'
                                    : userRole === 'moderator'
                                    ? 'bg-emerald-950 text-emerald-300 border-emerald-600/50'
                                    : 'bg-[#14161d] text-blue-300 border-[#2c303d]'
                                }`}
                              >
                                {userRole.toUpperCase()}
                              </span>
                            </td>
                            <td className="p-2 text-slate-300">{u.stats?.totalItems || 0}</td>
                            <td className="p-2 text-right">
                              {u.id !== currentUser.id && (
                                <div className="inline-flex items-center justify-end gap-2">
                                  <select
                                    value={userRole}
                                    onChange={(e) => {
                                      const nextRole = e.target.value as UserRole;
                                      if (nextRole !== userRole) {
                                        setConfirmAction({
                                          type: 'set_role',
                                          targetRole: nextRole,
                                          user: u,
                                        });
                                      }
                                    }}
                                    aria-label={`Роль пользователя ${u.username}`}
                                    className="bg-[#14161d] border border-[#3a3f52] text-slate-200 px-2 py-0.5 text-[11px] font-mono focus:outline-none focus:border-blue-500"
                                  >
                                    <option value="player">Player</option>
                                    <option value="moderator">Moderator</option>
                                    <option value="admin">Admin</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({
                                        type: 'delete_user',
                                        user: u,
                                      })
                                    }
                                    className="px-2 py-0.5 bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800 transition-colors"
                                  >
                                    Удалить
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ================================================================ */
          /* CASE 2: GUEST LOGIN / REGISTER / CLUSTER TOPOLOGY PREVIEW        */
          /* ================================================================ */
          <div>
            <div className="mb-4 pr-12">
              <div className="text-[10px] font-mono uppercase tracking-widest text-blue-400 mb-1">
                {lang === 'ru' ? 'АККАУНТ И СООБЩЕСТВО' : 'ACCOUNT & COMMUNITY'}
              </div>
              <h2 className="text-xl font-bold font-mono tracking-wider text-slate-100 uppercase">
                {guestTab === 'login'
                  ? (lang === 'ru' ? 'ВХОД В АККАУНТ' : 'ACCOUNT LOGIN')
                  : (lang === 'ru' ? 'РЕГИСТРАЦИЯ' : 'REGISTER')}
              </h2>
            </div>

            {/* Tab Toggle */}
            <div className="flex bg-[#14161d] border border-[#2c303d] p-1 mb-5 text-xs font-mono">
              <button
                type="button"
                onClick={() => { setGuestTab('login'); setError(null); }}
                className={`flex-1 py-1.5 uppercase tracking-wider font-bold transition-colors ${
                  guestTab === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'ru' ? 'Вход' : 'Login'}
              </button>
              <button
                type="button"
                onClick={() => { setGuestTab('register'); setError(null); }}
                className={`flex-1 py-1.5 uppercase tracking-wider font-bold transition-colors ${
                  guestTab === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'ru' ? 'Регистрация' : 'Register'}
              </button>
            </div>

            <form onSubmit={handleGuestSubmit} className="space-y-3.5 text-xs font-mono">
              {/* Username / Callsign */}
              <div>
                <label className="block text-slate-400 mb-1 uppercase tracking-wider">
                  {lang === 'ru' ? 'Позывной (Логин):' : 'Callsign (Username):'}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ru' ? 'Например: Ghost_Viper' : 'E.g. Ghost_Viper'}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] pl-9 pr-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-slate-400 mb-1 uppercase tracking-wider">
                  {lang === 'ru' ? 'Пароль:' : 'Password:'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={guestTab === 'register' ? 8 : 1}
                    maxLength={128}
                    placeholder={guestTab === 'register' ? 'Минимум 8 символов' : '••••••••'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] pl-9 pr-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Extended fields on Register */}
              {guestTab === 'register' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Клан-тэг (необяз.):</label>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="SSO / 75th"
                      value={clanTag}
                      onChange={(e) => setClanTag(e.target.value)}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-amber-400 font-bold uppercase focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Сервер / Регион:</label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value as 'RU' | 'GLOBAL')}
                      className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      <option value="RU">RU (Сервер #1 РФ)</option>
                      <option value="GLOBAL">GLOBAL (Сервер #2)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-mono uppercase tracking-wider font-bold transition-colors flex items-center justify-center gap-2 border border-blue-400/40 shadow-sm"
              >
                <Check className="w-4 h-4" />
                <span>
                  {loading
                    ? 'ПРОВЕРКА...'
                    : guestTab === 'login'
                    ? (lang === 'ru' ? 'Войти' : 'Sign In')
                    : (lang === 'ru' ? 'Создать аккаунт' : 'Create Account')}
                </span>
              </button>
            </form>
          </div>
        )}

        {/* ================================================================ */}
        {/* CONFIRMATION WARNING MODAL FOR ADMIN USER ACTIONS                 */}
        {/* ================================================================ */}
        {confirmAction && (
          <div
            className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 font-mono select-none"
            onClick={() => !actionLoading && setConfirmAction(null)}
          >
            <div
              className={`bg-[#191b22] border-2 ${
                confirmAction.type === 'delete_user'
                  ? 'border-rose-500'
                  : confirmAction.targetRole === 'moderator'
                  ? 'border-emerald-500'
                  : 'border-amber-500'
              } w-full max-w-md p-5 shadow-2xl relative text-slate-100 animate-in fade-in zoom-in-95 duration-150`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3 mb-4">
                <div
                  className={`p-2.5 border shrink-0 ${
                    confirmAction.type === 'delete_user'
                      ? 'bg-rose-950/80 border-rose-600 text-rose-400'
                      : confirmAction.targetRole === 'moderator'
                      ? 'bg-emerald-950/80 border-emerald-600 text-emerald-400'
                      : 'bg-amber-950/80 border-amber-600 text-amber-400'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                    {confirmAction.type === 'delete_user'
                      ? 'Внимание: Безвозвратное удаление аккаунта'
                      : confirmAction.targetRole === 'admin'
                      ? 'Предупреждение: Выдача прав Администратора'
                      : confirmAction.targetRole === 'moderator'
                      ? 'Назначение Модератора сообщества'
                      : 'Перевод в статус обычного Игрока'}
                  </h3>
                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                    {confirmAction.type === 'delete_user' ? (
                      <>
                        Вы точно уверены, что хотите навсегда удалить аккаунт{' '}
                        <b className="text-rose-400">{confirmAction.user.username}</b> из базы данных? Это действие необратимо, аккаунт и связанные данные будут стёрты.
                      </>
                    ) : confirmAction.targetRole === 'admin' ? (
                      <>
                        Вы уверены, что хотите назначить пользователю{' '}
                        <b className="text-amber-400">{confirmAction.user.username}</b> права Администратора? Он получит
                        полный доступ к управлению всей базой данных, серверам, кластеру и аккаунтам.
                      </>
                    ) : confirmAction.targetRole === 'moderator' ? (
                      <>
                        Назначить пользователя{' '}
                        <b className="text-emerald-400">{confirmAction.user.username}</b> Модератором сообщества? Он
                        сможет редактировать и удалять любые публикации (карты, оружие, замеры) и комментарии в
                        Мастерской, но не получит доступ к кластеру БД и управлению аккаунтами.
                      </>
                    ) : (
                      <>
                        Перевести пользователя{' '}
                        <b className="text-blue-400">{confirmAction.user.username}</b> в статус обычного Игрока (Player)?
                        Все права Модератора и Администратора будут сняты.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2c303d]">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setConfirmAction(null)}
                  className="px-3.5 py-1.5 bg-[#14161d] hover:bg-[#252834] border border-[#2c303d] text-slate-400 hover:text-slate-200 text-xs font-bold uppercase transition-colors"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleExecuteConfirmAction}
                  className={`px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                    confirmAction.type === 'delete_user'
                      ? 'bg-rose-700 hover:bg-rose-600 text-white border border-rose-500'
                      : confirmAction.targetRole === 'admin'
                      ? 'bg-amber-600 hover:bg-amber-500 text-black font-black border border-amber-400'
                      : confirmAction.targetRole === 'moderator'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold border border-emerald-400'
                      : 'bg-blue-700 hover:bg-blue-600 text-white font-bold border border-blue-500'
                  }`}
                >
                  {actionLoading ? (
                    <span>Выполнение...</span>
                  ) : confirmAction.type === 'delete_user' ? (
                    <span>Да, удалить аккаунт</span>
                  ) : (
                    <span>Да, изменить роль</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
