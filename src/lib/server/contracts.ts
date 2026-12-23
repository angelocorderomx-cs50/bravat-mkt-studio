import { compositions } from "../artDirection";
import { z } from "zod";
import { artworkPath } from "./files";

const uuid = z.uuid();
const agent = z.enum([
  "researcher",
  "director",
  "creator",
  "copy",
  "designer",
  "video",
  "smm",
]);
const channel = z.enum(["gbp", "facebook", "instagram", "tiktok"]);
const channels = z
  .array(channel)
  .min(1)
  .max(4)
  .refine((values) => new Set(values).size === values.length);
const format = z.enum([
  "carousel",
  "single_image",
  "reel_video",
  "text_post",
  "gbp_update",
]);
const text = (max: number) => z.string().trim().min(1).max(max);
const instant = z.iso.datetime({ offset: true });
const link = z
  .url({ protocol: /^https$/ })
  .max(4096)
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  });
const artwork = z.union([link, z.string().max(1024).regex(artworkPath)]);
const count = z.int().min(0).max(2147483647);

export const dispatchBody = z
  .strictObject({
    type: z.literal("dispatch"),
    brand_id: uuid,
    piece_id: uuid.optional(),
    agent_key: agent,
    scheduled_for: instant.optional(),
  })
  .refine((value) => value.piece_id || value.agent_key === "researcher", {
    path: ["piece_id"],
  })
  .refine((value) => !value.scheduled_for || value.agent_key === "smm", {
    path: ["scheduled_for"],
  });

export const actionBody = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("design"),
    piece_id: uuid,
    brand_id: uuid,
    expected_updated_at: instant,
    composition: z.enum(compositions),
    variation: uuid,
    headline: z
      .string()
      .trim()
      .max(72)
      .regex(/^[^\p{Cc}\p{Cf}]*$/u),
  }),
  z
    .strictObject({
      type: z.literal("learning"),
      op: z.enum(["pin", "toggle", "delete", "edit"]),
      id: uuid,
      brand_id: uuid,
      expected_updated_at: instant,
      rule_text: text(2000).optional(),
    })
    .refine((a) => (a.op === "edit") === Boolean(a.rule_text), {
      path: ["rule_text"],
    }),
  z
    .strictObject({
      type: z.literal("review"),
      piece_id: uuid,
      action: z.enum(["approved", "changes_requested", "rejected"]),
      target_agent_key: agent.exclude(["smm", "researcher"]).optional(),
      comment: z.string().trim().max(5000),
      expected_updated_at: instant,
      video_logo_confirmed: z.boolean().optional(),
      program: z.boolean().optional(),
      publish_now: z.boolean().optional(),
      already_approved: z.boolean().optional(),
      channels: channels.optional(),
      scheduled_for: instant.nullable().optional(),
      buffer_assets: z.partialRecord(channel, z.array(uuid).max(35)).optional(),
      buffer_targets: z.partialRecord(channel, text(250)).optional(),
    })
    .refine(
      (value) =>
        value.program
          ? value.action === "approved" &&
            Boolean(value.channels?.length) &&
            !(value.publish_now && value.scheduled_for)
          : !(
              value.publish_now ||
              value.already_approved ||
              value.channels ||
              value.scheduled_for ||
              value.buffer_assets ||
              value.buffer_targets
            ),
      { path: ["program"] },
    )
    .refine(
      (value) =>
        (value.action === "changes_requested") ===
        Boolean(value.target_agent_key),
      { path: ["target_agent_key"] },
    )
    .refine((value) => value.action === "approved" || Boolean(value.comment), {
      path: ["comment"],
    }),
  z.strictObject({
    type: z.literal("convert"),
    trend_id: uuid,
    format,
    channels,
    goal: text(2000),
    target_date: z.iso.date(),
  }),
  z.strictObject({
    type: z.literal("agent"),
    key: agent,
    is_active: z.boolean(),
    model_name: text(200),
    system_prompt: text(50000),
  }),
  z.strictObject({
    type: z.literal("brand"),
    id: uuid,
    brand_md: text(50000),
    palette: z
      .array(z.string().regex(/^#[0-9a-f]{6}$/i))
      .min(1)
      .max(50),
    banned_words: z.array(text(200)).max(200),
    approved_ctas: z.array(text(500)).max(200),
  }),
  dispatchBody,
]);

const research = z.strictObject({
  title: text(500),
  summary: text(5000),
  source_url: link,
  hook_suggestion: text(2000),
  channel_fit: channels,
  impact_score: z.int().min(1).max(100),
});
const brief = z.strictObject({
  brief: z
    .record(text(100), text(5000))
    .refine((value) => Object.keys(value).length > 0),
  pillar: text(500),
  goal: text(2000),
  format,
  channels,
});
const script = z.strictObject({ script: text(50000) });
const copy = z.strictObject({
  copy_by_channel: z.partialRecord(channel, text(10000)),
  cta: text(500),
  hooks_ab: z.strictObject({ a: text(2000), b: text(2000) }).optional(),
  hashtags: z.array(text(100)).max(100),
});
const design = z.strictObject({
  design_assets: z
    .array(
      z.strictObject({
        url: artwork,
        ratio: z.enum(["1:1", "4:5", "9:16"]),
        label: text(300),
      }),
    )
    .min(1)
    .max(100),
});
const video = z.strictObject({ video_url: link, video_thumbnail_url: artwork });
const schedule = z.strictObject({ scheduled_for: instant });
const publication = z.strictObject({
  published_urls: z.partialRecord(channel, link),
});
const metrics = z.strictObject({
  metrics: z
    .array(
      z.strictObject({
        channel,
        recorded_at: z.iso.date(),
        impressions: count,
        reach: count,
        clicks: count,
        likes: count,
        comments: count,
        shares: count,
        leads_generated: count,
      }),
    )
    .min(1)
    .max(200),
});
const usage = {
  run_id: uuid,
  model_used: text(200).optional(),
  tokens_input: count.default(0),
  tokens_output: count.default(0),
  cost_usd: z.number().min(0).lt(1000000).default(0),
  duration_ms: count.default(0),
  output_preview: z.string().trim().max(2000).optional(),
};

export const updateBody = z.discriminatedUnion("status", [
  z.strictObject({
    ...usage,
    status: z.literal("succeeded"),
    output: z.union([
      research,
      brief,
      script,
      copy,
      design,
      video,
      schedule,
      publication,
      metrics,
    ]),
  }),
  z.strictObject({
    ...usage,
    status: z.literal("failed"),
    error_message: text(2000),
  }),
]);
