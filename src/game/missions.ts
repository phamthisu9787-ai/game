import { MatchResult, MissionDef, MissionState } from './types';

export const DAILY_MISSIONS: MissionDef[] = [
  {
    id: 'daily_play_2',
    frequency: 'daily',
    title: 'Khởi Động Đấu Trường',
    description: 'Hoàn thành 2 trận đấu với Bot (độ khó Normal trở lên).',
    metric: 'matches_played',
    target: 2,
    reward: 20,
  },
  {
    id: 'daily_snowpeak_1',
    frequency: 'daily',
    title: 'Chiến Binh Bão Tuyết',
    description: 'Giành 1 chiến thắng giữa cơn bão tuyết tại Đỉnh Tuyết Vĩnh Cửu.',
    metric: 'snowpeak_wins',
    target: 1,
    reward: 35,
  },
  {
    id: 'daily_win_1',
    frequency: 'daily',
    title: 'Chiến Thắng Trong Ngày',
    description: 'Giành 2 chiến thắng trước Bot (độ khó Normal trở lên).',
    metric: 'matches_won',
    target: 2,
    reward: 25,
  },
  {
    id: 'daily_win_4',
    frequency: 'daily',
    title: 'Chuỗi Thắng Áp Đảo',
    description: 'Giành 4 chiến thắng trước Bot (Normal trở lên) trong ngày.',
    metric: 'matches_won',
    target: 4,
    reward: 45,
  },
  {
    id: 'daily_kills_6',
    frequency: 'daily',
    title: 'Thợ Săn Trong Ngày',
    description: 'Hạ gục 6 lần trước Bot (Normal trở lên).',
    metric: 'kills',
    target: 6,
    reward: 30,
  },
  {
    id: 'daily_kills_12',
    frequency: 'daily',
    title: 'Đồ Tể Đấu Trường',
    description: 'Hạ gục 12 lần trước Bot (Normal trở lên).',
    metric: 'kills',
    target: 12,
    reward: 50,
  },
  {
    id: 'daily_skills_15',
    frequency: 'daily',
    title: 'Bậc Thầy Kỹ Năng',
    description: 'Thi triển 20 lần kỹ năng khi đấu với Bot (Normal trở lên).',
    metric: 'skills_used',
    target: 20,
    reward: 25,
  },
  {
    id: 'daily_skills_45',
    frequency: 'daily',
    title: 'Cơn Mưa Chiêu Thức',
    description: 'Thi triển 45 lần kỹ năng khi đấu với Bot (Normal trở lên).',
    metric: 'skills_used',
    target: 45,
    reward: 45,
  },
  {
    id: 'daily_combo_6',
    frequency: 'daily',
    title: 'Liên Hoàn Kích',
    description: 'Đạt chuỗi Combo tối thiểu 10 hits trước Bot (Normal trở lên).',
    metric: 'max_combo',
    target: 10,
    reward: 30,
  },
  {
    id: 'daily_crits_15',
    frequency: 'daily',
    title: 'Nhãn Quan Sắc Bén',
    description: 'Gây 15 đòn Chí mạng (Critical) trước Bot (Normal trở lên).',
    metric: 'crits',
    target: 15,
    reward: 30,
  },
  {
    id: 'daily_dmg_8k',
    frequency: 'daily',
    title: 'Cơn Thịnh Nộ Sát Thương',
    description: 'Gây 8.000 sát thương trước Bot (Normal trở lên).',
    metric: 'damage_dealt',
    target: 8000,
    reward: 35,
  },
  {
    id: 'daily_rage_2',
    frequency: 'daily',
    title: 'Bùng Nổ Nộ Khí',
    description: 'Kích hoạt Chế độ Nộ (Rage Mode) 2 lần trong ngày.',
    metric: 'rage_used',
    target: 2,
    reward: 25,
  },
  {
    id: 'daily_rage_5',
    frequency: 'daily',
    title: 'Hồi Sinh Trong Nộ Hỏa',
    description: 'Kích hoạt Chế độ Nộ (Rage Mode) 5 lần trong ngày.',
    metric: 'rage_used',
    target: 5,
    reward: 45,
  },
  {
    id: 'daily_block_6',
    frequency: 'daily',
    title: 'Khiên Thép Vững Chãi',
    description: 'Đỡ đòn thành công (Block) 6 lần trước đòn đánh của Bot.',
    metric: 'blocks_landed',
    target: 6,
    reward: 30,
  },
  {
    id: 'daily_dash_15',
    frequency: 'daily',
    title: 'Bước Nhảy Bóng Đêm',
    description: 'Sử dụng Lướt (Dash) 15 lần khi giao chiến với Bot.',
    metric: 'dashes_used',
    target: 15,
    reward: 25,
  },
  {
    id: 'daily_break_3',
    frequency: 'daily',
    title: 'Phá Hủy Địa Hình',
    description: 'Phá vỡ 3 Platform bằng chiêu thức hủy diệt hoặc magma.',
    metric: 'platforms_broken',
    target: 3,
    reward: 35,
  },
  {
    id: 'daily_hard_win_1',
    frequency: 'daily',
    title: 'Vượt Ngưỡng Khắc Nghiệt',
    description: 'Giành 1 chiến thắng trước Bot độ khó Hard hoặc Expert.',
    metric: 'hard_plus_wins',
    target: 1,
    reward: 40,
  },
  {
    id: 'daily_fast_win_1',
    frequency: 'daily',
    title: 'Chớp Nhoáng Trong Ngày',
    description: 'Thắng 1 trận trước Bot Hard hoặc Expert trong vòng 45 giây.',
    metric: 'fast_wins',
    target: 1,
    reward: 50,
  },
  {
    id: 'daily_flawless_1',
    frequency: 'daily',
    title: 'Thắng Tuyệt Đối',
    description: 'Giành chiến thắng hoàn hảo (không thua round nào) trước Bot.',
    metric: 'flawless_wins',
    target: 1,
    reward: 40,
  },
  {
    id: 'daily_clutch_1',
    frequency: 'daily',
    title: 'Lội Ngược Dòng Ngoạn Mục',
    description: 'Giành chiến thắng khi HP từng tụt xuống dưới 15%.',
    metric: 'clutch_wins',
    target: 1,
    reward: 55,
  },
  {
    id: 'daily_koth_1',
    frequency: 'daily',
    title: 'Chinh Phục Đồi Vương',
    description: 'Chiến thắng 1 trận ở chế độ King of the Hill (Normal+).',
    metric: 'koth_wins',
    target: 1,
    reward: 40,
  },
  {
    id: 'daily_chaos_1',
    frequency: 'daily',
    title: 'Đùa Với Hỗn Loạn',
    description: 'Chiến thắng 1 trận ở chế độ Random Chaos (Normal+).',
    metric: 'chaos_wins',
    target: 1,
    reward: 40,
  },
  {
    id: 'daily_sudden_1',
    frequency: 'daily',
    title: 'Một Chạm Tử Thần',
    description: 'Chiến thắng 1 trận ở chế độ Sudden Death (Normal+).',
    metric: 'sudden_death_wins',
    target: 1,
    reward: 40,
  },
  {
    id: 'daily_survival_wave_3',
    frequency: 'daily',
    title: 'Sức Bền Sinh Tồn',
    description: 'Đạt tối thiểu Wave 3 trong 1 lượt chơi Survival (Normal+).',
    metric: 'survival_waves',
    target: 3,
    reward: 40,
  },
  {
    id: 'daily_forest_win_1',
    frequency: 'daily',
    title: 'Chúa Tể Dây Leo',
    description: 'Giành 1 chiến thắng tại bản đồ Rừng Ma Thuật.',
    metric: 'forest_wins',
    target: 1,
    reward: 35,
  },
];

