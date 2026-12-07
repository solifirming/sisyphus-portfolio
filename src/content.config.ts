import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const builds = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/builds' }),
  schema: z.object({
    title: z.string(),
    category: z.enum(['心意礼物', '互动测试', '节日工坊']),
    summary: z.string(),
    status: z.string(),
    url: z.string().url(),
    cover: z.string(),
    order: z.number().int(),
    year: z.string(),
    techStack: z.array(z.string()),
    repoUrl: z.string().url().optional(),
    highlights: z.array(z.string()).optional(),
    notes: z.string().optional(),
    featured: z.boolean().optional(),
  }),
});

const douyinAi = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/ai-douyin' }),
  schema: z.object({
    title: z.string(),
    date: z.string(),
    topic: z.string(),
    summary: z.string(),
    cover: z.string(),
    previewVideo: z.string().optional(),
    douyinUrl: z.string().url().optional(),
    projectUrl: z.string().url().optional(),
    tools: z.array(z.string()).optional(),
    duration: z.string().optional(),
    highlights: z.array(z.string()).optional(),
    featured: z.boolean().optional(),
  }),
});

const amvs = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/amvs' }),
  schema: z.object({
    title: z.string(),
    anime: z.string(),
    music: z.string(),
    year: z.string(),
    cover: z.string(),
    previewVideo: z.string(),
    tags: z.array(z.string()),
    tools: z.array(z.string()),
    bilibiliUrl: z.string().url().optional(),
    douyinUrl: z.string().url().optional(),
    duration: z.string().optional(),
    notes: z.string().optional(),
    featured: z.boolean().optional(),
  }),
});

const artworks = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/artworks' }),
  schema: z.object({
    title: z.string(),
    medium: z.enum(['黑白线稿', '水彩手绘', '板绘']),
    date: z.string(),
    thumb: z.string(),
    fullImage: z.string(),
    aspectRatio: z.string(),
    series: z.string().optional(),
    caption: z.string().optional(),
    featured: z.boolean().optional(),
  }),
});

const literature = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/literature' }),
  schema: z.object({
    type: z.enum(['essay', 'quote']),
    date: z.string(),
    content: z.string(),
    tags: z.array(z.string()),
    title: z.string().optional(),
    url: z.string().url().optional(),
    source: z.string().optional(),
    featured: z.boolean().optional(),
  }),
});

const now = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/now' }),
  schema: z.object({
    updatedAt: z.string(),
    city: z.string(),
    doing: z.string(),
    exploring: z.string(),
    socials: z.array(
      z.object({
        label: z.string(),
        href: z.string(),
      })
    ),
    youtubeBilibiliMap: z.record(z.string(), z.string()).optional(),
  }),
});

export const collections = {
  builds,
  douyinAi,
  amvs,
  artworks,
  literature,
  now,
};
