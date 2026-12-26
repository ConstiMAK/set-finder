import { detectCards, type DetectedCard, type RgbaImage } from "./detect";
import { loadOpenCv } from "./opencv";

export interface DetectRequest {
  id: number;
  image: RgbaImage;
}

export type DetectResponse = { id: number; cards: DetectedCard[] } | { id: number; error: string };

// Start loading right away, while the user is still taking the photo.
const openCv = loadOpenCv();
openCv.catch(() => {}); // Reported with the first request.

self.addEventListener("message", async (event: MessageEvent<DetectRequest>) => {
  const { id, image } = event.data;
  let response: DetectResponse;
  try {
    response = { id, cards: detectCards(await openCv, image) };
  } catch (error) {
    response = { id, error: String(error) };
  }
  self.postMessage(response);
});
