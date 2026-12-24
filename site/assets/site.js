document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-year]").forEach((element) => {
    element.textContent = String(new Date().getFullYear());
  });

  const grid = document.querySelector("[data-gallery-grid]");
  if (!grid) return;
  const empty = document.querySelector("[data-gallery-empty]");

  fetch("/api/gallery", { headers: { accept: "application/json" }, cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Gallery unavailable");
      return response.json();
    })
    .then((data) => {
      const photos = Array.isArray(data.photos) ? data.photos : [];
      if (!photos.length) return;
      if (empty) empty.remove();
      for (const photo of photos) {
        const figure = document.createElement("figure");
        figure.className = "gallery-item";
        const image = document.createElement("img");
        image.src = `/api/gallery/${encodeURIComponent(photo.id)}/image`;
        image.alt = photo.alt_text || "";
        image.loading = "lazy";
        image.width = photo.width_px || 1200;
        image.height = photo.height_px || 900;
        const caption = document.createElement("figcaption");
        caption.textContent = photo.caption || "";
        figure.append(image, caption);
        grid.append(figure);
      }
    })
    .catch(() => {
      // Keep the translated empty-state message if the public gallery API is not configured yet.
    });
});
