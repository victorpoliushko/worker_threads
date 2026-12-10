import type { ManuscriptInfo, RunMode, ToolId, ToolResponse } from '../../../shared/api.ts';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Помилка сервера (${res.status})`);
  return body as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export interface ServerInfo {
  cpus: number;
  defaultThreads: number;
  cpuModel?: string;
}

export const api = {
  info: () => call<ServerInfo>('/api/info'),
  list: () => call<ManuscriptInfo[]>('/api/manuscripts'),
  upload: (title: string, text: string) => call<ManuscriptInfo>('/api/manuscripts', json('POST', { title, text })),
  loadDemos: () => call<ManuscriptInfo[]>('/api/manuscripts/demo', json('POST')),
  preview: (id: string) => call<{ text: string }>(`/api/manuscripts/${id}/text?limit=2500`),
  restore: (id: string, to: 'original' | 'training') =>
    call<ManuscriptInfo>(`/api/manuscripts/${id}/restore`, json('POST', { to })),
  remove: (id: string) => call<{ ok: boolean }>(`/api/manuscripts/${id}`, json('DELETE')),
  downloadUrl: (id: string) => `/api/manuscripts/${id}/download`,
  runTool: (tool: ToolId, manuscriptId: string | null, mode: RunMode, threads: number, params: Record<string, unknown>) =>
    call<ToolResponse>(`/api/tools/${tool}`, json('POST', { manuscriptId, mode, threads, params })),
};

/** Reads a .txt file. Tries UTF-8 first, then Windows-1251 (common for older Ukrainian files). */
export async function readTextFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1251').decode(buf);
  }
}