export const WEEKLY_MISSIONS: MissionDef[] = [
  {
    id: 'weekly_play_25',
    frequency: 'weekly',
    title: 'Chiến Binh Bền Bỉ',
    description: 'Hoàn thành 25 trận đấu với Bot (Normal trở lên) trong tuần.',
    metric: 'matches_played',
    target: 25,
    reward: 90,
  },
  {
    id: 'weekly_play_50',
    frequency: 'weekly',
    title: 'Lão Luyện Sa Trường',
    description: 'Hoàn thành 50 trận đấu với Bot (Normal trở lên) trong tuần.',
    metric: 'matches_played',
    target: 50,
    reward: 160,
  },
  {
    id: 'weekly_win_18',
    frequency: 'weekly',
    title: 'Bá Chủ Đấu Trường',
    description: 'Giành 20 chiến thắng trước Bot (Normal trở lên) trong tuần.',
    metric: 'matches_won',
    target: 20,
    reward: 130,
  },
  {
    id: 'weekly_hard_10',
    frequency: 'weekly',
    title: 'Thử Thách Khắc Nghiệt',
    description: 'Đánh bại Bot ở độ khó Hard hoặc Expert 12 lần.',
    metric: 'hard_plus_wins',
    target: 12,
    reward: 150,
  },
  {
    id: 'weekly_expert_5',
    frequency: 'weekly',
    title: 'Ác Mộng Của AI',
    description: 'Đánh bại Bot ở độ khó Expert 8 lần.',
    metric: 'expert_wins',
    target: 8,
    reward: 230,
  },
  {
    id: 'weekly_kills_45',
    frequency: 'weekly',
    title: 'Lưỡi Hái Tử Thần',
    description: 'Hạ gục 55 lần trước Bot (Normal trở lên) trong tuần.',
    metric: 'kills',
    target: 55,
    reward: 120,
  },
  {
    id: 'weekly_kills_110',
    frequency: 'weekly',
    title: 'Huyền Thoại Săn Mạng',
    description: 'Hạ gục 110 lần trước Bot (Normal trở lên) trong tuần.',
    metric: 'kills',
    target: 110,
    reward: 210,
  },
  {
    id: 'weekly_crits_100',
    frequency: 'weekly',
    title: 'Bậc Thầy Chí Mạng',
    description: 'Gây 120 đòn Chí mạng (Critical) trước Bot (Normal trở lên).',
    metric: 'crits',
    target: 120,
    reward: 110,
  },
  {
    id: 'weekly_skills_150',
    frequency: 'weekly',
    title: 'Bão Tố Kỹ Năng',
    description: 'Thi triển 200 lần kỹ năng trước Bot (Normal trở lên).',
    metric: 'skills_used',
    target: 200,
    reward: 100,
  },
  {
    id: 'weekly_dmg_100k',
    frequency: 'weekly',
    title: 'Hủy Diệt Toàn Diện',
    description: 'Gây tổng cộng 120.000 sát thương trước Bot (Normal trở lên).',
    metric: 'damage_dealt',
    target: 120000,
    reward: 170,
  },
  {
    id: 'weekly_combo_18',
    frequency: 'weekly',
    title: 'Vũ Điệu Vô Tận',
    description: 'Thực hiện chuỗi Combo 20 hits trở lên trước Bot (Normal trở lên).',
    metric: 'max_combo',
    target: 20,
    reward: 150,
  },
  {
    id: 'weekly_blitz_5',
    frequency: 'weekly',
    title: 'Tốc Chiến Tốc Thắng',
    description: 'Thắng 6 trận trước Bot Hard hoặc Expert dưới 45 giây.',
    metric: 'fast_wins',
    target: 6,
    reward: 170,
  },
  {
    id: 'weekly_rage_20',
    frequency: 'weekly',
    title: 'Cuồng Nộ Bất Tận',
    description: 'Kích hoạt Chế độ Nộ (Rage Mode) 20 lần trong tuần.',
    metric: 'rage_used',
    target: 20,
    reward: 120,
  },
  {
    id: 'weekly_block_40',
    frequency: 'weekly',
    title: 'Bức Tường Bất Khả Xâm Phạm',
    description: 'Đỡ đòn thành công (Block) 40 lần trước Bot trong tuần.',
    metric: 'blocks_landed',
    target: 40,
    reward: 130,
  },
  {
    id: 'weekly_dash_100',
    frequency: 'weekly',
    title: 'Ảnh Bộ Thần Tốc',
    description: 'Sử dụng Lướt (Dash) 100 lần trong các trận đấu tuần.',
    metric: 'dashes_used',
    target: 100,
    reward: 110,
  },
  {
    id: 'weekly_break_20',
    frequency: 'weekly',
    title: 'Kiến Trúc Sư Hủy Diệt',
    description: 'Phá vỡ 20 Platform bằng chiêu thức hoặc môi trường trong tuần.',
    metric: 'platforms_broken',
    target: 20,
    reward: 145,
  },
  {
    id: 'weekly_flawless_6',
    frequency: 'weekly',
    title: 'Áp Đảo Tuyệt Đối',
    description: 'Giành 6 chiến thắng hoàn hảo (không thua round nào) trước Bot.',
    metric: 'flawless_wins',
    target: 6,
    reward: 165,
  },
  {
    id: 'weekly_clutch_4',
    frequency: 'weekly',
    title: 'Ý Chí Không Khuất Phục',
    description: 'Giành 4 chiến thắng khi HP từng xuống dưới 15%.',
    metric: 'clutch_wins',
    target: 4,
    reward: 190,
  },
  {
    id: 'weekly_koth_5',
    frequency: 'weekly',
    title: 'Quân Vương Vùng Đất',
    description: 'Thắng 5 trận ở chế độ King of the Hill (Normal+).',
    metric: 'koth_wins',
    target: 5,
    reward: 155,
  },
  {
    id: 'weekly_chaos_5',
    frequency: 'weekly',
    title: 'Sứ Giả Hỗn Mang',
    description: 'Thắng 5 trận ở chế độ Random Chaos (Normal+).',
    metric: 'chaos_wins',
    target: 5,
    reward: 155,
  },
  {
    id: 'weekly_sudden_5',
    frequency: 'weekly',
    title: 'Bậc Thầy Sinh Tử',
    description: 'Thắng 5 trận ở chế độ Sudden Death (Normal+).',
    metric: 'sudden_death_wins',
    target: 5,
    reward: 160,
  },
  {
    id: 'weekly_survival_runs_5',
    frequency: 'weekly',
    title: 'Thử Thách Sinh Tồn',
    description: 'Tham gia và hoàn thành 5 lượt chơi Survival (Normal+).',
    metric: 'survival_runs',
    target: 5,
    reward: 130,
  },
  {
    id: 'weekly_survival_wave_8',
    frequency: 'weekly',
    title: 'Bất Tử Giữa Bầy Địch',
    description: 'Đạt tối thiểu Wave 8 trong chế độ Survival (Normal+).',
    metric: 'survival_waves',
    target: 8,
    reward: 220,
  },
  {
    id: 'weekly_space_wins_4',
    frequency: 'weekly',
    title: 'Chiến Binh Không Trọng Lực',
    description: 'Giành 4 chiến thắng tại bản đồ Trạm Vũ Trụ.',
    metric: 'space_wins',
    target: 4,
    reward: 140,
  },
  {
    id: 'weekly_volcano_snow_6',
    frequency: 'weekly',
    title: 'Chinh Phục Khắc Nghiệt',
    description: 'Giành 4 chiến thắng tại bản đồ Núi Lửa Địa Ngục.',
    metric: 'volcano_wins',
    target: 4,
    reward: 140,
  },
];

