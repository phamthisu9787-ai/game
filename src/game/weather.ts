import { ElementType, WeatherType } from './types';

export interface WeatherMeta {
  id: WeatherType;
  name: string;
  effectSummary: string;
  color: string;
  frictionMultiplier: number;
  windForceX: number; // pushes projectiles & light air units
  visibilityDim: number; // 0..0.6
  fireMultiplier: number;
  iceMultiplier: number;
  electricMultiplier: number;
  rageGainMultiplier: number;
}

export const WEATHER_CATALOG: Record<WeatherType, WeatherMeta> = {
  sunny: {
    id: 'sunny',
    name: 'Nắng Đẹp',
    effectSummary: 'Điều kiện chiến đấu tiêu chuẩn, tầm nhìn rõ ràng.',
    color: '#FACC15',
    frictionMultiplier: 1.0,
    windForceX: 0,
    visibilityDim: 0,
    fireMultiplier: 1.0,
    iceMultiplier: 1.0,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.0,
  },
  rain: {
    id: 'rain',
    name: 'Mưa Rào',
    effectSummary: 'Mặt đất trơn trượt · Kỹ năng Điện lan qua vũng nước · Lửa yếu đi 25%.',
    color: '#38BDF8',
    frictionMultiplier: 0.62,
    windForceX: -25,
    visibilityDim: 0.12,
    fireMultiplier: 0.75,
    iceMultiplier: 1.05,
    electricMultiplier: 1.25,
    rageGainMultiplier: 1.0,
  },
  thunderstorm: {
    id: 'thunderstorm',
    name: 'Bão Sấm Sét',
    effectSummary: 'Sét đánh có vùng cảnh báo · Nhân vật/Sàn kim loại dẫn điện mạnh hơn.',
    color: '#818CF8',
    frictionMultiplier: 0.58,
    windForceX: -65,
    visibilityDim: 0.24,
    fireMultiplier: 0.75,
    iceMultiplier: 1.0,
    electricMultiplier: 1.35,
    rageGainMultiplier: 1.15,
  },
  snow: {
    id: 'snow',
    name: 'Tuyết Rơi',
    effectSummary: 'Mặt đất trơn nhẹ · Kỹ năng Băng mạnh hơn 25%.',
    color: '#BAE6FD',
    frictionMultiplier: 0.68,
    windForceX: 15,
    visibilityDim: 0.08,
    fireMultiplier: 0.9,
    iceMultiplier: 1.25,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.0,
  },
  blizzard: {
    id: 'blizzard',
    name: 'Bão Tuyết',
    effectSummary: 'Gió lạnh thổi lệch đạn · Giảm tầm nhìn · Băng tăng 30% sức mạnh.',
    color: '#E0F2FE',
    frictionMultiplier: 0.55,
    windForceX: -140,
    visibilityDim: 0.38,
    fireMultiplier: 0.8,
    iceMultiplier: 1.3,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.05,
  },
  fog: {
    id: 'fog',
    name: 'Sương Mù Dày',
    effectSummary: 'Hạn chế tầm nhìn tầm xa, dễ tạo tình huống đánh úp bất ngờ.',
    color: '#94A3B8',
    frictionMultiplier: 0.95,
    windForceX: 0,
    visibilityDim: 0.45,
    fireMultiplier: 1.0,
    iceMultiplier: 1.05,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.0,
  },
  sandstorm: {
    id: 'sandstorm',
    name: 'Bão Cát',
    effectSummary: 'Gió cát mạnh làm lệch quỹ đạo đạn và hạn chế tầm nhìn.',
    color: '#F59E0B',
    frictionMultiplier: 0.9,
    windForceX: 165,
    visibilityDim: 0.32,
    fireMultiplier: 1.1,
    iceMultiplier: 0.9,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.1,
  },
  heatwave: {
    id: 'heatwave',
    name: 'Nắng Nóng Cực Độ',
    effectSummary: 'Kỹ năng Lửa +20% sát thương · Tích Nộ nhanh hơn 20%.',
    color: '#F97316',
    frictionMultiplier: 1.0,
    windForceX: 0,
    visibilityDim: 0.05,
    fireMultiplier: 1.2,
    iceMultiplier: 0.85,
    electricMultiplier: 1.0,
    rageGainMultiplier: 1.2,
  },
};

export function getElementWeatherMultiplier(element: ElementType, weather: WeatherType, enabled: boolean): number {
  if (!enabled) return 1.0;
  const meta = WEATHER_CATALOG[weather];
  if (element === 'fire') return meta.fireMultiplier;
  if (element === 'water') return weather === 'rain' || weather === 'thunderstorm' ? 1.15 : weather === 'heatwave' ? 0.9 : 1.0;
  if (element === 'ice') return meta.iceMultiplier;
  if (element === 'electric') return meta.electricMultiplier;
  return 1.0;
}
