export type Channel = "gbp" | "facebook" | "instagram" | "tiktok";
export type BufferNetwork =
  "google_business" | "facebook" | "instagram" | "tiktok";
export type BufferConnection = {
  channel_id: string;
  organization_id: string;
  organization_name: string;
  display_name: string;
  network: BufferNetwork;
  status: "connected" | "disconnected";
  brand_id: string | null;
  enabled: boolean;
};
export type AgentKey =
  "researcher" | "director" | "creator" | "copy" | "designer" | "video" | "smm";
export type Status =
  | "idea"
  | "brief_ready"
  | "script_ready"
  | "copy_ready"
  | "design_ready"
  | "video_ready"
  | "pending_approval"
  | "changes_requested"
  | "approved"
  | "scheduled"
  | "published"
  | "rejected";
export type Format =
  "carousel" | "single_image" | "reel_video" | "text_post" | "gbp_update";
export type Brand = {
  logo_path?: string | null;
  logo_url?: string | null;
  id: string;
  slug: string;
  name: string;
  brand_md: string;
  palette: string[];
  active: boolean;
  banned_words: string[];
  approved_ctas: string[];
  created_at: string;
};
export type Agent = {
  id: string;
  key: AgentKey;
  name: string;
  role_description: string;
  system_prompt: string;
  model_name: string;
  is_active: boolean;
  sort_order: number;
};
export type Trend = {
  is_sample?: boolean;
  id: string;
  brand_id: string;
  title: string;
  summary: string;
  source_url: string;
  hook_suggestion: string;
  channel_fit: Channel[];
  impact_score: number;
  status: "new" | "selected" | "discarded";
  created_at: string;
};
export type Asset = { url: string; ratio: string; label: string };
export type Learning = {
  id: string;
  brand_id: string;
  agent_key: AgentKey | "all";
  channel: Channel | null;
  learning_type: "do" | "avoid" | "golden_example";
  title: string;
  rule_text: string;
  source_piece_id: string | null;
  source_event_id: string | null;
  occurrences: number;
  confidence: number;
  is_active: boolean;
  is_promoted: boolean;
  times_applied: number;
  successes: number;
  created_at: string;
  updated_at: string;
};
export type Piece = {
  applied_learning_ids?: string[];
  buffer_post_ids?: Partial<Record<Channel, string>>;
  buffer_due_at?: Partial<Record<Channel, string | null>>;
  buffer_selected_channels?: Channel[] | null;
  logo_path?: string | null;
  logo_url?: string | null;
  is_sample?: boolean;
  hooks_ab?: { a: string; b: string };
  id: string;
  brand_id: string;
  trend_id: string | null;
  title: string;
  pillar: string;
  goal: string;
  format: Format;
  channels: Channel[];
  status: Status;
  assigned_agent_key: AgentKey | null;
  brief: Record<string, string>;
  script: string;
  copy_by_channel: Partial<Record<Channel, string>>;
  cta: string;
  hashtags: string[];
  design_assets: Asset[];
  video_url: string | null;
  video_thumbnail_url: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  target_date: string | null;
  published_urls: Partial<Record<Channel, string>>;
  reviewer_notes: string;
  revision_count: number;
  created_at: string;
  updated_at: string;
};
export type Review = {
  id: string;
  piece_id: string;
  reviewer_id: string | null;
  action: "approved" | "changes_requested" | "rejected" | "scheduled";
  target_agent_key: AgentKey | null;
  comment: string;
  created_at: string;
};
export type Run = {
  id: string;
  piece_id: string | null;
  brand_id: string;
  agent_key: AgentKey;
  status: "running" | "succeeded" | "failed";
  model_used: string;
  tokens_input: number;
  tokens_output: number;
  cost_usd: number;
  duration_ms: number;
  error_message: string | null;
  output_preview: string;
  output?: Record<string, unknown>;
  output_stage?: string | null;
  created_at: string;
};
export type Metric = {
  id: string;
  piece_id: string;
  channel: Channel;
  recorded_at: string;
  impressions: number;
  reach: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  leads_generated: number;
};
export type StudioData = {
  learnings?: Learning[];
  learned_events?: string[];
  pending_learning_events?: string[];
  critic_logs?: AgentCriticLog[];
  competitor_intel?: CompetitorIntel[];
  design_tokens?: BrandDesignTokens[];
  brands: Brand[];
  agents: Agent[];
  pieces: Piece[];
  trends: Trend[];
  runs: Run[];
  events: Review[];
  metrics: Metric[];
};
export type User = { email: string; role: "admin" | "supervisor" };
export type Connections = {
  gemini: boolean;
  model: string;
  cron: boolean;
  resend: boolean;
  emailReady: boolean;
  storage: string;
  publisher: string;
};
export type Action =
  | {
      type: "design";
      piece_id: string;
      brand_id: string;
      expected_updated_at: string;
      composition: import("./artDirection").Composition;
      variation: string;
      headline: string;
    }
  | {
      type: "learning";
      op: "toggle" | "pin" | "edit" | "delete";
      id: string;
      brand_id: string;
      expected_updated_at: string;
      rule_text?: string;
    }
  | {
      type: "review";
      piece_id: string;
      action: "approved" | "changes_requested" | "rejected";
      target_agent_key?: AgentKey;
      comment: string;
      expected_updated_at: string;
      video_logo_confirmed?: boolean;
      program?: boolean;
      publish_now?: boolean;
      already_approved?: boolean;
      channels?: Channel[];
      scheduled_for?: string | null;
      buffer_assets?: Partial<Record<Channel, string[]>>;
      buffer_targets?: Partial<Record<Channel, string>>;
    }
  | {
      type: "convert";
      trend_id: string;
      format: Format;
      channels: Channel[];
      goal: string;
      target_date: string;
    }
  | {
      type: "agent";
      key: AgentKey;
      is_active: boolean;
      model_name: string;
      system_prompt: string;
    }
  | {
      type: "brand";
      id: string;
      brand_md: string;
      palette: string[];
      banned_words: string[];
      approved_ctas: string[];
    }
  | {
      type: "dispatch";
      brand_id: string;
      piece_id?: string;
      agent_key: AgentKey;
      scheduled_for?: string;
    };