export const ALL_MISSIONS: MissionDef[] = [...DAILY_MISSIONS, ...WEEKLY_MISSIONS];

export function getDailyPeriodKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeeklyPeriodKey(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createInitialMissionState(date = new Date()): MissionState {
  return {
    dailyPeriodKey: getDailyPeriodKey(date),
    weeklyPeriodKey: getWeeklyPeriodKey(date),
    dailyProgress: {},
    dailyClaimed: [],
    weeklyProgress: {},
    weeklyClaimed: [],
  };
}

export function syncMissionPeriods(state?: Partial<MissionState>, date = new Date()): MissionState {
  const todayKey = getDailyPeriodKey(date);
  const weekKey = getWeeklyPeriodKey(date);

  const sameDay = state?.dailyPeriodKey === todayKey;
  const sameWeek = state?.weeklyPeriodKey === weekKey;

  return {
    dailyPeriodKey: todayKey,
    weeklyPeriodKey: weekKey,
    dailyProgress: sameDay && state?.dailyProgress ? { ...state.dailyProgress } : {},
    dailyClaimed: sameDay && Array.isArray(state?.dailyClaimed) ? [...state.dailyClaimed] : [],
    weeklyProgress: sameWeek && state?.weeklyProgress ? { ...state.weeklyProgress } : {},
    weeklyClaimed: sameWeek && Array.isArray(state?.weeklyClaimed) ? [...state.weeklyClaimed] : [],
  };
}

export function applyMatchToMissions(prevState: MissionState, result: MatchResult): MissionState {
  const synced = syncMissionPeriods(prevState);

  // Anti-exploit: Only AI-vs-Player modes (Normal+) count toward coin-rewarding missions!
  if (
    result.mode === 'local_1v1' ||
    result.mode === 'online_host' ||
    result.mode === 'online_guest' ||
    result.botDifficulty === 'easy'
  ) {
    return synced;
  }

  const updateSet = (
    list: MissionDef[],
    progressMap: Record<string, number>
  ): Record<string, number> => {
    const next = { ...progressMap };
    const isWin = result.winner === 'p1';
    for (const mission of list) {
      const curr = next[mission.id] || 0;
      let updated = curr;
      switch (mission.metric) {
        case 'matches_played':
          updated = curr + 1;
          break;
        case 'matches_won':
          updated = curr + (isWin ? 1 : 0);
          break;
        case 'kills':
          updated = curr + result.p1Stats.kills;
          break;
        case 'crits':
          updated = curr + result.p1Stats.critsLanded;
          break;
        case 'skills_used':
          updated = curr + result.p1Stats.skillsUsed;
          break;
        case 'damage_dealt':
          updated = curr + result.p1Stats.damageDealt;
          break;
        case 'max_combo':
          updated = Math.max(curr, result.p1Stats.maxCombo);
          break;
        case 'hard_plus_wins':
          updated =
            curr +
            (isWin && (result.botDifficulty === 'hard' || result.botDifficulty === 'expert')
              ? 1
              : 0);
          break;
        case 'expert_wins':
          updated = curr + (isWin && result.botDifficulty === 'expert' ? 1 : 0);
          break;
        case 'fast_wins':
          updated =
            curr +
            (isWin &&
            (result.botDifficulty === 'hard' || result.botDifficulty === 'expert') &&
            result.durationSeconds <= 45
              ? 1
              : 0);
          break;
        case 'rage_used':
          updated = curr + (result.p1Stats.rageUsed || 0);
          break;
        case 'blocks_landed':
          updated = curr + (result.p1Stats.blocksLanded || 0);
          break;
        case 'dashes_used':
          updated = curr + (result.p1Stats.dashesUsed || 0);
          break;
        case 'platforms_broken':
          updated = curr + (result.p1Stats.platformsBroken || 0);
          break;
        case 'koth_wins':
          updated = curr + (isWin && result.mode === 'koth' ? 1 : 0);
          break;
        case 'chaos_wins':
          updated = curr + (isWin && result.mode === 'random_chaos' ? 1 : 0);
          break;
        case 'sudden_death_wins':
          updated = curr + (isWin && result.mode === 'sudden_death' ? 1 : 0);
          break;
        case 'survival_runs':
          updated = curr + (result.mode === 'survival' ? 1 : 0);
          break;
        case 'survival_waves':
          updated = Math.max(curr, result.survivalWave || 0);
          break;
        case 'flawless_wins':
          updated = curr + (isWin && result.flawlessWin ? 1 : 0);
          break;
        case 'clutch_wins':
          updated =
            curr +
            (isWin && result.p1MinHpPct !== undefined && result.p1MinHpPct <= 0.15 ? 1 : 0);
          break;
        case 'forest_wins':
          updated = curr + (isWin && result.mapId === 'forest' ? 1 : 0);
          break;
        case 'space_wins':
          updated = curr + (isWin && result.mapId === 'space' ? 1 : 0);
          break;
        case 'volcano_wins':
          updated = curr + (isWin && result.mapId === 'volcano' ? 1 : 0);
          break;
        case 'snowpeak_wins':
          updated = curr + (isWin && result.mapId === 'snowpeak' ? 1 : 0);
          break;
      }
      next[mission.id] = Math.min(mission.target, updated);
    }
    return next;
  };

  return {
    ...synced,
    dailyProgress: updateSet(DAILY_MISSIONS, synced.dailyProgress),
    weeklyProgress: updateSet(WEEKLY_MISSIONS, synced.weeklyProgress),
  };
}

export function countClaimableMissions(state: MissionState): number {
  const synced = syncMissionPeriods(state);
  let count = 0;
  for (const m of DAILY_MISSIONS) {
    if ((synced.dailyProgress[m.id] || 0) >= m.target && !synced.dailyClaimed.includes(m.id)) {
      count += 1;
    }
  }
  for (const m of WEEKLY_MISSIONS) {
    if ((synced.weeklyProgress[m.id] || 0) >= m.target && !synced.weeklyClaimed.includes(m.id)) {
      count += 1;
    }
  }
  return count;
}
