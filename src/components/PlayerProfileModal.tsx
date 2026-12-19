import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Eye,
  EyeOff,
  Film,
  Flame,
  Lock,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getCharacterById } from '../game/characters';
import { getCosmeticById } from '../game/cosmetics';
import { ProfileFrameOverlay } from './ProfileFrameOverlay';
import { getNextRankTier, getRankByPoints, getTitleById, TITLES_CATALOG } from '../game/ranks';
import { ACHIEVEMENTS } from '../game/shopData';
import { getSkinById, MAX_SHOWCASE_SKINS, sanitizeShowcaseSkins, SKIN_BALANCE } from '../game/skins';
import { socialClient } from '../game/socialClient';
import { ComboHighlightClip, PublicPlayerProfile, SaveData } from '../game/types';
import { CanvasCharacterPreview } from './CanvasCharacterPreview';
import { ComboHighlightModal } from './ComboHighlightModal';
import { RankBadgeCanvas } from './RankBadgeCanvas';

interface PlayerProfileModalProps {
  target: { userId?: string; username?: string } | null;
  saveData: SaveData;
  isInRoom: boolean;
  onUpdateSaveData?: (updater: (prev: SaveData) => SaveData) => void;
  onClose: () => void;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  target,
  saveData,
  isInRoom,
  onUpdateSaveData,
  onClose,
}) => {
  const [socialState, setSocialState] = useState(() => socialClient.getState());
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [editingShowcase, setEditingShowcase] = useState(false);
  const [activeClip, setActiveClip] = useState<ComboHighlightClip | null>(null);
  const [loadingClipId, setLoadingClipId] = useState<string | null>(null);

  useEffect(() => {
    return socialClient.subscribe(setSocialState);
  }, []);

  const isSelf =
    Boolean(target) &&
    Boolean(socialState.user) &&
    ((target?.userId && target.userId === socialState.user?.id) ||
      (!target?.userId && target?.username?.toLowerCase() === socialState.user?.username.toLowerCase()));

  useEffect(() => {
    if (!target) return;
    let active = true;
    setLoading(true);
    setError(null);
    setActionMsg(null);
    socialClient.getPublicProfile(target).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok && res.publicProfile) {
        setProfile(res.publicProfile);
      } else {
        setError(res.error || 'Không tải được hồ sơ người chơi.');
      }
    });
    return () => {
      active = false;
    };
  }, [target?.userId, target?.username]);

  if (!target) return null;

  const isAlreadyFriend =
    Boolean(profile?.userId) && socialState.friends.some((f) => f.id === profile?.userId);
  const isOutgoing =
    Boolean(profile?.userId) && socialState.outgoing.some((o) => o.id === profile?.userId);

  const handleToggleHidden = async () => {
    if (!profile || !isSelf) return;
    const nextHidden = !profile.profileHidden;
    const res = await socialClient.updateProfileSettings({ profileHidden: nextHidden });
    if (res.ok && res.publicProfile) {
      setProfile(res.publicProfile);
      onUpdateSaveData?.((prev) => ({ ...prev, profileHidden: nextHidden }));
      setActionMsg(nextHidden ? 'Đã bật ẩn hồ sơ công khai.' : 'Đã mở hiển thị hồ sơ công khai.');
    } else {
      setActionMsg(res.error || 'Không thể cập nhật cài đặt.');
    }
  };

  const handleSelectTitle = async (titleId: string) => {
    if (!profile || !isSelf) return;
    const res = await socialClient.updateProfileSettings({ equippedTitle: titleId });
    if (res.ok && res.publicProfile) {
      setProfile(res.publicProfile);
      onUpdateSaveData?.((prev) => ({ ...prev, equippedTitle: titleId }));
      setActionMsg(`Đã trang bị danh hiệu "${getTitleById(titleId).name}".`);
    } else {
      setActionMsg(res.error || 'Không thể đổi danh hiệu.');
    }
  };

  const handleAddFriend = async () => {
    if (!profile) return;
    const res = await socialClient.requestFriend(profile.username);
    setActionMsg(res.message || res.error || null);
  };

  const handleInviteRoom = async () => {
    if (!profile) return;
    const res = await socialClient.inviteFriend(profile.userId);
    setActionMsg(res.message || res.error || null);
  };

  const handleToggleShowcaseSkin = async (skinId: string) => {
    if (!profile || !isSelf) return;
    const current = sanitizeShowcaseSkins(profile.showcaseSkins || saveData.showcaseSkins, saveData.ownedSkins);
    let next: string[];
    if (current.includes(skinId)) {
      next = current.filter((id) => id !== skinId);
    } else if (current.length >= MAX_SHOWCASE_SKINS) {
      setActionMsg(`Chỉ được chọn tối đa ${MAX_SHOWCASE_SKINS} skin để trưng bày trên hồ sơ.`);
      return;
    } else {
      next = [...current, skinId];
    }
    const res = await socialClient.updateProfileSettings({ showcaseSkins: next });
    if (res.ok && res.publicProfile) {
      setProfile(res.publicProfile);
      onUpdateSaveData?.((prev) => ({ ...prev, showcaseSkins: next }));
      setActionMsg(
        next.length === 0
          ? 'Đã gỡ toàn bộ skin trưng bày.'
          : `Đã cập nhật bộ skin flex (${next.length}/${MAX_SHOWCASE_SKINS}).`
      );
    } else {
      setActionMsg(res.error || 'Không thể cập nhật skin trưng bày.');
    }
  };

  const handleWatchComboClip = async (matchId: string) => {
    if (!profile || loadingClipId) return;
    setLoadingClipId(matchId);
    setActionMsg(null);
    const res = await socialClient.getMatchComboClip(matchId, profile.userId);
    setLoadingClipId(null);
    if (res.ok && res.comboClip) {
      setActiveClip(res.comboClip);
    } else {
      setActionMsg(res.error || 'Trận đấu này chưa có clip Best Combo.');
    }
  };

  const displayedShowcaseIds = isSelf
    ? sanitizeShowcaseSkins(profile?.showcaseSkins ?? saveData.showcaseSkins, saveData.ownedSkins)
    : (profile?.showcaseSkins || []).slice(0, MAX_SHOWCASE_SKINS);

  const displayedRankPoints = isSelf
    ? (socialState.cloudProfile?.rankPoints ?? profile?.rankPoints ?? saveData.rankPoints ?? 0)
    : (profile?.rankPoints ?? 0);
  const rankTier = getRankByPoints(displayedRankPoints);
  const nextTier = isSelf || profile ? getNextRankTier(displayedRankPoints) : null;
  const titleDef = getTitleById(profile?.equippedTitle);
  const favChar = profile?.favoriteChar ? getCharacterById(profile.favoriteChar.charId) : null;
  const equippedFrame = getCosmeticById(
    isSelf ? (saveData.equippedProfileFrame ?? profile?.equippedProfileFrame) : profile?.equippedProfileFrame
  );

  const formatRaidMs = (ms: number | null) => {
    if (!ms || ms <= 0) return 'Chưa có';
    const sec = Math.floor(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}p ${s.toString().padStart(2, '0')}s`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5">
      <div
        className={`relative w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl border bg-[#0F131F] shadow-2xl ${
          equippedFrame?.frameClass || 'border-white/15'
        }`}
      >
        <div className="relative">
        <ProfileFrameOverlay effect={equippedFrame?.discordEffect} />
        {equippedFrame?.frameBadge && (
          <div className="relative z-[2] flex justify-center pt-2 -mb-2">
            <span
              className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-widest border border-white/20"
              style={{ backgroundColor: `${equippedFrame.primaryColor}25`, color: equippedFrame.primaryColor }}
            >
              Khung: {equippedFrame.frameBadge}
            </span>
          </div>
        )}
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0F131F]/95 px-4 sm:px-6 py-4 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <RankBadgeCanvas points={displayedRankPoints} size={46} animate />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-white truncate">
                  {profile?.username || target.username || 'Hồ Sơ Người Chơi'}
                </h2>
                {profile && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border"
                    style={{
                      color: titleDef.color,
                      borderColor: `${titleDef.color}55`,
                      backgroundColor: `${titleDef.color}18`,
                    }}
                  >
                    <Sparkles className="w-3 h-3" />
                    {titleDef.name}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                <span style={{ color: rankTier.color }} className="font-bold">
                  Rank {rankTier.name} · {displayedRankPoints} RP
                </span>
                {nextTier && (
                  <span className="text-slate-500">
                    (Cần {Math.max(0, nextTier.minPoints - displayedRankPoints)} RP → {nextTier.name})
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 active:scale-90 text-slate-300 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {loading && (
            <div className="py-12 text-center text-sm text-slate-400">
              Đang tải hồ sơ từ máy chủ...
            </div>
          )}

          {error && !loading && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200 flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 text-rose-400" />
              {error}
            </div>
          )}

          {actionMsg && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs font-semibold text-sky-200">
              {actionMsg}
            </div>
          )}

          {!loading && profile && (
            <>
              {/* Self controls or Social actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                {isSelf ? (
                  <>
                    <div className="text-xs text-slate-300">
                      <span className="font-bold text-white">Chế độ công khai:</span>{' '}
                      {profile.profileHidden ? 'Đang ẩn với người lạ' : 'Hiển thị cho mọi người'}
                    </div>
                    <button
                      onClick={() => void handleToggleHidden()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border transition active:scale-95 ${
                        profile.profileHidden
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      }`}
                    >
                      {profile.profileHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {profile.profileHidden ? 'Đang Ẩn Hồ Sơ' : 'Đang Công Khai'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-xs text-slate-400">
                      Tương tác người chơi
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {socialState.user && !isAlreadyFriend && (
                        <button
                          onClick={() => void handleAddFriend()}
                          disabled={isOutgoing}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition active:scale-95"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {isOutgoing ? 'Đã gửi lời mời' : 'Kết bạn'}
                        </button>
                      )}
                      {socialState.user && isAlreadyFriend && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1.5 text-xs font-bold text-emerald-300">
                          <Users className="w-3.5 h-3.5" /> Bạn bè
                        </span>
                      )}
                      {socialState.user && isAlreadyFriend && isInRoom && (
                        <button
                          onClick={() => void handleInviteRoom()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition active:scale-95"
                        >
                          <Swords className="w-3.5 h-3.5" /> Mời vào phòng
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {profile.profileHidden && !isSelf ? (
                <div className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-8 text-center space-y-2">
                  <Lock className="w-8 h-8 text-slate-500 mx-auto" />
                  <p className="text-sm font-bold text-slate-200">
                    Người chơi này đang ẩn chi tiết hồ sơ công khai
                  </p>
                  <p className="text-xs text-slate-400">
                    Chỉ hiển thị Rank hiện tại và Danh hiệu đang đeo.
                  </p>
                </div>
              ) : (
                <>
                  {/* Top Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">Thắng / Thua</div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-white">
                        <span className="text-emerald-400">{profile.wins}</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-rose-400">{profile.losses}</span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">Tỉ Lệ Thắng</div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-sky-400">
                        {profile.winrate}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">Combo Cao Nhất</div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-amber-400 flex items-center gap-1">
                        <Flame className="w-4 h-4" />
                        {profile.highestCombo} HIT
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-3">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">Raid Clear Nhanh</div>
                      <div className="mt-1 font-mono text-sm font-extrabold text-purple-300 flex items-center gap-1">
                        <Clock className="w-4 h-4" />
                        {formatRaidMs(profile.fastestRaidMs)}
                      </div>
                    </div>
                  </div>

                  {/* Favorite Character */}
                  {favChar && profile.favoriteChar && (
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-3.5 flex items-center gap-4">
                      <div className="rounded-xl border border-white/10 bg-black/30 p-1.5 shrink-0">
                        <CanvasCharacterPreview
                          charId={favChar.id}
                          skinId={isSelf ? saveData.equippedSkins?.[favChar.id] : null}
                          width={72}
                          height={72}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          Nhân vật yêu thích
                        </div>
                        <div className="font-display text-lg font-extrabold uppercase text-white truncate">
                          {favChar.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                          <span>Số trận: <b className="text-white">{profile.favoriteChar.matches}</b></span>
                          <span>Thắng: <b className="text-emerald-400">{profile.favoriteChar.wins}</b></span>
                          <span>Winrate: <b className="text-sky-400">{profile.favoriteChar.winrate}%</b></span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Showcase Skins (Flex up to 3 skins) */}
                  {(displayedShowcaseIds.length > 0 || isSelf) && (
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-rose-400" />
                          Skin Trưng Bày ({displayedShowcaseIds.length}/{MAX_SHOWCASE_SKINS})
                        </h3>
                        {isSelf && (
                          <button
                            type="button"
                            onClick={() => setEditingShowcase((v) => !v)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-white transition active:scale-95"
                          >
                            {editingShowcase ? 'Đóng chọn skin' : 'Chọn Skin Flex'}
                          </button>
                        )}
                      </div>

                      {displayedShowcaseIds.length === 0 ? (
                        <div className="text-xs text-slate-500 italic">
                          Chưa chọn skin nào để flex. Bấm &quot;Chọn Skin Flex&quot; để trưng bày tối đa {MAX_SHOWCASE_SKINS} skin bạn sở hữu.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {displayedShowcaseIds.map((sid) => {
                            const skin = getSkinById(sid);
                            if (!skin) return null;
                            const ch = getCharacterById(skin.charId);
                            const rMeta = SKIN_BALANCE.RARITY_META[skin.rarity];
                            return (
                              <div
                                key={sid}
                                className="rounded-xl border bg-[#0B0D14]/85 p-2.5 flex flex-col items-center text-center gap-1.5 relative"
                                style={{ borderColor: `${rMeta.color}66` }}
                              >
                                <span
                                  className="text-[9.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border"
                                  style={{
                                    color: rMeta.color,
                                    borderColor: `${rMeta.color}55`,
                                    backgroundColor: `${rMeta.color}18`,
                                  }}
                                >
                                  {rMeta.label}
                                </span>
                                <CanvasCharacterPreview
                                  charId={skin.charId}
                                  skinId={skin.id}
                                  width={68}
                                  height={68}
                                />
                                <div className="min-w-0 w-full">
                                  <div
                                    className="font-display text-sm font-extrabold uppercase truncate"
                                    style={{ color: rMeta.color }}
                                  >
                                    {skin.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">{ch.name}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {isSelf && editingShowcase && (
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="text-[11px] text-slate-400">
                            Chọn tối đa <b className="text-white">{MAX_SHOWCASE_SKINS}</b> skin bạn đang sở hữu để hiển thị công khai trên hồ sơ:
                          </div>
                          {saveData.ownedSkins.length === 0 ? (
                            <div className="text-xs text-slate-500 italic">
                              Bạn chưa sở hữu skin nào. Hãy quay Gacha trong Cửa Hàng!
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                              {saveData.ownedSkins.map((sid) => {
                                const skin = getSkinById(sid);
                                if (!skin) return null;
                                const rMeta = SKIN_BALANCE.RARITY_META[skin.rarity];
                                const selected = displayedShowcaseIds.includes(sid);
                                const blocked = !selected && displayedShowcaseIds.length >= MAX_SHOWCASE_SKINS;
                                return (
                                  <button
                                    key={sid}
                                    type="button"
                                    disabled={blocked}
                                    onClick={() => void handleToggleShowcaseSkin(sid)}
                                    className={`text-left rounded-lg border p-2 transition flex items-center gap-2 ${
                                      selected
                                        ? 'border-rose-400 bg-rose-500/15'
                                        : blocked
                                          ? 'border-white/5 bg-black/25 opacity-40 cursor-not-allowed'
                                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div
                                        className="text-[11px] font-bold truncate"
                                        style={{ color: rMeta.color }}
                                      >
                                        {skin.name}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {rMeta.label}
                                      </div>
                                    </div>
                                    {selected && <Check className="w-3.5 h-3.5 text-rose-300 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Self Title Selector */}
                  {isSelf && (
                    <div className="rounded-xl border border-white/10 bg-[#141926] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-amber-400" /> Chọn Danh Hiệu Hiển Thị
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          {profile.unlockedTitles.length}/{TITLES_CATALOG.length} đã mở
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {TITLES_CATALOG.map((t) => {
                          const unlocked = profile.unlockedTitles.includes(t.id);
                          const equipped = profile.equippedTitle === t.id;
                          return (
                            <button
                              key={t.id}
                              disabled={!unlocked}
                              onClick={() => void handleSelectTitle(t.id)}
                              className={`text-left rounded-lg border px-3 py-2 transition active:scale-[0.98] ${
                                equipped
                                  ? 'border-amber-400 bg-amber-500/15'
                                  : unlocked
                                    ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                                    : 'border-white/5 bg-black/25 opacity-45 cursor-not-allowed'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold" style={{ color: unlocked ? t.color : '#94A3B8' }}>
                                  {t.name}
                                </span>
                                {equipped ? (
                                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                ) : !unlocked ? (
                                  <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                                ) : null}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">
                                {t.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Unlocked Achievements */}
                  <div className="rounded-xl border border-white/10 bg-[#141926] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 text-yellow-400" /> Thành Tựu Đã Mở Khóa
                      </h3>
                      <span className="text-xs font-mono font-bold text-amber-300">
                        {profile.unlockedAchievements.length}/{ACHIEVEMENTS.length}
                      </span>
                    </div>
                    {profile.unlockedAchievements.length === 0 ? (
                      <div className="text-xs text-slate-500 italic">Chưa mở khóa thành tựu nào trên máy chủ.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {profile.unlockedAchievements.map((aid) => {
                          const def = ACHIEVEMENTS.find((a) => a.id === aid);
                          if (!def) return null;
                          return (
                            <span
                              key={aid}
                              title={def.description}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-400/25 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200"
                            >
                              <Trophy className="w-3 h-3 text-amber-400" />
                              {def.title}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Recent Verified Matches */}
                  <div className="rounded-xl border border-white/10 bg-[#141926] p-4 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Trận Đấu Gần Nhất (Xác Thực Server)
                    </h3>
                    {profile.recentMatches.length === 0 ? (
                      <div className="text-xs text-slate-500 italic">Chưa có dữ liệu trận đấu nào.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {profile.recentMatches.slice(0, 6).map((m) => {
                          const c1 = getCharacterById(m.charId);
                          const c2 = getCharacterById(m.oppCharId);
                          return (
                            <div
                              key={m.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/25 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold text-[10px] uppercase ${
                                    m.won
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {m.won ? 'THẮNG' : 'THUA'}
                                </span>
                                <span className="font-semibold text-white truncate">
                                  {c1.name} vs {c2.name}
                                </span>
                                {m.isRaid && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-bold">
                                    RAID
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-mono text-slate-400 shrink-0">
                                <span>{m.maxCombo} Hit</span>
                                <span>{m.durationSec}s</span>
                                {m.hasBestCombo && (
                                  <button
                                    type="button"
                                    disabled={loadingClipId === m.id}
                                    onClick={() => void handleWatchComboClip(m.id)}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-0.5 text-[10px] font-sans font-bold text-amber-200 transition active:scale-95 disabled:opacity-60"
                                    title={
                                      m.bestComboHits
                                        ? `Xem Best Combo (${m.bestComboHits} Hits · ${m.bestComboDamage || 0} DMG)`
                                        : 'Xem Best Combo'
                                    }
                                  >
                                    <Film className="w-3 h-3 text-amber-300" />
                                    {loadingClipId === m.id ? 'Đang tải...' : 'Combo'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
        </div>
      </div>

      {activeClip && (
        <ComboHighlightModal
          clips={[activeClip]}
          graphicsQuality={saveData.settings.graphicsQuality}
          onClose={() => setActiveClip(null)}
        />
      )}
    </div>
  );
};
