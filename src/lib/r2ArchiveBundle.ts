import { gunzipSync, gzipSync } from "node:zlib";

/**
 * 전국 집계용 읽기 묶음.
 *
 * 집계는 매일 단지·연도별 거래 파일 십수만 개를 읽는데, 하루 사이에 바뀌는 것은 그중 일부다.
 * 시군구마다 읽은 원문을 묶음 하나로 남겨 두고, 다음에는 목록의 ETag가 달라진 파일만 다시 받는다.
 * 묶음은 언제든 버려도 되는 사본이라, 없거나 깨졌으면 원본을 전부 다시 읽는다.
 */
export interface BundleStore {
  get(key: string): Promise<Buffer | null>;
  put(key: string, bytes: Buffer): Promise<void>;
}

const CACHED = /^transactions\/(apartments|unmatched|site-repairs|verified-sales)\//;
const bundleKey = (group: string) => `transactions/read-cache/v1/${group}.gz`;
const NEWLINE = 10;

export class ArchiveBundle {
  readonly stats = { reused: 0, fetched: 0, absent: 0 };
  private entries = new Map<string, { etag: string; text: Buffer }>();
  private used = new Set<string>();
  private changed = false;

  /** etags: 저장소 목록에서 얻은 파일별 ETag. 목록에 없는 파일은 요청하지 않고 없는 것으로 본다. */
  constructor(private store: BundleStore, private etags: Map<string, string>, private group: string) {}

  async open(): Promise<this> {
    try {
      const packed = await this.store.get(bundleKey(this.group));
      if (packed) this.entries = unpack(gunzipSync(packed));
    } catch (error) {
      console.warn(`[읽기 묶음] ${this.group} 묶음을 못 써서 원본을 다시 읽습니다:`, error instanceof Error ? error.message : error);
      this.entries = new Map();
    }
    return this;
  }

  async read(key: string, fetchText: () => Promise<string | null>): Promise<string | null> {
    if (!CACHED.test(key)) return fetchText();
    const etag = this.etags.get(key);
    if (!etag) {
      this.stats.absent++;
      return null;
    }
    this.used.add(key);
    const kept = this.entries.get(key);
    if (kept?.etag === etag) {
      this.stats.reused++;
      return kept.text.toString("utf8");
    }
    const text = await fetchText();
    this.stats.fetched++;
    this.changed = true;
    if (text === null) this.entries.delete(key);
    else this.entries.set(key, { etag, text: Buffer.from(text, "utf8") });
    return text;
  }

  /** 바뀐 것이 있을 때만 저장한다. 이번에 쓰지 않은 파일은 묶음에서 뺀다. */
  async close(): Promise<void> {
    for (const key of [...this.entries.keys()]) {
      if (this.used.has(key)) continue;
      this.entries.delete(key);
      this.changed = true;
    }
    if (!this.changed) return;
    try {
      await this.store.put(bundleKey(this.group), gzipSync(pack(this.entries), { level: 6 }));
    } catch (error) {
      console.warn(`[읽기 묶음] ${this.group} 저장 실패(집계에는 영향 없음):`, error instanceof Error ? error.message : error);
    }
  }
}

/** 한 파일이 두 줄: [이름, ETag, 바이트 수] 와 원문 */
function pack(entries: Map<string, { etag: string; text: Buffer }>): Buffer {
  const parts: Buffer[] = [];
  for (const [key, { etag, text }] of entries) {
    parts.push(Buffer.from(`${JSON.stringify([key, etag, text.length])}\n`, "utf8"), text, Buffer.from("\n"));
  }
  return Buffer.concat(parts);
}

function unpack(bytes: Buffer): Map<string, { etag: string; text: Buffer }> {
  const entries = new Map<string, { etag: string; text: Buffer }>();
  let at = 0;
  while (at < bytes.length) {
    const end = bytes.indexOf(NEWLINE, at);
    const [key, etag, length] = JSON.parse(bytes.toString("utf8", at, end)) as [string, string, number];
    const start = end + 1;
    if (bytes[start + length] !== NEWLINE) throw new Error("묶음 형식이 맞지 않습니다.");
    entries.set(key, { etag, text: bytes.subarray(start, start + length) });
    at = start + length + 1;
  }
  return entries;
}
