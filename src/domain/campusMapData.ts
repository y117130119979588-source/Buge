export interface CampusLandmark {
  id: string;
  name: string;
  zone: '东区(本部)' | '北区' | '西区' | '梅山/植物园' | '自定义';
  category?: 'teaching' | 'dining' | 'life';
  aliases: string[];
  locationHint: string;
  mapQuery: string;
  isCustom?: boolean;
}

export const NBU_DEFAULT_LANDMARKS: CampusLandmark[] = [
  {
    id: 'nbu_north_1',
    name: '北区 1 号教学楼',
    zone: '北区',
    aliases: ['北区1号', '北区1#', '北1', '北区1号教学楼'],
    locationHint: '位于宁波大学北区教学区核心位置，邻近北区生活区与商业街，常见专业课与电类课程在此上课。',
    mapQuery: '宁波大学北区1号教学楼',
  },
  {
    id: 'nbu_north_2',
    name: '北区 2 号教学楼 / 2#实验楼',
    zone: '北区',
    aliases: ['北区2号', '北区2#', '北2', '数电实验室', '北区2号教学楼'],
    locationHint: '位于宁波大学北区，含普通教室及数电/电路类实验室（如 2#数电实验室305、2号楼110），紧邻北区1号楼。',
    mapQuery: '宁波大学北区2号教学楼',
  },
  {
    id: 'nbu_north_3',
    name: '北区 3 号教学楼',
    zone: '北区',
    aliases: ['北区3号', '北区3#', '北3', '北区3号教学楼'],
    locationHint: '位于宁波大学北区教学楼群内，常见数学、工程基础等课程教室（如 3号楼105）。',
    mapQuery: '宁波大学北区3号教学楼',
  },
  {
    id: 'nbu_north_sports',
    name: '北区室外运动场 / 匹克球场',
    zone: '北区',
    aliases: ['北区室外', '匹克球场', '北区球场', '北区操场', '北区体育'],
    locationHint: '位于宁波大学北区室外体育场馆区，大学体育室外专项课（如匹克球、网球、田径）在此集合上课。',
    mapQuery: '宁波大学北区运动场',
  },
  {
    id: 'nbu_east_4',
    name: '东区 4 号教学楼（包氏教学楼群）',
    zone: '东区(本部)',
    aliases: ['东区4-', '东区4号', '东4', '4号教学楼', '包氏4号楼'],
    locationHint: '位于宁大东区本部核心“大踏步”上方红砖连体包氏教学楼群，紧邻包玉刚图书馆（如 东区4-105 / 4-505 / 4-509）。',
    mapQuery: '宁波大学4号教学楼',
  },
  {
    id: 'nbu_east_1_3',
    name: '东区 1-3 号教学楼（包氏教学楼群）',
    zone: '东区(本部)',
    aliases: ['东区1-', '东区2-', '东区3-', '东区1号', '东区2号', '东区3号', '包氏教学楼'],
    locationHint: '位于宁大东区本部正门大踏步正上方，1-4号楼通过连廊相通，靠近包玉刚图书馆。',
    mapQuery: '宁波大学包氏教学楼',
  },
  {
    id: 'nbu_east_8',
    name: '东区 8 号教学楼',
    zone: '东区(本部)',
    aliases: ['东区8-', '东区8号', '东8', '8号教学楼'],
    locationHint: '位于宁大东区靠近学生公寓一侧的现代化教学楼，承担大量公共课与思政/通识大课。',
    mapQuery: '宁波大学8号教学楼',
  },
  {
    id: 'nbu_baoyugang_lib',
    name: '包玉刚图书馆',
    zone: '东区(本部)',
    aliases: ['包图', '包玉刚图书馆', '老图书馆'],
    locationHint: '宁大本部标志性钟楼建筑（钟面定格 10:29），紧邻东区包氏教学楼群，适合课间自习。',
    mapQuery: '宁波大学包玉刚图书馆',
  },
  {
    id: 'nbu_zhencheng_lib',
    name: '真诚图书馆',
    zone: '东区(本部)',
    aliases: ['真诚', '真诚图书馆', '新图书馆'],
    locationHint: '宁大主校区大型现代化综合图书馆，自习座位充足，靠近东区核心生活与教学动线。',
    mapQuery: '宁波大学真诚图书馆',
  },
  {
    id: 'nbu_caoguangbiao',
    name: '曹光彪信息楼',
    zone: '东区(本部)',
    aliases: ['曹光彪', '信息楼', '曹楼'],
    locationHint: '信息科学与工程学院主楼，位于东区本部，含计算机与电子信息相关机房与实验室。',
    mapQuery: '宁波大学曹光彪信息楼',
  },
  {
    id: 'nbu_zhouyiqing',
    name: '周亦卿综合体育馆',
    zone: '东区(本部)',
    aliases: ['周亦卿', '综合体育馆', '东区体育馆'],
    locationHint: '位于东区本部体育区，室内体育课、羽毛球/篮球及大型校园活动常用场馆。',
    mapQuery: '宁波大学周亦卿综合体育馆',
  },
  {
    id: 'nbu_linxingqin',
    name: '林杏琴会堂 / 锦绣小剧场',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['林杏琴', '会堂', '锦绣小剧场', '小剧场'],
    locationHint: '宁大本部大型报告厅与讲座/文艺演出常用场馆，校园讲座与重要会议常在此举办。',
    mapQuery: '宁波大学林杏琴会堂',
  },
  // ==================== 食堂与美食 ====================
  {
    id: 'nbu_dining_1',
    name: '第一餐厅（一食堂）',
    zone: '东区(本部)',
    category: 'dining',
    aliases: ['一食堂', '第一餐厅', '东区食堂', '吃饭'],
    locationHint: '位于本部东区，分一二两层，涵盖大众大伙与各地特色小吃，东区下课干饭最方便。',
    mapQuery: '宁波大学第一餐厅',
  },
  {
    id: 'nbu_dining_2',
    name: '第二餐厅（二食堂 · 含清真）',
    zone: '东区(本部)',
    category: 'dining',
    aliases: ['二食堂', '第二餐厅', '清真餐厅', '东区清真'],
    locationHint: '位于本部东区，一楼大众餐厅、二楼设清真餐厅，菜品实惠丰富。',
    mapQuery: '宁波大学第二餐厅',
  },
  {
    id: 'nbu_dining_yongjiang',
    name: '甬江学生餐厅（宁园美食广场）',
    zone: '东区(本部)',
    category: 'dining',
    aliases: ['甬江餐厅', '宁园', '美食广场', '沸点咖啡'],
    locationHint: '宁大高人气多层综合餐厅：一楼轻食咖啡茶语、二楼自选炒菜/火锅、三楼宁园美食广场。',
    mapQuery: '宁波大学甬江餐厅',
  },
  {
    id: 'nbu_dining_3',
    name: '第三餐厅（三食堂）',
    zone: '西区',
    category: 'dining',
    aliases: ['三食堂', '第三餐厅', '西区食堂', '西区清真'],
    locationHint: '位于本部/西区交界，一楼大众餐、二楼西区清真餐厅、三楼教工餐厅。',
    mapQuery: '宁波大学第三餐厅',
  },
  {
    id: 'nbu_dining_5',
    name: '第五餐厅（北区食堂）',
    zone: '北区',
    category: 'dining',
    aliases: ['五食堂', '第五餐厅', '北区食堂', '北区吃饭'],
    locationHint: '位于北区学生公寓与教学区旁，环境宽敞明亮，常有宁波时令海鲜与特色简餐，北区下课首选。',
    mapQuery: '宁波大学第五餐厅',
  },
  {
    id: 'nbu_dining_north_village',
    name: '北一村 / 北二村餐厅 & 商业步行街',
    zone: '北区',
    category: 'dining',
    aliases: ['北一村', '北二村', '步行街', '小吃街', '农贸步行街'],
    locationHint: '位于北区生活圈，玻璃幕墙双层现代餐厅及周边小吃步行街，夜宵聚餐和日用采买一站搞定。',
    mapQuery: '宁波大学北区步行街',
  },
  {
    id: 'nbu_hospital',
    name: '宁波大学校医院',
    zone: '东区(本部)',
    category: 'life',
    aliases: ['校医院', '医务室', '看病', '体检'],
    locationHint: '宁大校内医疗与体检点，日常看病开药、体测/入学体检常去。',
    mapQuery: '宁波大学校医院',
  },
];

