export type ChatGPTQuotaWindow = {
  usedPercent: number;
  remainingPercent: number;
  limitWindowSeconds: number | null;
  resetAt: number | null;
  resetAfterSeconds: number | null;
  windowLabel: string;
};

export type ChatGPTQuotaLimitItem = {
  id: string;
  title: string;
  allowed: boolean;
  limitReached: boolean;
  primaryWindow: ChatGPTQuotaWindow | null;
  secondaryWindow: ChatGPTQuotaWindow | null;
};

export type ChatGPTQuotaCredits = {
  hasCredits: boolean;
  unlimited: boolean;
  balance: number | null;
  overageLimitReached: boolean;
};

export type ChatGPTQuotaRateLimitAlert = {
  model?: string;
  message?: string;
  resetAt: number | null;
  recordedAt: number;
};

export type ChatGPTLocalSentRecord = {
  timestamp: number;
  model?: string;
};

export type ChatGPTQuotaLocalActivity = {
  last3h: number;
  last5h: number;
  last24h: number;
};

export type ChatGPTQuotaSnapshot = {
  planType: string | null;
  mainLimit: ChatGPTQuotaLimitItem | null;
  additionalLimits: ChatGPTQuotaLimitItem[];
  codeReviewLimit: ChatGPTQuotaLimitItem | null;
  credits: ChatGPTQuotaCredits | null;
  rateLimitAlert: ChatGPTQuotaRateLimitAlert | null;
  localActivity: ChatGPTQuotaLocalActivity;
  updatedAt: number | null;
  source: 'wham' | 'rate_limit' | 'local' | 'empty';
};
