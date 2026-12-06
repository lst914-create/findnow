/** Client-side image conversion shared by community and apartment discussion uploads. */
export async function convertImageToWebP(
  file: File,
  maxWidth = 1280,
  maxHeight = 1280,
  quality = 0.82,
  maxBytes = 700 * 1024,
): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("이미지 파일만 업로드할 수 있습니다.");
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("이미지를 읽는 중 오류가 발생했습니다."));
      element.src = imageUrl;
    });
    const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
    let width = Math.max(1, Math.round(image.width * scale));
    let height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("캔버스 컨텍스트를 생성할 수 없습니다.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    let outputQuality = quality;
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0, width, height);
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", outputQuality));
      if (!blob || blob.type !== "image/webp") throw new Error("이 브라우저에서 WEBP 변환을 지원하지 않습니다. 최신 브라우저에서 다시 시도해 주세요.");
      if (blob.size <= maxBytes) break;
      if (outputQuality > 0.48) outputQuality = Math.max(0.48, outputQuality - 0.08);
      else { width = Math.max(1, Math.round(width * 0.85)); height = Math.max(1, Math.round(height * 0.85)); }
    }
    if (!blob || blob.type !== "image/webp" || blob.size > maxBytes) throw new Error("사진을 목표 용량으로 줄이지 못했습니다. 더 작은 사진을 선택해 주세요.");
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("WEBP 사진을 읽지 못했습니다."));
      reader.onerror = () => reject(new Error("변환한 WEBP 사진을 읽지 못했습니다."));
      reader.readAsDataURL(blob);
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function formatDataUrlSize(dataUrl: string): string {
  const head = dataUrl.indexOf(",") + 1;
  const bytes = Math.round(((dataUrl.length - head) * 3) / 4);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
