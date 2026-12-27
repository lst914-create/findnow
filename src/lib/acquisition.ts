const sources = {
  google: ["google.com","www.google.com","google.co.kr","www.google.co.kr"],
  naver: ["search.naver.com","m.search.naver.com"],
  daum: ["search.daum.net","m.search.daum.net"],
  bing: ["bing.com","www.bing.com"],
};

export function firstSource(referrer: string) {
  if (!referrer) return "direct";
  try {
    const url = new URL(referrer);
    if (/^https?:$/.test(url.protocol)) {
      return Object.entries(sources).find(([,hosts]) => hosts.includes(url.hostname))?.[0] ?? "other";
    }
  } catch {}
  return "other";
}

export function acquisition(value?: string) {
  return value && [...Object.keys(sources),"direct","other"].includes(value) ? value : "unattributed";
}