export type WebGroundingSource = {
  url: string;
  title: string;
  provider: "google_search" | "firecrawl" | "tavily" | "fetch_fallback";
};

export type CompetitorIntel = {
  id: string;
  brand_id: string;
  competitor_name: string;
  url: string;
  scraped_summary: {
    value_proposition?: string;
    pricing?: string;
    angles?: string[];
    weaknesses?: string[];
  };
  visual_references: {
    palette?: string[];
    typography_style?: string;
    composition?: string;
  };
  sources: string[];
  created_at: string;
  updated_at: string;
};

export type BrandDesignTokens = {
  id: string;
  brand_id: string;
  primary_colors: Record<string, string>;
  typography: {
    display_font?: string;
    body_font?: string;
    weights?: number[];
    hierarchy?: Record<string, string>;
  };
  logo_url: string | null;
  visual_rules: string;
  safe_zones: Record<
    string,
    { top: number; right: number; bottom: number; left: number }
  >;
  created_at: string;
  updated_at: string;
};

export type CriticRole =
  | AgentKey
  | "art_director"
  | "layout_coder"
  | "critic";

export type CriticEvaluation = {
  score: number;
  passed: boolean;
  uses_real_web_data: boolean;
  design_audit: {
    contrast: string;
    visual_hierarchy: string;
    text_density: string;
    ai_cliches_detected: string[];
  };
  brand_alignment: {
    follows_editorial_memory: boolean;
    follows_design_tokens: boolean;
    notes: string;
  };
  fix_instructions: string[];
};

export type AgentCriticLog = {
  id: string;
  run_id: string | null;
  brand_id: string;
  agent_role: CriticRole;
  iteration: number;
  score: number;
  passed: boolean;
  feedback: CriticEvaluation;
  web_sources_used: string[];
  created_at: string;
};

export type ArtLayoutType =
  | "editorial_split"
  | "bold_typography_card"
  | "ui_mockup_overlay"
  | "minimalist_photo_hero";

export type ArtDirectorSpec = {
  layout_type: ArtLayoutType;
  format: "1:1" | "4:5" | "9:16" | "1200x627";
  visual_hierarchy: {
    second_1: string;
    second_2: string;
    second_3: string;
  };
  composition_grid: {
    margins_px: number;
    whitespace_percent: number;
    alignment: "left" | "center" | "right" | "asymmetric";
  };
  background_asset_prompt: string;
  copy_slots: {
    eyebrow: string;
    headline: string;
    subheadline: string;
    cta: string;
  };
  web_sources_used?: string[];
};
