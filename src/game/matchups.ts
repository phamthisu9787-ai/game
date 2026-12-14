import { getCharacterById } from './characters';

export interface CounterTarget {
  targetId: string;
  reason: string;
}

export interface CounterRelation {
  relation: 'advantage' | 'disadvantage' | 'neutral';
  damageMultiplier: number;
  statusDurationMultiplier: number;
  rageGainMultiplier: number;
  reason?: string;
}

export interface CharacterMatchupSummary {
  strongAgainst: { id: string; name: string; color: string; reason: string }[];
  weakAgainst: { id: string; name: string; color: string; reason: string }[];
}

/**
 * Balanced 3-regular Counter Graph across all 20 fighters:
 * Every fighter counters exactly 3 targets and is countered by exactly 3 fighters.
 */
export const COUNTER_GRAPH: Record<string, CounterTarget[]> = {
  doraemon: [
    { targetId: 'boomer', reason: 'Áo Choàng A Lê Hấp phản bom và mưa tên lửa cực hiệu quả.' },
    { targetId: 'pyra', reason: 'Dịch chuyển ra sau né cột lửa và phản cầu lửa tầm xa.' },
    { targetId: 'titan', reason: 'Cơ động vòng sau lưng phá thế cồng kềnh của giáp nặng.' },
  ],
  baoc: [
    { targetId: 'volt', reason: 'Thể hình siêu nặng chống sốc tốc độ và ép góc Tia Chớp.' },
    { targetId: 'ninja', reason: 'Lăn Lông Lốc & Lấy Thịt Đè Người quét sạch phân thân.' },
    { targetId: 'chef_bun_bo', reason: 'Giáp Tanker chống đẩy lùi, càn thẳng qua chảo và đồ ăn.' },
  ],
  ninja: [
    { targetId: 'seraphina', reason: 'Ám sát dồn sát thương kết liễu trước khi kịp hồi máu.' },
    { targetId: 'bo_chien_binh', reason: 'Shadow Dash áp sát cắt đứt quá trình tích tụ Beam Sữa 5s.' },
    { targetId: 'chronos', reason: 'Phân thân gây nhiễu loạn nhịp và bắt chết sau khi Tua Ngược.' },
  ],
  bo_chien_binh: [
    { targetId: 'titan', reason: 'Bãi Cỏ Trói Chân 3s khóa chết chiến binh chậm chạp.' },
    { targetId: 'baoc', reason: 'Bò Rống xuyên thế càn lướt và Beam Sữa trừng phạt mục tiêu to.' },
    { targetId: 'mit_to_bit', reason: 'Sóng âm & Beam diện rộng dọn sạch đội quân Minions.' },
  ],
  mit_to_bit: [
    { targetId: 'kensei', reason: 'Đàn Minions & vật phẩm rơi bất ngờ phá thế Phản Đòn Kiếm Đạo.' },
    { targetId: 'mahoraga', reason: 'Kỹ năng ngẫu nhiên đa dạng khiến bánh xe khó tích lũy thích nghi.' },
    { targetId: 'doraemon', reason: 'Áp lực quân số áp đảo khả năng phòng thủ đơn mục tiêu.' },
  ],
  mahoraga: [
    { targetId: 'glacius', reason: 'Thích nghi nhanh các đòn Băng liên hoàn và phản công bằng Sinh Tồn.' },
    { targetId: 'gojo', reason: 'Bánh xe thích nghi xuyên qua Vô Hạ Hạn và hóa giải chiêu thức không gian.' },
    { targetId: 'volt', reason: 'Chống chịu chuỗi đánh đa hit của Sấm Sét để bật Last Man Standing.' },
  ],
  pyra: [
    { targetId: 'glacius', reason: 'Thuộc tính Lửa áp đảo hoàn toàn Băng Giá và làm tan vùng hàn khí.' },
    { targetId: 'steve', reason: 'Cầu Lửa & Cột Lửa đánh từ trên cao vượt qua tháp 3 Block và kích nổ TNT.' },
    { targetId: 'mit_to_bit', reason: 'Cột Lửa & Bùng Nổ Nhiệt Hạch đốt cháy toàn bộ Minions ngay lập tức.' },
  ],
  glacius: [
    { targetId: 'steve', reason: 'Hàn Khí làm chậm và Đóng Băng cứng xuyên qua khả năng kháng Choáng của Steve.' },
    { targetId: 'baoc', reason: 'Đóng băng cực dễ trúng mục tiêu to nặng, chặn đứng đà Lăn.' },
    { targetId: 'chef_bun_bo', reason: 'Làm nguội nồi lẩu và khống chế chặt tầm lao vào của Đầu Bếp.' },
  ],
  volt: [
    { targetId: 'doraemon', reason: 'Sấm sét dẫn điện mạnh qua thân kim loại của Mèo Máy.' },
    { targetId: 'titan', reason: 'Áo giáp thép dẫn sét gây sốc điện cực mạnh và bỏ xa về tốc độ.' },
    { targetId: 'chef_bun_bo', reason: 'Tốc độ chớp nhoáng né chảo bay và giật điện qua dụng cụ thép.' },
  ],
  titan: [
    { targetId: 'steve', reason: 'Búa Tạ & Xích Móc Kéo phá giáp, nghiền nát công trình 3 Block dễ dàng.' },
    { targetId: 'mahoraga', reason: 'Sát thương đơn phát cực đại hạ gục trước khi kịp thích nghi.' },
    { targetId: 'kensei', reason: 'Vũ khí hạng nặng xuyên 40% Block và đè bẹp thế thủ kiếm.' },
  ],
  seraphina: [
    { targetId: 'pyra', reason: 'Thánh Địa hồi phục liên tục vô hiệu hóa sát thương thiêu đốt.' },
    { targetId: 'boomer', reason: 'Hồi máu bền bỉ hóa giải lối đánh rỉa máu từ bom và tên lửa.' },
    { targetId: 'doraemon', reason: 'Ánh Sáng Phán Quyết đánh thẳng từ trên cao, né Áo Choàng cận chiến.' },
  ],
  graviton: [
    { targetId: 'boomer', reason: 'Vùng Trọng Trường nuốt gọn và bẻ cong bom nảy lẫn tên lửa.' },
    { targetId: 'sukuna', reason: 'Vùng Trọng Trường & Hố Đen khóa chặt các pha Dash áp sát của Sukuna máu giấy.' },
    { targetId: 'glacius', reason: 'Làm chủ không trung né tường băng gai và kéo phá nhịp cầu băng.' },
  ],
  boomer: [
    { targetId: 'chronos', reason: 'Đặt Mìn Cạm Bẫy ngay vị trí cũ khiến Chronos Tua Ngược là nổ.' },
    { targetId: 'sukuna', reason: 'Bẫy mìn và mưa tên lửa tầm xa trừng phạt bộ chiêu cận chiến giáp mỏng của Sukuna.' },
    { targetId: 'bo_chien_binh', reason: 'Mưa Tên Lửa từ xa phá vỡ hoàn toàn thế đứng tụ Beam Sữa.' },
  ],
  chronos: [
    { targetId: 'mahoraga', reason: 'Ngưng Đọng Thời Gian & Tua Ngược làm rối loạn nhịp thích nghi.' },
    { targetId: 'gojo', reason: 'Đóng băng thời gian vượt qua khoảng cách vô hạn của Vô Hạ Hạn.' },
    { targetId: 'seraphina', reason: 'Đóng băng thời gian cắt ngang hồi máu và dồn sát thương 4 nhát.' },
  ],
  kensei: [
    { targetId: 'gojo', reason: 'Kiếm ý chém đứt không gian và Phản Đòn bắt bài Hách lao tới.' },
    { targetId: 'sukuna', reason: 'Phản Đòn Kiếm Đạo bắt chết các pha lao tới và Hắc Thiểm trên thân hình máu giấy.' },
    { targetId: 'megumi', reason: 'Phản Đòn Kiếm Đạo chặt đứt đòn kéo Hàm Mô và dứt điểm khi Megumi vừa trồi lên.' },
  ],
  chef_bun_bo: [
    { targetId: 'seraphina', reason: 'Nồi Nước Lèo Sôi hất văng Thánh Nữ ra khỏi Vòng Tròn Sinh Mệnh.' },
    { targetId: 'kensei', reason: 'Chảo Boomerang đánh trúng từ phía sau phá thế Phản Đòn Kiếm Đạo.' },
    { targetId: 'graviton', reason: 'Mưa Xúc Xích dội từ đỉnh màn hình áp đảo không gian của Graviton.' },
  ],
  steve: [
    { targetId: 'bo_chien_binh', reason: 'Kháng Choáng tuyệt đối vô hiệu hóa Bò Rống và tháp 3 Block chắn tia Beam.' },
    { targetId: 'megumi', reason: 'Miễn Choáng tuyệt đối khắc chế hoàn toàn Chim Điện Nue và tháp Block chặn Thỏ lẫn Hàm Mô.' },
    { targetId: 'volt', reason: 'Miễn nhiễm hoàn toàn Choáng sấm sét và cắt góc di chuyển bằng Xe Mỏ TNT.' },
  ],
  gojo: [
    { targetId: 'graviton', reason: 'Thương & Hách áp đảo hoàn toàn trường trọng lực, Hư Thức Tử nuốt gọn Hố Đen.' },
    { targetId: 'pyra', reason: 'Vô Hạ Hạn chặn đứng thiêu đốt và Hư Thức Tử quét sạch cầu lửa.' },
    { targetId: 'ninja', reason: 'Thương hút lộ toàn bộ phân thân tàng hình và khép góc ám sát.' },
  ],
  sukuna: [
    { targetId: 'ninja', reason: 'Hắc Thiểm lướt sau lưng & Counter bắt chết các pha ám sát của Ninja.' },
    { targetId: 'megumi', reason: 'Nguyền Vương áp đảo hoàn toàn Thập Chủng Ảnh và dồn chết trước khi hóa Ma Hư La.' },
    { targetId: 'chronos', reason: 'Counter & Hắc Thiểm 100% Chí Mạng trừng phạt Chronos ngay khi hết Tua Ngược.' },
  ],
  megumi: [
    { targetId: 'mit_to_bit', reason: 'Đàn Thoát Thỏ & Chim Điện Nue quét sạch đội quân Minions và lẩn bóng áp sát.' },
    { targetId: 'baoc', reason: 'Độn Bóng Địa Hạ né Lăn Lông Lốc và dùng Hàm Mô kéo BảoC vào thế bất lợi.' },
    { targetId: 'graviton', reason: 'Chim Điện Nue đuổi tận không trung và Độn Bóng thoát khỏi trường trọng lực.' },
  ],
};

