import { apiUrl } from '@/constants/api';
import { isWebAuthEnvironment } from '@/lib/auth/web-auth';

import { apiFailureFromResponseJson, PlizApiError } from './types';
import type { ReportContentBody } from './reports';

export type BegComment = {
  id: string;
  begId: string;
  parentId?: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    avatarUrl?: string | null;
    avatarColor?: string | null;
  };
};

export type BegCommentList = {
  comments: BegComment[];
  commentCount: number;
};

function authHeaders(accessToken?: string | null): Record<string, string> {
  return {
    Accept: 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }
}

export async function listBegComments(
  begId: string,
  accessToken?: string | null
): Promise<BegCommentList> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/comments`), {
    headers: authHeaders(accessToken),
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
  });
  const json = await readJson(res);
  const data = json as {
    success?: boolean;
    data?: { comments?: BegComment[]; commentCount?: number };
  };
  if (!res.ok || data.success !== true || !data.data) {
    throw apiFailureFromResponseJson(json, res.status);
  }
  const comments = data.data.comments ?? [];
  return {
    comments,
    commentCount: data.data.commentCount ?? comments.length,
  };
}

export async function createBegComment(
  accessToken: string,
  begId: string,
  body: string,
  parentId?: string | null
): Promise<BegComment> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/comments`), {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
    body: JSON.stringify(parentId ? { body, parentId } : { body }),
  });
  const json = await readJson(res);
  const data = json as { success?: boolean; data?: { comment?: BegComment } };
  if (!res.ok || data.success !== true || !data.data?.comment) {
    throw apiFailureFromResponseJson(json, res.status);
  }
  return data.data.comment;
}

export async function updateBegComment(
  accessToken: string,
  begId: string,
  commentId: string,
  body: string
): Promise<BegComment> {
  const res = await fetch(
    apiUrl(`/api/begs/${encodeURIComponent(begId)}/comments/${encodeURIComponent(commentId)}`),
    {
      method: 'PATCH',
      headers: {
        ...authHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      credentials: isWebAuthEnvironment() ? 'include' : 'omit',
      body: JSON.stringify({ body }),
    }
  );
  const json = await readJson(res);
  const data = json as { success?: boolean; data?: { comment?: BegComment } };
  if (!res.ok || data.success !== true || !data.data?.comment) {
    throw apiFailureFromResponseJson(json, res.status);
  }
  return data.data.comment;
}

export async function deleteBegComment(
  accessToken: string,
  begId: string,
  commentId: string
): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/begs/${encodeURIComponent(begId)}/comments/${encodeURIComponent(commentId)}`),
    {
      method: 'DELETE',
      headers: authHeaders(accessToken),
      credentials: isWebAuthEnvironment() ? 'include' : 'omit',
    }
  );
  const json = await readJson(res);
  const data = json as { success?: boolean };
  if (!res.ok || data.success !== true) {
    throw apiFailureFromResponseJson(json, res.status);
  }
}

export async function reportBegComment(
  accessToken: string,
  begId: string,
  commentId: string,
  body: ReportContentBody
): Promise<void> {
  const res = await fetch(
    apiUrl(
      `/api/begs/${encodeURIComponent(begId)}/comments/${encodeURIComponent(commentId)}/report`
    ),
    {
      method: 'POST',
      headers: {
        ...authHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      credentials: isWebAuthEnvironment() ? 'include' : 'omit',
      body: JSON.stringify(body),
    }
  );
  const json = await readJson(res);
  const data = json as { success?: boolean };
  if (!res.ok || data.success !== true) {
    throw apiFailureFromResponseJson(json, res.status);
  }
}
