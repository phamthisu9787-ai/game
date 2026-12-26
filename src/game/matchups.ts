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
    { targetId: 'pyra', reason: 'Dịch chuyển ra sau né cột lửa Hỏa Trụ và phản cầu lửa tầm xa của Ace.' },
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
    { targetId: 'goku', reason: 'Bãi Cỏ Trói Chân 4s khóa chặt bước tốc biến và nhịp nhảy của Khỉ Đột Khổng Lồ.' },
    { targetId: 'baoc', reason: 'Bò Rống xuyên thế càn lướt và Beam Sữa trừng phạt mục tiêu to.' },
    { targetId: 'ninja', reason: 'Sóng âm & Beam diện rộng dọn sạch phân thân Ninja.' },
  ],
  mahoraga: [
    { targetId: 'glacius', reason: 'Thích nghi nhanh các đòn Băng Ngưng liên hoàn của Uraume và phản công bằng Sinh Tồn.' },
    { targetId: 'gojo', reason: 'Bánh xe thích nghi xuyên qua Vô Hạ Hạn và hóa giải chiêu thức không gian.' },
    { targetId: 'goat', reason: 'Thích nghi nhanh đòn lao húc và đàn dê con đa hit của Sơn Dương.' },
  ],
  pyra: [
    { targetId: 'glacius', reason: 'Ace khắc chế ngược bằng Hỏa Trụ phá block & thiêu đốt, dù phải né đòn Băng Ngưng của Uraume.' },
    { targetId: 'steve', reason: 'Hỏa Trụ đánh thẳng dưới chân vượt qua tháp Block và kích nổ TNT.' },
    { targetId: 'banana_guy', reason: 'Nhiệt hỏa đốt cháy vỏ chuối và phá block xuyên lớp phòng ngự chuối xanh.' },
  ],
  glacius: [
    { targetId: 'steve', reason: 'Băng Ngưng làm chậm và Đóng Băng cứng xuyên qua khả năng kháng Choáng của Steve.' },
    { targetId: 'baoc', reason: 'Đóng băng cực dễ trúng mục tiêu to nặng, chặn đứng đà Lăn.' },
    { targetId: 'chef_bun_bo', reason: 'Làm nguội nồi lẩu và khống chế chặt tầm lao vào của Đầu Bếp.' },
  ],
  volt: [
    { targetId: 'doraemon', reason: 'Sấm sét dẫn điện mạnh qua thân kim loại của Mèo Máy.' },
    { targetId: 'goku', reason: 'Tốc độ sấm sét né ném Platform của Khỉ Đột khổng lồ và dồn sốc điện mục tiêu to.' },
    { targetId: 'chef_bun_bo', reason: 'Tốc độ chớp nhoáng né chảo bay và giật điện qua dụng cụ thép.' },
  ],
  seraphina: [
    { targetId: 'pyra', reason: 'Thánh Địa hồi phục liên tục hóa giải thiêu đốt của Ace.' },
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
    { targetId: 'binh_tubi', reason: 'Ngưng Đọng Thời Gian cắt đứt combo nhảy laser và Tua Ngược hóa giải pha tự nổ.' },
  ],
  kensei: [
    { targetId: 'gojo', reason: 'Hơi Thở Mặt Trời áp sát liên hoàn và Huyễn Nhật Hồng phản công khi bị ép góc.' },
    { targetId: 'sukuna', reason: 'Huyễn Nhật Hồng tốc biến ra sau lưng phản kích Trảm & Viêm Vũ thiêu đốt tầm gần.' },
    { targetId: 'glacius', reason: 'Hơi Thở Mặt Trời khắc chế Băng Sương và Luyện Ngục Rồng Lửa truy đuổi Uraume.' },
  ],
  chef_bun_bo: [
    { targetId: 'xi_beo', reason: 'Ớt hiểm tăng sát thương khắc chế hoàn toàn lối đánh hồi máu dai dẳng của Xị Béo.' },
    { targetId: 'kensei', reason: 'Chảo Boomerang đánh trúng từ phía sau làm Tanjiro khó giữ thế áp sát.' },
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
    { targetId: 'pyra', reason: 'Vô Hạ Hạn chặn đứng thiêu đốt và Hư Thức Tử quét sạch cầu lửa của Ace.' },
    { targetId: 'ninja', reason: 'Thương hút lộ toàn bộ phân thân tàng hình và khép góc ám sát.' },
  ],
  sukuna: [
    { targetId: 'ninja', reason: 'Hắc Thiểm lướt sau lưng & Counter bắt chết các pha ám sát của Ninja.' },
    { targetId: 'megumi', reason: 'Nguyền Vương áp đảo hoàn toàn Thập Chủng Ảnh và dồn chết trước khi mở Chimera Shadow Garden.' },
    { targetId: 'chronos', reason: 'Counter & Hắc Thiểm 100% Chí Mạng trừng phạt Dr. Strange ngay khi hết Tua Ngược.' },
    { targetId: 'binh_tubi', reason: 'Counter bắt chết pha ẩn thân đánh sau lưng và áp sát trừng phạt tầm bắn Laser.' },
  ],
  megumi: [
    { targetId: 'baoc', reason: 'Độn Bóng Địa Hạ né Lăn Lông Lốc và dùng Hàm Mô kéo BảoC vào thế bất lợi.' },
    { targetId: 'goat', reason: 'Đàn Thoát Thỏ và Chim Điện Nue truy đuổi sát sao tốc độ di chuyển của Sơn Dương.' },
    { targetId: 'goku', reason: 'Độn Bóng Địa Hạ né được cú đập Khỉ Đột và khóa nhịp tốc biến bằng Hàm Mô.' },
  ],
  xi_beo: [
    { targetId: 'ninja', reason: 'Nhảy Đè & Xả Rắm tự động ngắm sau lưng lột sạch phân thân lẫn tàng hình.' },
    { targetId: 'volt', reason: 'Thể lực dồi dào chịu sốc điện tốt, Võ Mồm & Ngộ Độc cắt đứt tốc độ Kashimo.' },
    { targetId: 'seraphina', reason: '5 lần dịch chuyển & Xả Rắm đẩy văng Hana ra khỏi Thánh Địa hồi máu.' },
  ],
  goat: [
    { targetId: 'bo_chien_binh', reason: 'Chuyên ăn sạch Bãi Cỏ của Bò Chiến Binh để hồi máu ngược lại cực mạnh.' },
    { targetId: 'graviton', reason: 'Sơn Dương Húc bật văng khỏi trường trọng lực và hồi máu bền bỉ.' },
    { targetId: 'binh_tubi', reason: 'Cơ động áp đảo lao húc cắt ngang nhịp nhảy bắn Laser của Bình Tubi.' },
  ],
  banana_guy: [
    { targetId: 'baoc', reason: 'Vỏ Chuối ngáng chân pha Lăn Lông Lốc và Giáp Vỏ Chuối phản choáng đòn cận chiến.' },
    { targetId: 'kensei', reason: 'Vỏ Chuối & Laser Sữa Chuối Lắc làm gián đoạn chuỗi Sinh Sinh Lưu Chuyển của Tanjiro.' },
    { targetId: 'mahoraga', reason: 'Chuối Xanh giảm 70% sát thương thích nghi và bẫy vỏ chuối ngáng chân.' },
  ],
  binh_tubi: [
    { targetId: 'boomer', reason: 'Độ bật nhảy siêu cao và Laser Đỏ xuyên map trừng phạt mưa tên lửa & bẫy mìn.' },
    { targetId: 'bo_chien_binh', reason: 'Sóng xung kích full map và combo nhảy Laser auto-aim phá thế tụ Beam Sữa.' },
    { targetId: 'xi_beo', reason: 'Laser Đỏ xuyên tầm xa và Nộ Chiêu 3 gây Ngủ không hồi máu khắc chế hồi phục của Xị Béo.' },
  ],
  chou: [
    { targetId: 'seraphina', reason: 'Thường Dạ Cô Nguyệt Vô Gian bắn 8 hướng và 32 trăng mini khống chế hoàn toàn bầu trời.' },
    { targetId: 'kensei', reason: 'Thanh kiếm dài ở dạng Quái Vật vượt trội tầm chém của Tanjiro và áp đảo bằng trăng khuyết.' },
    { targetId: 'goku', reason: 'Kiếm dài dạng Quái Vật và mưa 32 trăng khuyết kiểm soát tầm nhảy đập của Khỉ Đột.' },
  ],
  goku: [
    { targetId: 'steve', reason: 'Tốc biến đấm phá Block & Khỉ Đột ném thẳng Platform nghiền nát tháp 3 Block của Steve.' },
    { targetId: 'doraemon', reason: 'Tốc biến ra sau lưng né Áo Choàng A Lê Hấp và Khỉ Đột đập nát phòng tuyến tầm xa.' },
    { targetId: 'mahoraga', reason: 'Máu càng thấp sát thương càng to cùng chuỗi 3 pha tốc biến Choáng hạ gục trước khi thích nghi.' },
  ],
  jungle_boy: [
    { targetId: 'doraemon', reason: 'Dây rừng kéo lại khống chế tầm xa kết hợp tốc biến ra sau quật liên tục.' },
    { targetId: 'ryu', reason: 'Counter Nộ phản thẳng tia Granite Blast và lao chém áp sát ngắt tích lực.' },
    { targetId: 'kensei', reason: 'Tại Rừng Ma Thuật & Đỉnh Tuyết tăng +10% toàn chỉ số vượt trội giao tranh tay đôi.' },
  ],
  spiderman: [
    { targetId: 'steve', reason: 'Đu tơ vượt tháp Block và Nộ C2 đập vỡ ném thẳng Platform nghiền nát phòng tuyến.' },
    { targetId: 'boomer', reason: 'Giác Quan Nhện, tốc độ cao và đu tơ né hoàn toàn bom nổ từ xa.' },
    { targetId: 'doraemon', reason: 'Màng tơ trói buộc và Loạt Tơ Ép Tường phá Block khóa chặt khả năng chạy trốn.' },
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
