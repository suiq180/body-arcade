export function createScareImageSelector({ load, base = '', random = Math.random }) {
  const images = Array.from({ length: 13 }, (_, index) =>
    `${base}assets/ghost_${String(index + 1).padStart(2, '0')}.png`);
  let previous = null;
  return {
    async select(isCurrent = () => true) {
      const candidates = images.filter(image => image !== previous);
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      if (previous) candidates.push(previous);
      for (const image of candidates) {
        if (!isCurrent()) return null;
        try {
          await load(image);
          if (!isCurrent()) return null;
          previous = image;
          return image;
        } catch (error) {
          console.warn('점프스케어 이미지 로딩 실패:', image, error);
        }
      }
      throw new Error('귀신 이미지 13장을 모두 불러오지 못했습니다.');
    }
  };
}