export function getCounterRelation(attackerId: string, defenderId: string): CounterRelation {
  if (attackerId === defenderId) {
    return {
      relation: 'neutral',
      damageMultiplier: 1,
      statusDurationMultiplier: 1,
      rageGainMultiplier: 1,
    };
  }

  const adv = (COUNTER_GRAPH[attackerId] || []).find((c) => c.targetId === defenderId);
  if (adv) {
    return {
      relation: 'advantage',
      damageMultiplier: 1.22,
      statusDurationMultiplier: 1.25,
      rageGainMultiplier: 1.15,
      reason: adv.reason,
    };
  }

  const disadv = (COUNTER_GRAPH[defenderId] || []).find((c) => c.targetId === attackerId);
  if (disadv) {
    return {
      relation: 'disadvantage',
      damageMultiplier: 0.88,
      statusDurationMultiplier: 0.85,
      rageGainMultiplier: 0.9,
      reason: disadv.reason,
    };
  }

  return {
    relation: 'neutral',
    damageMultiplier: 1,
    statusDurationMultiplier: 1,
    rageGainMultiplier: 1,
  };
}

export function getCharacterMatchupSummary(charId: string): CharacterMatchupSummary {
  const strongAgainst = (COUNTER_GRAPH[charId] || []).map((entry) => {
    const target = getCharacterById(entry.targetId);
    return {
      id: target.id,
      name: target.name,
      color: target.primaryColor,
      reason: entry.reason,
    };
  });

  const weakAgainst: CharacterMatchupSummary['weakAgainst'] = [];
  for (const [attackerId, list] of Object.entries(COUNTER_GRAPH)) {
    const match = list.find((c) => c.targetId === charId);
    if (match) {
      const attacker = getCharacterById(attackerId);
      weakAgainst.push({
        id: attacker.id,
        name: attacker.name,
        color: attacker.primaryColor,
        reason: match.reason,
      });
    }
  }

  return { strongAgainst, weakAgainst };
}
