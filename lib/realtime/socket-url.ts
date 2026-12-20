import { API_BASE_URL } from '@/constants/api';

/**
 * Socket.io connects to the HTTP origin of the API (same host as REST).
 */
export function getSocketHttpOrigin(): string {
  try {
    const u = new URL(API_BASE_URL);
    return `${u.protocol}//${u.host}`;
  } catch {
    return API_BASE_URL.replace(/\/$/, '');
  }
}
