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
 * Balanced 3-regular Counter Graph across all 22 fighters:
 * Every fighter counters exactly 3 targets and is countered by exactly 3 fighters.
 */
export const COUNTER_GRAPH: Record<string, CounterTarget[]> = {
  doraemon: [
    { targetId: 'boomer', reason: 'Áo Choàng A Lê Hấp phản bom và mưa tên lửa cực hiệu quả.' },
    { targetId: 'pyra', reason: 'Dịch chuyển ra sau né cột lửa và phản cầu lửa tầm xa.' },
    { targetId: 'goat', reason: 'Cánh Cửa Thần Kỳ & Đại Bác Hơi ngắt nhịp lao húc của Sơn Dương.' },
  ],
  baoc: [
    { targetId: 'volt', reason: 'Thể hình siêu nặng chống sốc tốc độ và ép góc Kashimo.' },
    { targetId: 'xi_beo', reason: 'Giáp Tanker chống đẩy lùi, lăn qua đòn đè và kháng khống chế.' },
    { targetId: 'chef_bun_bo', reason: 'Giáp Tanker chống đẩy lùi, càn thẳng qua chảo và đồ ăn.' },
  ],
  ninja: [
    { targetId: 'seraphina', reason: 'Ám sát dồn sát thương kết liễu trước khi kịp hồi máu.' },
    { targetId: 'xi_beo', reason: 'Ám sát tốc độ cao chém xuyên qua lúc Xị Béo đang ăn vặt hoặc ngủ.' },
    { targetId: 'chronos', reason: 'Phân thân gây nhiễu loạn nhịp và bắt chết sau khi Tua Ngược.' },
  ],
  bo_chien_binh: [
    { targetId: 'titan', reason: 'Bãi Cỏ Trói Chân 4s khóa chết chiến binh chậm chạp (không đỡ, không gây ST).' },
    { targetId: 'baoc', reason: 'Bò Rống xuyên thế càn lướt và Beam Sữa trừng phạt mục tiêu to.' },
    { targetId: 'mit_to_bit', reason: 'Sóng âm & Beam diện rộng dọn sạch đội quân Minions.' },
  ],
  mit_to_bit: [
    { targetId: 'kensei', reason: 'Đàn Minions & vật phẩm rơi bất ngờ phá thế Phản Đòn Kiếm Đạo.' },
    { targetId: 'mahoraga', reason: 'Kỹ năng ngẫu nhiên đa dạng khiến bánh xe khó tích lũy thích nghi.' },
    { targetId: 'doraemon', reason: 'Áp lực quân số áp đảo khả năng phòng thủ đơn mục tiêu.' },
  ],
  mahoraga: [
    { targetId: 'glacius', reason: 'Thích nghi nhanh các đòn Băng Ngưng liên hoàn của Uraume và phản công bằng Sinh Tồn.' },
    { targetId: 'gojo', reason: 'Bánh xe thích nghi xuyên qua Vô Hạ Hạn và hóa giải chiêu thức không gian.' },
    { targetId: 'goat', reason: 'Thích nghi nhanh đòn lao húc và đàn dê con đa hit của Sơn Dương.' },
  ],
  pyra: [
    { targetId: 'glacius', reason: 'Thuộc tính Lửa áp đảo hoàn toàn Băng Ngưng của Uraume và làm tan vùng hàn khí.' },
    { targetId: 'steve', reason: 'Cầu Lửa & Cột Lửa đánh từ trên cao vượt qua tháp 3 Block và kích nổ TNT.' },
    { targetId: 'mit_to_bit', reason: 'Cột Lửa & Bùng Nổ Nhiệt Hạch đốt cháy toàn bộ Minions ngay lập tức.' },
    { targetId: 'banana_guy', reason: 'Nhiệt hỏa đốt cháy vỏ chuối và xuyên qua lớp phòng ngự chuối xanh.' },
  ],
  glacius: [
    { targetId: 'steve', reason: 'Băng Ngưng làm chậm và Đóng Băng cứng xuyên qua khả năng kháng Choáng của Steve.' },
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
    { targetId: 'boomer', reason: 'Hồi máu bền bỉ hóa giải lối đánh rỉa máu từ bom và tên lửa của Kim Jong Un.' },
    { targetId: 'doraemon', reason: 'Ánh Sáng Phán Quyết đánh thẳng từ trên cao, né Áo Choàng cận chiến.' },
  ],
  graviton: [
    { targetId: 'boomer', reason: 'Vùng Trọng Trường nuốt gọn và bẻ cong bom nảy lẫn tên lửa.' },
    { targetId: 'sukuna', reason: 'Vùng Trọng Trường & Hố Đen khóa chặt các pha Dash áp sát của Sukuna máu giấy.' },
    { targetId: 'glacius', reason: 'Làm chủ không trung né tường băng gai và kéo phá nhịp Băng Ngưng của Uraume.' },
    { targetId: 'banana_guy', reason: 'Trọng trường giữ trên không né vỏ chuối và bẻ gãy pha lăn cầu chuối.' },
  ],
  boomer: [
    { targetId: 'chronos', reason: 'Đặt Mìn Cạm Bẫy ngay vị trí cũ hoặc trên Platform khiến Dr. Strange Tua Ngược là nổ.' },
    { targetId: 'sukuna', reason: 'Bẫy mìn và mưa tên lửa tầm xa trừng phạt bộ chiêu cận chiến giáp mỏng của Sukuna.' },
    { targetId: 'bo_chien_binh', reason: 'Mưa Tên Lửa từ xa phá vỡ hoàn toàn thế đứng tụ Beam Sữa.' },
  ],
  chronos: [
    { targetId: 'mahoraga', reason: 'Ngưng Đọng Thời Gian & Tua Ngược làm rối loạn nhịp thích nghi.' },
    { targetId: 'gojo', reason: 'Vòng Ma Pháp Ngưng Đọng vượt qua khoảng cách vô hạn của Vô Hạ Hạn.' },
    { targetId: 'seraphina', reason: 'Ngưng Đọng Thời Gian cắt ngang hồi máu và dồn sát thương phép.' },
  ],
  kensei: [
    { targetId: 'gojo', reason: 'Kiếm ý chém đứt không gian và Phản Đòn bắt bài Hách lao tới.' },
    { targetId: 'sukuna', reason: 'Phản Đòn Kiếm Đạo bắt chết các pha lao tới và Hắc Thiểm trên thân hình máu giấy.' },
    { targetId: 'megumi', reason: 'Phản Đòn Kiếm Đạo chặt đứt đòn kéo Hàm Mô và dứt điểm khi Megumi vừa trồi lên.' },
  ],
  chef_bun_bo: [
    { targetId: 'xi_beo', reason: 'Ớt hiểm tăng sát thương khắc chế hoàn toàn lối đánh hồi máu dai dẳng của Xị Béo.' },
    { targetId: 'kensei', reason: 'Chảo Boomerang đánh trúng từ phía sau phá thế Phản Đòn Kiếm Đạo.' },
    { targetId: 'graviton', reason: 'Mưa Xúc Xích dội từ đỉnh màn hình áp đảo không gian của Graviton.' },
  ],
  steve: [
    { targetId: 'bo_chien_binh', reason: 'Kháng Choáng tuyệt đối vô hiệu hóa Bò Rống và tháp 3 Block chắn tia Beam.' },
    { targetId: 'megumi', reason: 'Miễn Choáng tuyệt đối khắc chế hoàn toàn Chim Điện Nue và tháp Block chặn Thỏ lẫn Hàm Mô.' },
    { targetId: 'volt', reason: 'Miễn nhiễm hoàn toàn Choáng sấm sét và cắt góc di chuyển bằng Xe Mỏ TNT.' },
    { targetId: 'banana_guy', reason: 'Kháng Choáng tuyệt đối miễn nhiễm hoàn toàn Vỏ Chuối lẫn Giáp Vỏ Chuối phản choáng.' },
  ],
  gojo: [
    { targetId: 'graviton', reason: 'Thương & Hách áp đảo hoàn toàn trường trọng lực, Hư Thức Tử nuốt gọn Hố Đen.' },
    { targetId: 'pyra', reason: 'Vô Hạ Hạn chặn đứng thiêu đốt và Hư Thức Tử quét sạch cầu lửa.' },
    { targetId: 'ninja', reason: 'Thương hút lộ toàn bộ phân thân tàng hình và khép góc ám sát.' },
  ],
  sukuna: [
    { targetId: 'ninja', reason: 'Hắc Thiểm lướt sau lưng & Counter bắt chết các pha ám sát của Ninja.' },
    { targetId: 'megumi', reason: 'Nguyền Vương áp đảo hoàn toàn Thập Chủng Ảnh và dồn chết trước khi mở Chimera Shadow Garden.' },
    { targetId: 'chronos', reason: 'Counter & Hắc Thiểm 100% Chí Mạng trừng phạt Dr. Strange ngay khi hết Tua Ngược.' },
  ],
  megumi: [
    { targetId: 'mit_to_bit', reason: 'Đàn Thoát Thỏ & Chim Điện Nue quét sạch đội quân Minions và lẩn bóng áp sát.' },
    { targetId: 'baoc', reason: 'Độn Bóng Địa Hạ né Lăn Lông Lốc và dùng Hàm Mô kéo BảoC vào thế bất lợi.' },
    { targetId: 'goat', reason: 'Đàn Thoát Thỏ và Chim Điện Nue truy đuổi sát sao tốc độ di chuyển của Sơn Dương.' },
  ],
  xi_beo: [
    { targetId: 'ninja', reason: 'Nhảy Đè & Xả Rắm tự động ngắm sau lưng lột sạch phân thân lẫn tàng hình.' },
    { targetId: 'volt', reason: 'Thể lực dồi dào chịu sốc điện tốt, Võ Mồm & Ngộ Độc cắt đứt tốc độ Kashimo.' },
    { targetId: 'seraphina', reason: '5 lần dịch chuyển & Xả Rắm đẩy văng Thánh Nữ ra khỏi Thánh Địa hồi máu.' },
  ],
  goat: [
    { targetId: 'bo_chien_binh', reason: 'Chuyên ăn sạch Bãi Cỏ của Bò Chiến Binh để hồi máu ngược lại cực mạnh.' },
    { targetId: 'titan', reason: 'Cơ động áp đảo né Búa Tạ và húc đẩy lùi Titan cồng kềnh ra rìa đấu trường.' },
    { targetId: 'graviton', reason: 'Sơn Dương Húc bật văng khỏi trường trọng lực và hồi máu bền bỉ.' },
  ],
  banana_guy: [
    { targetId: 'baoc', reason: 'Vỏ Chuối ngáng chân pha Lăn Lông Lốc và Giáp Vỏ Chuối phản choáng đòn cận chiến.' },
    { targetId: 'titan', reason: 'Chuối Xanh giảm 70% sát thương Búa Tạ và Laser Sữa Chuối Lắc cấu rỉa mục tiêu chậm.' },
    { targetId: 'kensei', reason: 'Vỏ Chuối & Laser Sữa Chuối Lắc phá thế Phản Đòn Kiếm Đạo dễ dàng.' },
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
