// 사진 줄이기: 폰 사진(수 MB)을 DB에 넣을 수 있는 작은 JPEG로 바꾼다.
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("사진을 열 수 없어")); };
    img.src = url;
  });
}

// max: 긴 변 최대 픽셀, limit: dataURL 최대 길이, square: 가운데를 정사각형으로 잘라냄
function draw(img, max, limit, square) {
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (square) {
    const m = Math.min(sw, sh);
    sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m;
  }
  let scale = Math.min(1, max / Math.max(sw, sh));
  for (let tries = 0; tries < 8; tries++) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * scale));
    c.height = Math.max(1, Math.round(sh * scale));
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    for (const q of [0.8, 0.7, 0.6, 0.5]) {
      const url = c.toDataURL("image/jpeg", q);
      if (url.length < limit) return url;
    }
    scale *= 0.8;
  }
  throw new Error("사진이 너무 커");
}

export async function shrinkPhoto(file) {
  if (!file || !/^image\//.test(file.type || "image/")) throw new Error("사진 파일이 아니야");
  const img = await loadImage(file);
  return {
    full: draw(img, 1200, 550000, false),
    thumb: draw(img, 360, 55000, true),
  };
}
