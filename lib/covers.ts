async function scale(bmp: ImageBitmap): Promise<Blob | null> {
  const w = Math.min(400, bmp.width);
  const h = Math.round(bmp.height * (w / bmp.width));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  return new Promise(r => c.toBlob(r, "image/jpeg", 0.8));
}

export async function makeCover(file: File): Promise<Blob | null> {
  try {
    const name = file.name.toLowerCase();
    if (file.type.startsWith("image/")) return await scale(await createImageBitmap(file));
    if (name.endsWith(".epub")) {
      const ePub = (await import("epubjs")).default;
      const b = ePub(await file.arrayBuffer(), { openAs: "binary" });
      const u = await b.coverUrl();
      if (!u) return null;
      return await scale(await createImageBitmap(await (await fetch(u)).blob()));
    }
    if (name.endsWith(".pdf")) {
      const pdfjs: any = await import("pdfjs-dist/build/pdf");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const page = await doc.getPage(1);
      const v = page.getViewport({ scale: 400 / page.getViewport({ scale: 1 }).width });
      const c = document.createElement("canvas");
      c.width = v.width; c.height = v.height;
      await page.render({ canvasContext: c.getContext("2d")!, viewport: v }).promise;
      return await new Promise(r => c.toBlob(r, "image/jpeg", 0.8));
    }
  } catch {}
  return null;
}
