/**
 * 全站单点域名与出版编目配置
 * 严禁修改根域 srzf.asia 解析；如需切换主站子域前缀，仅修改 SITE_SUBDOMAIN 即可。
 */
export const SITE_SUBDOMAIN = 'me';
export const ROOT_DOMAIN = 'srzf.asia';
export const SITE_DOMAIN = `${SITE_SUBDOMAIN}.${ROOT_DOMAIN}`;
export const SITE_URL = `https://${SITE_DOMAIN}`;
export const ASSETS_ORIGIN = 'https://assets.srzf.asia';

export const YOUTUBE_CHANNEL_ID = 'UCgoG_ne2liQ1KRdGjuwxhRg';
export const YOUTUBE_CHANNEL_URL = `https://www.youtube.com/channel/${YOUTUBE_CHANNEL_ID}`;

export const ISSUE = {
  publication: 'SISYPHUS',
  subtitle: '西西弗斯纸上编辑部',
  vol: '01',
  no: '01',
  date: '2026.12',
  city: '杭州',
  editor: '王志杰',
} as const;

export interface SectionEntry {
  code: string;
  title: string;
  enTitle: string;
  href: string;
  summary: string;
  detailItems: string[];
}

export const SECTIONS: SectionEntry[] = [
  {
    code: '01',
    title: '造物',
    enTitle: 'Builds & Gift Web',
    href: '/builds',
    summary: '五个已上线微产品网站：三关解谜来信、十页手作相册、十八问恋爱说明书与两座像素节日站。',
    detailItems: ['回忆来信', '手作风琴本', '心动说明书', '节日主题工坊', '星夜像素生日礼'],
  },
  {
    code: '02',
    title: 'AI 频道',
    enTitle: 'Zero Maker & Clips',
    href: '/ai',
    summary: 'YouTube「零号造物局」边缘同步流（含国内反代封面），搭档抖音 AI 实战竖屏精选。',
    detailItems: ['零号造物局', '边缘定时同步', '抖音 AI 实战'],
  },
  {
    code: '03',
    title: '二次元',
    enTitle: 'Plates & AMV Screening',
    href: '/acg',
    summary: '个人水彩、黑白线稿与板绘原图画页，以及三部漫剪的 720p 有声放映条。',
    detailItems: ['所以我放弃了音乐', 'Fighter', '四叠半SOS', '纸上画廊'],
  },
  {
    code: '04',
    title: '文学',
    enTitle: 'Daily Excerpts',
    href: '/literature',
    summary: '「每日词话」私人阅读摘抄簿，按议题检索与随手翻阅的字句留痕（思有九专栏暂留白）。',
    detailItems: ['每日词话', '德米安摘录', '随机翻一页'],
  },
];
