// The package exports a Promise. A dynamic import() would mistake the module itself for one and fail.
// OpenCV is large, so only import this file from the worker and from tests.
import opencv, { type CV } from "@techstark/opencv-js";

export async function loadOpenCv(): Promise<CV> {
  return await (opencv as unknown as CV | Promise<CV>);
}
