import { circlePath } from './service-area-map.service';

describe('circlePath', () => {
  const toPoint = (pair: string) => pair.split(',').map(Number) as [number, number];

  it('closes the ring', () => {
    const points = circlePath(46.8, -71.2, 25);
    expect(points[0]).toBe(points[points.length - 1]);
  });

  it('keeps every point about one radius from the centre', () => {
    const [lat, lng] = [46.8, -71.2];
    for (const pair of circlePath(lat, lng, 25)) {
      const [pLat, pLng] = toPoint(pair);
      const dLat = ((pLat - lat) * Math.PI) / 180;
      const dLng = ((pLng - lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat * Math.PI) / 180) * Math.cos((pLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      const km = 2 * 6371 * Math.asin(Math.sqrt(a));
      expect(km).toBeGreaterThan(24.9);
      expect(km).toBeLessThan(25.1);
    }
  });
});
