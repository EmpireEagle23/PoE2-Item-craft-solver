import { DEFAULT_PRICES_EXALT, PRICE_CATALOG } from '../data/poe2Data';
import { CurrencyOrOmenKey, MarketPrices } from '../types/poe2';

export interface LeagueInfo {
  Value?: string;
  IsCurrent?: boolean;
  DivinePrice?: number;
}

interface Poe2ScoutCurrencyItem {
  Text?: string;
  CurrentPrice?: number;
  PriceLogs?: { Price?: number }[];
}

interface Poe2ScoutCategoryPage {
  CurrentPage?: number;
  Pages?: number;
  Items?: Poe2ScoutCurrencyItem[];
}

export function getDefaultMarketPrices(baseCostExalt = 8): MarketPrices {
  return {
    league: 'Conquerors of Wraeclast',
    divineToExalt: DEFAULT_PRICES_EXALT.divine,
    pricesExalt: { ...DEFAULT_PRICES_EXALT },
    baseCostExalt,
    source: 'default',
    syncNote: 'Calibrated PoE 2 ratios loaded (sync live anytime via poe2scout).',
  };
}

export async function syncWithPoe2Scout(current: MarketPrices): Promise<MarketPrices> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const baseEndpoints = ['/api/poe2scout', 'https://api.poe2scout.com'];
    let leaguesData: LeagueInfo[] | null = null;
    let workingBase = '';

    for (const baseUrl of baseEndpoints) {
      try {
        const res = await fetch(`${baseUrl}/poe2/Leagues`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json) && json.length > 0) {
            leaguesData = json;
            workingBase = baseUrl;
            break;
          }
        }
      } catch {
        // try next endpoint
      }
    }

    if (!workingBase || !leaguesData) {
      throw new Error('Could not reach poe2scout /poe2/Leagues');
    }

    const currentLeagueObj =
      leaguesData.find((l) => l.IsCurrent) ?? leaguesData[0];
    const activeLeague = currentLeagueObj?.Value ?? current.league;
    const leagueDivine = currentLeagueObj?.DivinePrice;

    const categories = ['currency', 'essences', 'ritual', 'abyss', 'verisium', 'delirium', 'breach', 'incursion'];
    const updatedPrices: Record<CurrencyOrOmenKey, number> = { ...current.pricesExalt };
    let matchedCount = 0;

    // Collect median/average prices for grouped categories (e.g. Greater/Perfect Essences)
    const greaterEssencePrices: number[] = [];
    const perfectEssencePrices: number[] = [];

    for (const cat of categories) {
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages && page <= 5) {
        const url = `${workingBase}/poe2/Leagues/${encodeURIComponent(
          activeLeague
        )}/Currencies/ByCategory?category=${cat}&page=${page}`;
        try {
          const res = await fetch(url, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) break;
          const payload = (await res.json()) as Poe2ScoutCategoryPage;
          totalPages = payload.Pages ?? 1;
          for (const item of payload.Items ?? []) {
            const name = (item.Text ?? '').trim();
            const price = item.CurrentPrice ?? item.PriceLogs?.[0]?.Price;
            if (!name || typeof price !== 'number' || price <= 0) continue;

            const lower = name.toLowerCase();
            if (lower.startsWith('greater essence of')) greaterEssencePrices.push(price);
            if (lower.startsWith('perfect essence of')) perfectEssencePrices.push(price);

            for (const entry of PRICE_CATALOG) {
              if (!entry.poe2ScoutId) continue;
              if (lower === entry.poe2ScoutId.toLowerCase()) {
                updatedPrices[entry.key] = Number(price.toFixed(2));
                matchedCount++;
              }
            }
          }
        } catch {
          break;
        }
        page++;
      }
    }

    const median = (arr: number[]) => {
      if (arr.length === 0) return undefined;
      const s = arr.slice().sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)];
    };

    const gEssMed = median(greaterEssencePrices);
    const pEssMed = median(perfectEssencePrices);
    if (gEssMed !== undefined) {
      updatedPrices.greater_essence = Number(gEssMed.toFixed(2));
      matchedCount++;
    }
    if (pEssMed !== undefined) {
      updatedPrices.perfect_essence = Number(pEssMed.toFixed(2));
      matchedCount++;
    }

    if (typeof leagueDivine === 'number' && leagueDivine > 0) {
      updatedPrices.divine = Number(leagueDivine.toFixed(1));
    }
    updatedPrices.exalted = 1.0;

    return {
      ...current,
      league: activeLeague,
      divineToExalt: updatedPrices.divine,
      pricesExalt: updatedPrices,
      source: 'poe2scout',
      lastSyncedAt: new Date().toLocaleTimeString(),
      syncNote: `Synced ${matchedCount} live prices for "${activeLeague}" via api.poe2scout.com.`,
    };
  } catch (err) {
    return {
      ...current,
      source: current.source === 'custom' ? 'custom' : 'default',
      syncNote: `Live poe2scout sync unavailable (${err instanceof Error ? err.message : 'network error'}). Using local ratios.`,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