export function normalizeClassroomQuery(raw: string): string {
  return raw
    .replace(/^@+/, '')
    .replace(/[（(].*?[）)]/g, '')
    .trim();
}

export function matchClassroomToBuilding(
  rawClassroom: string,
  customLandmarks: CampusLandmark[] = []
): CampusLandmark | null {
  const cleaned = normalizeClassroomQuery(rawClassroom).toLowerCase();
  if (!cleaned) return null;

  const all = [...customLandmarks, ...NBU_DEFAULT_LANDMARKS];

  // Exact alias match first
  for (const item of all) {
    for (const alias of item.aliases) {
      if (alias && cleaned.includes(alias.toLowerCase())) {
        return item;
      }
    }
    if (cleaned.includes(item.name.toLowerCase())) {
      return item;
    }
  }

  // Fuzzy zone + building number fallback (e.g. "东区4号楼509" or "北区2-110")
  if (cleaned.includes('北区')) {
    if (/2[#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[1];
    if (/1[#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[0];
    if (/3[#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[2];
    if (/球|操场|体育/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[3];
  }
  if (cleaned.includes('东区')) {
    if (/8[#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[6];
    if (/4[#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[4];
    if (/[123][#号\-]/.test(cleaned)) return NBU_DEFAULT_LANDMARKS[5];
  }

  return null;
}

export function buildNavigationQuery(
  rawClassroom: string,
  matched: CampusLandmark | null
): string {
  if (matched) return matched.mapQuery;
  const cleaned = normalizeClassroomQuery(rawClassroom);
  if (!cleaned) return '宁波大学';
  return cleaned.includes('宁波大学') ? cleaned : `宁波大学${cleaned}`;
}
