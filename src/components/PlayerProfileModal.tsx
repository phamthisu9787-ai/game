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
  Search,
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
import { NameplateArt } from './NameplateCard';
import { ProfileFrameOverlay } from './ProfileFrameOverlay';
import { getNextRankTier, getRankByPoints, getTitleById, TITLES_CATALOG } from '../game/ranks';
import { ACHIEVEMENTS } from '../game/shopData';
import { getSkinById, MAX_SHOWCASE_SKINS, sanitizeShowcaseSkins, SKIN_BALANCE } from '../game/skins';
import { socialClient } from '../game/socialClient';
import { ComboHighlightClip, ProfileVisibility, PublicPlayerProfile, SaveData, SkinRarity } from '../game/types';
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
  const [showcaseSort, setShowcaseSort] = useState<'rarity_desc' | 'rarity_asc' | 'name_asc' | 'char_asc'>('rarity_desc');
  const [showcaseRarityFilter, setShowcaseRarityFilter] = useState<'all' | SkinRarity>('all');
  const [showcaseSearch, setShowcaseSearch] = useState('');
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

  useEffect(() => {
    if (!target || activeClip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, activeClip, onClose]);

  if (!target) return null;

  const isAlreadyFriend =
    Boolean(profile?.userId) && socialState.friends.some((f) => f.id === profile?.userId);
  const isOutgoing =
    Boolean(profile?.userId) && socialState.outgoing.some((o) => o.id === profile?.userId);

  const currentVisibility: ProfileVisibility =
    profile?.profileVisibility === 'friends' || profile?.profileVisibility === 'private'
      ? profile.profileVisibility
      : profile?.profileHidden
        ? 'private'
        : 'public';

  const handleSetVisibility = async (nextVis: ProfileVisibility) => {
    if (!profile || !isSelf) return;
    const nextHidden = nextVis !== 'public';
    const res = await socialClient.updateProfileSettings({
      profileVisibility: nextVis,
      profileHidden: nextHidden,
    });
    if (res.ok && res.publicProfile) {
      setProfile(res.publicProfile);
      onUpdateSaveData?.((prev) => ({
        ...prev,
        profileVisibility: nextVis,
        profileHidden: nextHidden,
      }));
      setActionMsg(
        nextVis === 'public'
          ? 'Hồ sơ hiện đang Công khai cho mọi người.'
          : nextVis === 'friends'
            ? 'Đã chuyển sang chế độ Riêng tư — Chỉ bạn bè được xem.'
            : 'Đã chuyển sang chế độ Ẩn hoàn toàn với người khác.'
      );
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
      setActionMsg(`Chỉ được chọn tối đa ${MAX_SHOWCASE_SKINS} skin để trưng bày. Hãy bấm nút × trên skin đang flex để bỏ chọn trước!`);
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
          ? 'Đã gỡ toàn bộ skin flex.'
          : current.includes(skinId)
            ? `Đã bỏ chọn skin flex (${next.length}/${MAX_SHOWCASE_SKINS}).`
            : `Đã cập nhật bộ skin flex (${next.length}/${MAX_SHOWCASE_SKINS}).`
      );
    } else {
      setActionMsg(res.error || 'Không thể cập nhật skin trưng bày.');
    }
  };

  const handleClearShowcaseSkins = async () => {
    if (!profile || !isSelf) return;
    const res = await socialClient.updateProfileSettings({ showcaseSkins: [] });
    if (res.ok && res.publicProfile) {
      setProfile(res.publicProfile);
      onUpdateSaveData?.((prev) => ({ ...prev, showcaseSkins: [] }));
      setActionMsg('Đã bỏ chọn toàn bộ skin flex để bạn chọn skin khác!');
    } else {
      setActionMsg(res.error || 'Không thể gỡ skin trưng bày.');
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
      setActionMsg(res.error || 'Trận đấu này chưa có clip gần K.O.');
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
  const equippedNameplate = getCosmeticById(
    isSelf ? (saveData.equippedNameplate ?? profile?.equippedNameplate) : profile?.equippedNameplate
  );

  const formatRaidMs = (ms: number | null) => {
    if (!ms || ms <= 0) return 'Chưa có';
    const sec = Math.floor(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}p ${s.toString().padStart(2, '0')}s`;
  };

  const isOuterBorderFrame =
    equippedFrame?.discordEffect === 'holly_garland' ||
    equippedFrame?.discordEffect === 'silver_briar' ||
    equippedFrame?.discordEffect === 'mythical_exclusive';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm ${
        isOuterBorderFrame ? 'px-5 py-9 sm:px-9 sm:py-11' : 'p-3 sm:p-5'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !activeClip) {
          onClose();
        }
      }}
    >
      {/* Non-clipping outer wrapper so border frames wrap around the popup edges and sit above the popup */}
      <div
        className={`relative flex flex-col w-full max-w-2xl ${
          isOuterBorderFrame ? 'max-h-[82dvh]' : 'max-h-[92dvh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`relative flex flex-col w-full min-h-0 flex-1 overflow-hidden rounded-2xl border bg-[#0F131F] shadow-2xl ${
            equippedFrame?.frameClass || 'border-white/15'
          }`}
        >
          {/* Interior overlays stay clipped inside the popup */}
          {!isOuterBorderFrame && (
            <ProfileFrameOverlay effect={equippedFrame?.discordEffect} zIndexClass="z-[25]" />
          )}

        {/* Fixed top header (flush to top edge, zero gap!) */}
        <div className="relative z-10 shrink-0 border-b border-white/10 bg-[#0F131F]/95 px-4 sm:px-6 pt-3.5 pb-4 overflow-hidden">
          {equippedNameplate?.nameplateStyle && (
            <NameplateArt style={equippedNameplate.nameplateStyle} className="opacity-85" />
          )}
          <div className="relative z-[1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <RankBadgeCanvas points={displayedRankPoints} size={46} animate />
            <div className="min-w-0">
              {equippedFrame?.frameBadge && (
                <div className="mb-1">
                  <span
                    className="inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest border border-white/25 backdrop-blur-xs"
                    style={{ backgroundColor: `${equippedFrame.primaryColor}28`, color: equippedFrame.primaryColor }}
                  >
                    Khung: {equippedFrame.frameBadge}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-white truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                  {profile?.username || target.username || 'Hồ Sơ Người Chơi'}
                </h2>
                {profile &&
                  (titleDef.nameplateStyle === 'mythical_exclusive' ? (
                    <span className="mythical-nameplate inline-flex items-center gap-1.5 rounded-lg pl-2.5 pr-9 py-1 text-[11px] font-bold tracking-wide text-slate-50 border">
                      <svg
                        viewBox="0 0 180 34"
                        preserveAspectRatio="xMaxYMax slice"
                        className="pointer-events-none absolute inset-0 w-full h-full"
                        fill="none"
                      >
                        {/* Trailing vines along bottom & right edge */}
                        <path
                          d="M65 32 C95 20, 128 34, 152 22 C164 16, 174 22, 180 14"
                          stroke="#68AD87"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                        <path
                          d="M148 34 C162 24, 170 10, 176 0"
                          stroke="#7AB893"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                        />
                        {/* Pointed sage leaves */}
                        <path d="M128 32 C133 22, 145 20, 150 28 C142 32, 134 34, 128 32 Z" fill="#5E9E7B" />
                        <path d="M152 24 C158 14, 169 12, 174 20 C166 24, 158 26, 152 24 Z" fill="#77B894" />
                        <path d="M164 12 C166 4, 174 2, 179 8 C173 12, 168 14, 164 12 Z" fill="#4D8868" />
                        <path d="M98 33 C102 26, 111 25, 114 31 C108 33, 102 34, 98 33 Z" fill="#4D8868" />
                        {/* Cream-white lily & daisy blossoms */}
                        <g transform="translate(158 15)">
                          <circle r="4.5" fill="#FEFCE8" fillOpacity="0.92" />
                          <circle r="2" fill="#FDE047" />
                        </g>
                        <g transform="translate(136 27)">
                          <circle r="3.4" fill="#FEF9C3" fillOpacity="0.95" />
                          <circle r="1.4" fill="#FACC15" />
                        </g>
                        <path d="M165 5 L173 0 L174 9 Z" fill="#FEF9C3" fillOpacity="0.9" />
                        {/* 4-point white star sparkle + pollen dots */}
                        <path
                          d="M118 14 L119.3 18.7 L124 20 L119.3 21.3 L118 26 L116.7 21.3 L112 20 L116.7 18.7 Z"
                          fill="#FFFFFF"
                        />
                        <circle cx="94" cy="9" r="1" fill="#FEF9C3" fillOpacity="0.85" />
                        <circle cx="142" cy="8" r="1.1" fill="#FEF9C3" fillOpacity="0.9" />
                        <circle cx="108" cy="24" r="0.8" fill="#DCFCE7" fillOpacity="0.8" />
                      </svg>
                      <span className="relative z-[1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
                        {titleDef.name}
                      </span>
                    </span>
                  ) : (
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
                  ))}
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
            className="relative z-[30] p-2 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-white/15 active:scale-90 text-slate-200 transition shadow-md"
          >
            <X className="w-5 h-5" />
          </button>
          </div>
        </div>

        {/* Scrollable body underneath the fixed header */}
        <div className="relative z-[1] flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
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
                      <span className="font-bold text-white">Quyền riêng tư:</span>{' '}
                      {currentVisibility === 'public'
                        ? 'Công khai'
                        : currentVisibility === 'friends'
                          ? 'Chỉ bạn bè được xem'
                          : 'Riêng tư (ẩn hoàn toàn)'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'public', label: 'Công khai', icon: Eye, activeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' },
                          { id: 'friends', label: 'Chỉ bạn bè', icon: Users, activeClass: 'bg-sky-500/20 border-sky-400/50 text-sky-200' },
                          { id: 'private', label: 'Riêng tư', icon: EyeOff, activeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200' },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = currentVisibility === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleSetVisibility(opt.id)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition active:scale-95 ${
                              active
                                ? opt.activeClass
                                : 'bg-slate-800/70 border-slate-700 text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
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

              {(profile.profileHidden || profile.friendsOnlyBlocked) && !isSelf ? (
                <div className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-8 text-center space-y-2">
                  {profile.friendsOnlyBlocked ? (
                    <Users className="w-8 h-8 text-sky-400 mx-auto" />
                  ) : (
                    <Lock className="w-8 h-8 text-slate-500 mx-auto" />
                  )}
                  <p className="text-sm font-bold text-slate-200">
                    {profile.friendsOnlyBlocked
                      ? 'Hồ sơ này đang ở chế độ riêng tư — Chỉ bạn bè được xem'
                      : 'Người chơi này đang ẩn chi tiết hồ sơ công khai'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {profile.friendsOnlyBlocked
                      ? 'Hãy kết bạn để xem thông số, tủ skin và lịch sử đấu chi tiết.'
                      : 'Chỉ hiển thị Rank hiện tại và Danh hiệu đang đeo.'}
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
                          <div className="flex items-center gap-1.5">
                            {displayedShowcaseIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => void handleClearShowcaseSkins()}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-semibold text-rose-200 transition active:scale-95"
                              >
                                Gỡ tất cả
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingShowcase((v) => !v)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-white transition active:scale-95"
                            >
                              {editingShowcase ? 'Đóng chọn skin' : 'Chọn Skin Flex'}
                            </button>
                          </div>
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
                                className="rounded-xl border bg-[#0B0D14]/85 p-2.5 flex flex-col items-center text-center gap-1.5 relative group"
                                style={{ borderColor: `${rMeta.color}66` }}
                              >
                                {isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleShowcaseSkin(sid)}
                                    title={`Bỏ chọn ${skin.name}`}
                                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-500/20 hover:bg-rose-500 border border-rose-400/50 text-rose-200 hover:text-white flex items-center justify-center transition active:scale-90 z-10"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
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

                      {isSelf && editingShowcase && (() => {
                        const rarityRank: Record<SkinRarity, number> = {
                          mythical: 5,
                          legendary: 4,
                          epic: 3,
                          rare: 2,
                          common: 1,
                        };
                        const rarityOrder: SkinRarity[] = ['mythical', 'legendary', 'epic', 'rare', 'common'];
                        const ownedSkinEntries = saveData.ownedSkins
                          .map((sid) => {
                            const skin = getSkinById(sid);
                            if (!skin) return null;
                            const ch = getCharacterById(skin.charId);
                            return { sid, skin, ch };
                          })
                          .filter((x): x is NonNullable<typeof x> => Boolean(x));

                        const q = showcaseSearch.trim().toLowerCase();
                        const filteredSkins = ownedSkinEntries
                          .filter(({ skin, ch }) => {
                            if (showcaseRarityFilter !== 'all' && skin.rarity !== showcaseRarityFilter) {
                              return false;
                            }
                            if (q) {
                              const matchName = skin.name.toLowerCase().includes(q);
                              const matchChar = ch.name.toLowerCase().includes(q);
                              if (!matchName && !matchChar) return false;
                            }
                            return true;
                          })
                          .sort((a, b) => {
                            if (showcaseSort === 'rarity_desc') {
                              const diff = rarityRank[b.skin.rarity] - rarityRank[a.skin.rarity];
                              if (diff !== 0) return diff;
                              const charDiff = a.ch.name.localeCompare(b.ch.name, 'vi');
                              if (charDiff !== 0) return charDiff;
                              return a.skin.name.localeCompare(b.skin.name, 'vi');
                            }
                            if (showcaseSort === 'rarity_asc') {
                              const diff = rarityRank[a.skin.rarity] - rarityRank[b.skin.rarity];
                              if (diff !== 0) return diff;
                              const charDiff = a.ch.name.localeCompare(b.ch.name, 'vi');
                              if (charDiff !== 0) return charDiff;
                              return a.skin.name.localeCompare(b.skin.name, 'vi');
                            }
                            if (showcaseSort === 'char_asc') {
                              const charDiff = a.ch.name.localeCompare(b.ch.name, 'vi');
                              if (charDiff !== 0) return charDiff;
                              return rarityRank[b.skin.rarity] - rarityRank[a.skin.rarity];
                            }
                            return a.skin.name.localeCompare(b.skin.name, 'vi');
                          });

                        return (
                          <div className="pt-2.5 border-t border-white/10 space-y-2.5">
                            <div className="text-[11px] text-slate-400">
                              Chọn tối đa <b className="text-white">{MAX_SHOWCASE_SKINS}</b> skin để flex (bấm lại skin đã chọn hoặc nút <b className="text-rose-300">×</b> để bỏ chọn và thay skin khác):
                            </div>
                            {ownedSkinEntries.length === 0 ? (
                              <div className="text-xs text-slate-500 italic">
                                Bạn chưa sở hữu skin nào. Hãy quay Gacha trong Cửa Hàng!
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <div className="relative flex-1">
                                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                      type="text"
                                      value={showcaseSearch}
                                      onChange={(e) => setShowcaseSearch(e.target.value)}
                                      placeholder="Tìm theo tên skin hoặc nhân vật..."
                                      className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#0B0D14] border border-white/10 focus:border-rose-400/60 text-xs text-white placeholder:text-slate-500 outline-none"
                                    />
                                  </div>
                                  <select
                                    value={showcaseSort}
                                    onChange={(e) =>
                                      setShowcaseSort(
                                        e.target.value as 'rarity_desc' | 'rarity_asc' | 'name_asc' | 'char_asc'
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-lg bg-[#0B0D14] border border-white/10 focus:border-rose-400/60 text-xs text-slate-200 outline-none shrink-0"
                                  >
                                    <option value="rarity_desc">Hiếm nhất → Phổ biến</option>
                                    <option value="rarity_asc">Phổ biến → Hiếm nhất</option>
                                    <option value="char_asc">Theo nhân vật (A–Z)</option>
                                    <option value="name_asc">Theo tên skin (A–Z)</option>
                                  </select>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setShowcaseRarityFilter('all')}
                                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border transition ${
                                      showcaseRarityFilter === 'all'
                                        ? 'bg-white/15 border-white/40 text-white'
                                        : 'bg-black/25 border-white/10 text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    Tất cả ({ownedSkinEntries.length})
                                  </button>
                                  {rarityOrder.map((r) => {
                                    const count = ownedSkinEntries.filter((e) => e.skin.rarity === r).length;
                                    if (count === 0) return null;
                                    const meta = SKIN_BALANCE.RARITY_META[r];
                                    const active = showcaseRarityFilter === r;
                                    return (
                                      <button
                                        key={r}
                                        type="button"
                                        onClick={() => setShowcaseRarityFilter(r)}
                                        className="px-2 py-0.5 rounded-md text-[10.5px] font-bold border transition"
                                        style={{
                                          color: active ? '#fff' : meta.color,
                                          borderColor: active ? meta.color : `${meta.color}44`,
                                          backgroundColor: active ? `${meta.color}38` : `${meta.color}12`,
                                        }}
                                      >
                                        {meta.label} ({count})
                                      </button>
                                    );
                                  })}
                                </div>

                                {filteredSkins.length === 0 ? (
                                  <div className="text-xs text-slate-500 italic py-2">
                                    Không tìm thấy skin nào phù hợp với bộ lọc hiện tại.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                                    {filteredSkins.map(({ sid, skin, ch }) => {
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
                                              ? 'border-rose-400 bg-rose-500/15 hover:bg-rose-500/25'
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
                                              {selected
                                                ? 'Đang flex · Nhấn bỏ chọn'
                                                : `${rMeta.label} · ${ch.name}`}
                                            </div>
                                          </div>
                                          {selected && (
                                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-500/30 text-rose-200 shrink-0">
                                              <X className="w-3 h-3" />
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}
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
                                {t.nameplateStyle === 'mythical_exclusive' && unlocked ? (
                                  <span className="mythical-nameplate inline-flex items-center gap-1 rounded-md pl-2 pr-7 py-0.5 text-[11px] font-bold text-slate-50 border">
                                    <svg
                                      viewBox="0 0 140 28"
                                      preserveAspectRatio="xMaxYMax slice"
                                      className="pointer-events-none absolute inset-0 w-full h-full"
                                      fill="none"
                                    >
                                      <path
                                        d="M58 26 C84 18, 108 28, 134 14"
                                        stroke="#68AD87"
                                        strokeWidth="1.3"
                                      />
                                      <path d="M114 26 C120 18, 128 18, 134 24 Z" fill="#5E9E7B" />
                                      <circle cx="122" cy="14" r="3.4" fill="#FEFCE8" />
                                      <circle cx="122" cy="14" r="1.4" fill="#FDE047" />
                                      <path
                                        d="M96 9 L97 12 L100 13 L97 14 L96 17 L95 14 L92 13 L95 12 Z"
                                        fill="#FFFFFF"
                                      />
                                    </svg>
                                    <span className="relative z-[1]">{t.name}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs font-bold" style={{ color: unlocked ? t.color : '#94A3B8' }}>
                                    {t.name}
                                  </span>
                                )}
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
                                    title="Xem đoạn gần K.O. của trận đấu"
                                  >
                                    <Film className="w-3 h-3 text-amber-300" />
                                    {loadingClipId === m.id ? 'Đang tải...' : 'Xem K.O.'}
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

        {/* Outer-border frames wrap around the popup edges and float above the entire profile popup */}
        {isOuterBorderFrame && (
          <ProfileFrameOverlay effect={equippedFrame?.discordEffect} zIndexClass="z-[40]" />
        )}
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
