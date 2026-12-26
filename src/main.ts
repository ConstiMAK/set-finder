import "./style.css";

const input = document.querySelector<HTMLInputElement>("#photo-input")!;
const photo = document.querySelector<HTMLImageElement>("#photo")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;

let photoUrl: string | undefined;

input.addEventListener("change", () => {
  const file = input.files?.[0];
  if (!file) return;

  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = URL.createObjectURL(file);
  photo.src = photoUrl;

  // Allow choosing the same file again.
  input.value = "";
});

photo.addEventListener("load", () => {
  photo.hidden = false;
  // TODO: run card detection here.
  status.textContent = "Die Kartenerkennung ist noch nicht eingebaut.";
});

photo.addEventListener("error", () => {
  photo.hidden = true;
  status.textContent = "Das Foto konnte nicht geöffnet werden.";
});
