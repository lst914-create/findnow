/**
 * 찾아줘가 다시 그린 평면도.
 *
 * 건설사 도면은 저작물이라 그대로 올리지 않는다. 관리자가 도면을 보며 방의 위치·크기만 사각형으로 옮겨 적으면
 * (사실 정보), 그 배치를 우리 그림 규칙(색·벽·글씨)으로 새로 그린다. 원본 그림의 선·글씨·가구는 쓰지 않는다.
 * 화면과 서버가 함께 쓰므로 브라우저 전용·서버 전용 코드를 넣지 않는다.
 */

export const ROOM_KINDS = {
  living: { label: "거실", floor: "#ecd3a8", side: "#d9bb8a" },
  bed: { label: "침실", floor: "#f1dfbd", side: "#dcc49b" },
  kitchen: { label: "주방", floor: "#e4e9ee", side: "#c9d1d9" },
  bath: { label: "욕실", floor: "#cfe6f2", side: "#a9cde0" },
  dress: { label: "드레스룸", floor: "#efe3cf", side: "#d8c7ac" },
  entry: { label: "현관", floor: "#d9d9d6", side: "#bdbdb8" },
  balcony: { label: "발코니", floor: "#e7e5df", side: "#cfccc3" },
  utility: { label: "다용도실", floor: "#e2e2de", side: "#c6c6c0" },
  other: { label: "기타", floor: "#ebebeb", side: "#d0d0d0" },
} as const;
export type RoomKind = keyof typeof ROOM_KINDS;

/** 좌표·크기는 원본 도면 위 픽셀. 그림은 비율만 쓰고, 면적은 metersPerUnit으로 바꿔 적는다. */
export type PlanRoom = { kind: RoomKind; label: string; x: number; y: number; w: number; h: number };
export type PlanLayout = {
  version: 1;
  rooms: PlanRoom[];
  /** 1 픽셀이 몇 m인지. 전용면적으로 맞춘다. 없으면 면적 글씨를 빼고 그린다. */
  metersPerUnit?: number;
};

/** 발코니를 뺀 방 넓이 합이 전용면적이 되도록 축척을 정한다 */
export function calibrateScale(rooms: PlanRoom[], exclusiveAreaSqm: number): number | undefined {
  const pixelArea = rooms.filter((r) => r.kind !== "balcony").reduce((sum, r) => sum + r.w * r.h, 0);
  return pixelArea > 0 && exclusiveAreaSqm > 0 ? Math.sqrt(exclusiveAreaSqm / pixelArea) : undefined;
}

