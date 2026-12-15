import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchJson, type JsonFetchResponse } from '../../common/http/fetch-json';
import { RateLimiterService } from './rate-limiter.service';

const STATIC_MAP_URL = 'https://maps.googleapis.com/maps/api/staticmap';
const EARTH_RADIUS_KM = 6371;
const CIRCLE_POINTS = 48;
const MAX_CACHE_SIZE = 200;
/** Brand green; Static Maps wants 0xRRGGBBAA. */
const STROKE = '0x2f7d4fff';
const FILL = '0x2f7d4f33';

/** Muted dark palette so the map sits in a dark page. */
const DARK_STYLES = [
  'element:geometry|color:0x242f3e',
  'element:labels.text.stroke|color:0x242f3e',
  'element:labels.text.fill|color:0x9aa5b1',
  'feature:road|element:geometry|color:0x38414e',
  'feature:water|element:geometry|color:0x17263c',
  'feature:poi|visibility:off',
];

/** Points of a circle on the globe, as `lat,lng` pairs. */
export function circlePath(latitude: number, longitude: number, radiusKm: number): string[] {
  const lat = (latitude * Math.PI) / 180;
  const lng = (longitude * Math.PI) / 180;
  const d = radiusKm / EARTH_RADIUS_KM;
  const points: string[] = [];
  for (let i = 0; i <= CIRCLE_POINTS; i++) {
    const bearing = (2 * Math.PI * i) / CIRCLE_POINTS;
    const pLat = Math.asin(
      Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(bearing),
    );
    const pLng =
      lng +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(lat),
        Math.cos(d) - Math.sin(lat) * Math.sin(pLat),
      );
    points.push(`${((pLat * 180) / Math.PI).toFixed(5)},${((pLng * 180) / Math.PI).toFixed(5)}`);
  }
  return points;
}

/**
 * Draws a welper's travel circle with Google's Static Maps API. The key stays
 * on the server; apps get a finished picture.
 */
@Injectable()
export class ServiceAreaMapService {
  private readonly logger = new Logger(ServiceAreaMapService.name);
  private readonly cache = new Map<string, string>();
  private readonly apiKey: string;

  constructor(
    private readonly config: ConfigService,
    private readonly rateLimiter: RateLimiterService,
  ) {
    this.apiKey = this.config.get<string>('GOOGLE_MAPS_API_KEY', '');
  }

  async render(
    latitude: number,
    longitude: number,
    radiusKm: number,
    dark: boolean,
  ): Promise<string> {
    // ~100 m precision is plenty for a picture and keeps the cache useful.
    const lat = Number(latitude.toFixed(3));
    const lng = Number(longitude.toFixed(3));
    const key = `${lat},${lng},${radiusKm},${dark ? 'd' : 'l'}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const url = new URL(STATIC_MAP_URL);
    url.searchParams.set('size', '640x300');
    url.searchParams.set('scale', '2');
    url.searchParams.set('format', 'png');
    url.searchParams.set(
      'path',
      [`color:${STROKE}`, `fillcolor:${FILL}`, 'weight:2', ...circlePath(lat, lng, radiusKm)].join('|'),
    );
    url.searchParams.set('markers', `color:green|${lat},${lng}`);
    if (dark) for (const style of DARK_STYLES) url.searchParams.append('style', style);
    url.searchParams.set('key', this.apiKey);

    await this.rateLimiter.waitForSlot();
    let res: JsonFetchResponse;
    try {
      res = await fetchJson(url.toString(), { signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      this.logger.error(`Static map request failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Map is not available right now');
    }
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) {
      // Usually the Static Maps API is not enabled for the key; Google says why.
      const reason = type.startsWith('text/') ? (await res.text()).slice(0, 200) : type;
      this.logger.error(`Static map HTTP ${res.status}: ${reason}`);
      throw new ServiceUnavailableException('Map is not available right now');
    }
    const image = `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;

    if (this.cache.size >= MAX_CACHE_SIZE) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, image);
    return image;
  }
}
