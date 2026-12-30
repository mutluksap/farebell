import type { SessionUser } from "@flight-radar/shared";

const SIZE = 256; // pixels on each side, shown at 80 at most

/** Their own photo, or else the one of their Google account. */
export function photoUrl({ photoUpdatedAt, image }: Pick<SessionUser, "photoUpdatedAt" | "image">): string | null {
  if (photoUpdatedAt) return `/api/me/photo?v=${Date.parse(photoUpdatedAt)}`;
  // Google gives the address of a 96 pixel picture, which is blurred on a phone.
  return image?.replace(/=s96-c$/, `=s${SIZE}-c`) ?? null;
}

/**
 * The middle of a picture, as a small JPEG. Drawing it again also leaves out what cameras write into the file, such as
 * the place. Fails for files that the browser cannot show.
 */
export async function squareJpeg(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const side = Math.min(width, height);

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, SIZE, SIZE);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No JPEG"))), "image/jpeg", 0.85),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