export function roomAreaSqm(room: PlanRoom, metersPerUnit?: number) {
  return metersPerUnit ? room.w * room.h * metersPerUnit * metersPerUnit : undefined;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * 비스듬히 내려다본(아이소메트릭) 3D 평면도를 SVG로 그린다.
 * 바닥 → 벽(먼 쪽부터) → 방 이름 순서로 그려 앞쪽 벽이 뒤쪽을 가리지 않게 낮은 높이로 자른다.
 */
export function renderPlanSvg(layout: PlanLayout, options: { title?: string; width?: number } = {}): string {
  const rooms = layout.rooms.filter((r) => r.w > 0 && r.h > 0);
  if (!rooms.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>`;
  const minX = Math.min(...rooms.map((r) => r.x));
  const minY = Math.min(...rooms.map((r) => r.y));
  const span = Math.max(...rooms.map((r) => Math.max(r.x + r.w - minX, r.y + r.h - minY)));
  const unit = 1000 / span; // 가장 긴 변을 1000으로
  const cos = Math.cos(Math.PI / 6), sin = Math.sin(Math.PI / 6);
  const wallH = 42; // 잘라 낸 벽 높이 (방 안이 보이도록 낮게)
  const P = (x: number, y: number, z = 0) => [((x - minX) - (y - minY)) * unit * cos, ((x - minX) + (y - minY)) * unit * sin - z] as const;
  const pts = (list: (readonly [number, number])[]) => list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

  const floors: string[] = [];
  const walls: { depth: number; svg: string }[] = [];
  const labels: string[] = [];
  const seen = new Set<string>();

  // 가장자리가 겹치는 두 방의 벽은 한 번만 그린다
  const edgeKey = (ax: number, ay: number, bx: number, by: number) => [ax, ay, bx, by].map((v) => Math.round(v)).join(",");
  for (const r of [...rooms].sort((a, b) => (a.x + a.y) - (b.x + b.y))) {
    const kind = ROOM_KINDS[r.kind] ?? ROOM_KINDS.other;
    const c = [P(r.x, r.y), P(r.x + r.w, r.y), P(r.x + r.w, r.y + r.h), P(r.x, r.y + r.h)];
    floors.push(`<polygon points="${pts(c)}" fill="${kind.floor}" stroke="${kind.side}" stroke-width="1"/>`);
    const edges: [number, number, number, number][] = [
      [r.x, r.y, r.x + r.w, r.y], [r.x + r.w, r.y, r.x + r.w, r.y + r.h],
      [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h],
    ];
    for (const [ax, ay, bx, by] of edges) {
      const k = edgeKey(ax, ay, bx, by);
      if (seen.has(k)) continue;
      seen.add(k);
      const q = [P(ax, ay), P(bx, by), P(bx, by, wallH), P(ax, ay, wallH)];
      walls.push({
        depth: (ax + bx) / 2 + (ay + by) / 2,
        svg: `<polygon points="${pts(q)}" fill="#f1f5f9" fill-opacity="0.7" stroke="#94a3b8" stroke-width="1"/>` +
          `<line x1="${q[3][0].toFixed(1)}" y1="${q[3][1].toFixed(1)}" x2="${q[2][0].toFixed(1)}" y2="${q[2][1].toFixed(1)}" stroke="#334155" stroke-width="3" stroke-linecap="round"/>`,
      });
    }
    const [lx, ly] = P(r.x + r.w / 2, r.y + r.h / 2);
    const area = roomAreaSqm(r, layout.metersPerUnit);
    const name = esc(r.label || kind.label);
    const small = Math.min(r.w, r.h) * unit < 160;
    labels.push(
      `<text x="${lx.toFixed(1)}" y="${(ly - (area ? 8 : -8)).toFixed(1)}" text-anchor="middle" font-size="${small ? 24 : 32}" font-weight="700" fill="#1e293b" stroke="#ffffff" stroke-width="6" paint-order="stroke">${name}</text>` +
      (area ? `<text x="${lx.toFixed(1)}" y="${(ly + 24).toFixed(1)}" text-anchor="middle" font-size="${small ? 19 : 24}" font-weight="600" fill="#475569" stroke="#ffffff" stroke-width="5" paint-order="stroke">${area.toFixed(1)}㎡</text>` : ""),
    );
  }

  const all = rooms.flatMap((r) => [P(r.x, r.y, wallH), P(r.x + r.w, r.y + r.h), P(r.x + r.w, r.y), P(r.x, r.y + r.h)]);
  const pad = 40;
  const x0 = Math.min(...all.map((p) => p[0])) - pad;
  const y0 = Math.min(...all.map((p) => p[1])) - pad - (options.title ? 60 : 0);
  const x1 = Math.max(...all.map((p) => p[0])) + pad;
  const y1 = Math.max(...all.map((p) => p[1])) + pad + 34;
  const vw = x1 - x0, vh = y1 - y0;
  const width = options.width ?? 1200;
  const font = `font-family="Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round((width * vh) / vw)}" viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}" ${font}>` +
    `<rect x="${x0}" y="${y0}" width="${vw}" height="${vh}" fill="#ffffff"/>` +
    (options.title ? `<text x="${(x0 + 24).toFixed(1)}" y="${(y0 + 50).toFixed(1)}" font-size="36" font-weight="800" fill="#0f172a">${esc(options.title)}</text>` : "") +
    floors.join("") +
    walls.sort((a, b) => a.depth - b.depth).map((w) => w.svg).join("") +
    labels.join("") +
    `<text x="${(x1 - 16).toFixed(1)}" y="${(y1 - 12).toFixed(1)}" text-anchor="end" font-size="20" fill="#94a3b8">찾아줘가 다시 그린 참고용 평면도 · 실제와 다를 수 있음</text>` +
    `</svg>`;
}

/** 저장 전에 값 범위를 확인한다 (관리자 입력이라도 서버에서 한 번 더) */
export function sanitizeLayout(value: unknown): PlanLayout | null {
  const v = value as Partial<PlanLayout> | null;
  if (!v || !Array.isArray(v.rooms) || v.rooms.length === 0 || v.rooms.length > 60) return null;
  const rooms: PlanRoom[] = [];
  for (const r of v.rooms as Partial<PlanRoom>[]) {
    const kind = (r.kind && r.kind in ROOM_KINDS ? r.kind : "other") as RoomKind;
    const nums = [r.x, r.y, r.w, r.h].map(Number);
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 20000) || nums[2] < 1 || nums[3] < 1) return null;
    rooms.push({ kind, label: String(r.label || "").slice(0, 16), x: nums[0], y: nums[1], w: nums[2], h: nums[3] });
  }
  const mpu = Number(v.metersPerUnit);
  return { version: 1, rooms, metersPerUnit: Number.isFinite(mpu) && mpu > 0 && mpu < 10 ? mpu : undefined };
}
