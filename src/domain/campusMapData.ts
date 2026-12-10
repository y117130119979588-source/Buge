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
  // ==================== 北区教学与运动 ====================
  {
    id: 'nbu_north_1',
    name: '北区 1 号教学楼',
    zone: '北区',
    category: 'teaching',
    aliases: ['北区1号', '北区1#', '北1', '北区1号教学楼'],
    locationHint: '位于宁波大学北区教学区核心位置，邻近北区生活区与商业街，常见专业课与电类课程在此上课。',
    mapQuery: '宁波大学北区1号教学楼',
  },
  {
    id: 'nbu_north_2',
    name: '北区 2 号教学楼 / 2#实验楼',
    zone: '北区',
    category: 'teaching',
    aliases: ['北区2号', '北区2#', '北2', '数电实验室', '北区2号教学楼'],
    locationHint: '位于宁波大学北区，含普通教室及数电/电路类实验室（如 2#数电实验室305、2号楼110），紧邻北区1号楼。',
    mapQuery: '宁波大学北区2号教学楼',
  },
  {
    id: 'nbu_north_3',
    name: '北区 3 号教学楼',
    zone: '北区',
    category: 'teaching',
    aliases: ['北区3号', '北区3#', '北3', '北区3号教学楼'],
    locationHint: '位于宁波大学北区教学楼群内，常见数学、工程基础等课程教室（如 3号楼105）。',
    mapQuery: '宁波大学北区3号教学楼',
  },
  {
    id: 'nbu_north_4',
    name: '北区 4 号教学楼 / 工科实验区',
    zone: '北区',
    category: 'teaching',
    aliases: ['北区4号', '北区4#', '北4', '北区实验楼'],
    locationHint: '位于北区北侧教学实验组团，承担部分工科专业课与实验教学。',
    mapQuery: '宁波大学北区4号教学楼',
  },
  {
    id: 'nbu_north_sports',
    name: '北区室外运动场 / 匹克球场',
    zone: '北区',
    category: 'teaching',
    aliases: ['北区室外', '匹克球场', '北区球场', '北区操场', '北区体育'],
    locationHint: '位于宁波大学北区室外体育场馆区，大学体育室外专项课（如匹克球、网球、田径）在此集合上课。',
    mapQuery: '宁波大学北区运动场',
  },

  // ==================== 东区（校本部）教学楼与核心地标 ====================
  {
    id: 'nbu_east_1_3',
    name: '东区 1–3 号教学楼（包氏教学楼群）',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['东区1-', '东区2-', '东区3-', '东区1号', '东区2号', '东区3号', '包氏教学楼'],
    locationHint: '位于宁大东区本部正门大踏步正上方，红砖连体楼群通过连廊相通，靠近包玉刚图书馆。',
    mapQuery: '宁波大学包氏教学楼',
  },
  {
    id: 'nbu_east_4',
    name: '东区 4 号教学楼（包氏教学楼群）',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['东区4-', '东区4号', '东4', '4号教学楼', '包氏4号楼'],
    locationHint: '位于宁大东区本部核心“大踏步”上方红砖连体包氏教学楼群，紧邻包玉刚图书馆（如 东区4-105 / 4-505 / 4-509）。',
    mapQuery: '宁波大学4号教学楼',
  },
  {
    id: 'nbu_east_5_6',
    name: '东区 5–6 号教学楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['东区5-', '东区6-', '东区5号', '东区6号', '5号教学楼', '6号教学楼'],
    locationHint: '位于东区包氏教学楼群延伸区，常见公共基础课与通识课程教室。',
    mapQuery: '宁波大学5号教学楼',
  },
  {
    id: 'nbu_east_8',
    name: '东区 8 号教学楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['东区8-', '东区8号', '东8', '8号教学楼'],
    locationHint: '位于宁大东区靠近学生公寓一侧的现代化教学楼，承担大量公共课与思政/通识大课。',
    mapQuery: '宁波大学8号教学楼',
  },
  {
    id: 'nbu_anzhong',
    name: '安中大楼（行政与报告厅）',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['安中', '安中大楼', '行政楼'],
    locationHint: '由赵安中先生捐建，宁大核心行政与学术会议大楼，办理教务/学籍或听学术报告常去。',
    mapQuery: '宁波大学安中大楼',
  },
  {
    id: 'nbu_longsai',
    name: '龙赛理科楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['龙赛', '龙赛楼', '龙赛理科楼', '理科楼'],
    locationHint: '物理、数学、化学等理科教学与大学物理实验主要大楼，位于东区本部。',
    mapQuery: '宁波大学龙赛理科楼',
  },
  {
    id: 'nbu_xiushan',
    name: '绣山工程楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['绣山', '绣山楼', '绣山工程楼', '工程楼'],
    locationHint: '机械、力学与工科专业核心教学及实验大楼，位于东区本部。',
    mapQuery: '宁波大学绣山工程楼',
  },
  {
    id: 'nbu_baoyushu',
    name: '包玉书科学楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['包玉书', '包玉书科学楼', '科学楼'],
    locationHint: '位于东区临近甬江一侧，宁大标志性科研与理科基础教学楼群。',
    mapQuery: '宁波大学包玉书科学楼',
  },
  {
    id: 'nbu_caoguangbiao',
    name: '曹光彪信息楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['曹光彪', '信息楼', '曹楼'],
    locationHint: '信息科学与工程学院主楼，位于东区本部，含计算机与电子信息相关机房与实验室。',
    mapQuery: '宁波大学曹光彪信息楼',
  },
  {
    id: 'nbu_siyu',
    name: '思禹建工楼 / 黄陈月莉楼',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['思禹', '建工楼', '黄陈月莉', '黄陈月莉楼'],
    locationHint: '土木建筑与相关学院教学科研楼，位于本部核心教学片区。',
    mapQuery: '宁波大学黄陈月莉楼',
  },
  {
    id: 'nbu_baoyugang_lib',
    name: '包玉刚图书馆',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['包图', '包玉刚图书馆', '老图书馆'],
    locationHint: '宁大本部标志性钟楼建筑（钟面定格 10:29），紧邻东区包氏教学楼群，适合课间自习。',
    mapQuery: '宁波大学包玉刚图书馆',
  },
  {
    id: 'nbu_zhencheng_lib',
    name: '真诚图书馆',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['真诚', '真诚图书馆', '新图书馆'],
    locationHint: '宁大主校区大型现代化综合图书馆，自习座位充足，靠近东区核心生活与教学动线。',
    mapQuery: '宁波大学真诚图书馆',
  },
  {
    id: 'nbu_zhouyiqing',
    name: '周亦卿综合体育馆',
    zone: '东区(本部)',
    category: 'teaching',
    aliases: ['周亦卿', '综合体育馆', '东区体育馆', '体育馆'],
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

  // ==================== 西区 & 分校区 ====================
  {
    id: 'nbu_lidasan',
    name: '李达三外语楼',
    zone: '西区',
    category: 'teaching',
    aliases: ['李达三', '外语楼', '西区外语'],
    locationHint: '位于西区靠近地铁宁波大学站与风华路主校门，外国语学院及大学英语听力/口语课常在此上课。',
    mapQuery: '宁波大学李达三外语楼',
  },
  {
    id: 'nbu_zongrui',
    name: '宗瑞航海楼 / 西区教学区',
    zone: '西区',
    category: 'teaching',
    aliases: ['宗瑞', '航海楼', '西区教学楼', '西区操场'],
    locationHint: '位于宁大西区，临近西区操场与生活设施，文科、外语及部分专业课程所在区域。',
    mapQuery: '宁波大学宗瑞航海楼',
  },
  {
    id: 'nbu_meishan',
    name: '宁波大学梅山校区',
    zone: '梅山/植物园',
    category: 'teaching',
    aliases: ['梅山', '梅山校区', '海洋学院', '海运学院', '食品学院'],
    locationHint: '位于北仑梅山，海洋学院、海运学院、食品科学与工程学院所在校区。',
    mapQuery: '宁波大学梅山校区',
  },
  {
    id: 'nbu_botanical',
    name: '宁波大学植物园校区',
    zone: '梅山/植物园',
    category: 'teaching',
    aliases: ['植物园', '植物园校区', '医学部'],
    locationHint: '位于镇海宁波植物园旁，医学部及相关院系所在校区。',
    mapQuery: '宁波大学植物园校区',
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

  // ==================== 校门、地铁、快递与医疗 ====================
  {
    id: 'nbu_metro_south_gate',
    name: '地铁 2 号线 · 宁波大学站（南大门）',
    zone: '东区(本部)',
    category: 'life',
    aliases: ['地铁站', '宁波大学站', '南门', '南大门', '主校门', '风华路'],
    locationHint: '位于风华路主校门旁，地铁 2 号线直达宁波站/天一广场/鼓楼，外出坐地铁首选出口。',
    mapQuery: '宁波大学地铁站',
  },
  {
    id: 'nbu_east_gate',
    name: '宁波大学东校门',
    zone: '东区(本部)',
    category: 'life',
    aliases: ['东门', '东校门'],
    locationHint: '位于东区侧，靠近东区公寓、商业街与周边餐饮点，打车/取外卖常用出入口。',
    mapQuery: '宁波大学东门',
  },
  {
    id: 'nbu_cainiao_express',
    name: '校园菜鸟驿站 / 快递服务中心',
    zone: '北区',
    category: 'life',
    aliases: ['菜鸟驿站', '快递', '快递点', '取快递', '近邻宝'],
    locationHint: '校内集中收发快递点（北区生活区及东区公寓均有快递站/智能柜），网购包裹统一取件处。',
    mapQuery: '宁波大学菜鸟驿站',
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

  const byId = (id: string) =>
    NBU_DEFAULT_LANDMARKS.find((l) => l.id === id) ?? null;

  // Fuzzy zone + building number fallback (e.g. "东区4号楼509" or "北区2-110")
  if (cleaned.includes('北区')) {
    if (/2[#号\-]/.test(cleaned)) return byId('nbu_north_2');
    if (/1[#号\-]/.test(cleaned)) return byId('nbu_north_1');
    if (/3[#号\-]/.test(cleaned)) return byId('nbu_north_3');
    if (/4[#号\-]/.test(cleaned)) return byId('nbu_north_4');
    if (/球|操场|体育/.test(cleaned)) return byId('nbu_north_sports');
  }
  if (cleaned.includes('东区')) {
    if (/8[#号\-]/.test(cleaned)) return byId('nbu_east_8');
    if (/4[#号\-]/.test(cleaned)) return byId('nbu_east_4');
    if (/[56][#号\-]/.test(cleaned)) return byId('nbu_east_5_6');
    if (/[123][#号\-]/.test(cleaned)) return byId('nbu_east_1_3');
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
