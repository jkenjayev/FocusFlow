import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { NetworkError, type HttpClient, type HttpRequest, type HttpResponse } from './http';

/**
 * Uses Tauri's native HTTP plugin: the Notion API sends no CORS headers, so a plain
 * webview fetch would be blocked. The plugin's capability scope only allows api.notion.com.
 */
export class TauriHttpClient implements HttpClient {
  async request(req: HttpRequest): Promise<HttpResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 20_000);
    try {
      const res = await tauriFetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: controller.signal,
      });
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
      return { status: res.status, headers, text: await res.text() };
    } catch (e) {
      throw new NetworkError(e instanceof Error ? e.message : 'Network request failed');
    } finally {
      clearTimeout(timer);
    }
  }
}
