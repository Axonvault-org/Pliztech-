import { apiUrl } from '@/constants/api';
import { isWebAuthEnvironment } from '@/lib/auth/web-auth';

import { apiFailureFromResponseJson, PlizApiError } from './types';

export const REPORT_CATEGORIES = [
  'sensitive_information',
  'offensive_language',
  'harassment',
  'hate_speech',
  'sexual_content',
  'fraud',
  'spam',
  'other',
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export type ReportContentBody = {
  category: ReportCategory;
  reason?: string;
};

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  sensitive_information: 'Sharing personal or sensitive information',
  offensive_language: 'Offensive or abusive language',
  harassment: 'Harassment or threats',
  hate_speech: 'Hate speech or discrimination',
  sexual_content: 'Inappropriate or sexually explicit content',
  fraud: 'Fraudulent or misleading content',
  spam: 'Spam or suspicious activity',
  other: 'Other',
};

async function postReport(
  accessToken: string,
  path: string,
  body: ReportContentBody
): Promise<{ id: string }> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
    body: JSON.stringify(body),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean; data?: { id?: string } };
  if (!res.ok || data.success !== true || !data.data?.id) {
    throw apiFailureFromResponseJson(json, res.status);
  }

  return { id: data.data.id };
}

export function reportBeg(
  accessToken: string,
  begId: string,
  body: ReportContentBody
): Promise<{ id: string }> {
  return postReport(accessToken, `/api/reports/beg/${encodeURIComponent(begId)}`, body);
}

export function reportUser(
  accessToken: string,
  userId: string,
  body: ReportContentBody
): Promise<{ id: string }> {
  return postReport(accessToken, `/api/reports/user/${encodeURIComponent(userId)}`, body);
}

export function reportStory(
  accessToken: string,
  storyId: string,
  body: ReportContentBody
): Promise<{ id: string }> {
  return postReport(accessToken, `/api/reports/story/${encodeURIComponent(storyId)}`, body);
}
