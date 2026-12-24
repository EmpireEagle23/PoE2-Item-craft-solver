import { solveCraftPlan } from '../engine/solver';
import {
  CraftPlan,
  InitialCraftState,
  ItemBase,
  MarketPrices,
  TargetModSpec,
} from '../types/poe2';

export interface SolverWorkerRequest {
  requestId: number;
  base: ItemBase;
  ilvl: number;
  targets: TargetModSpec[];
  prices: MarketPrices;
  initialState?: InitialCraftState;
}

export interface SolverWorkerResponse {
  requestId: number;
  optimalPlan: CraftPlan;
  deterministicPlan: CraftPlan;
}

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const { requestId, base, ilvl, targets, prices, initialState } = event.data;
  const optimalPlan = solveCraftPlan(base, ilvl, targets, prices, 'optimal', initialState);
  const deterministicPlan = solveCraftPlan(base, ilvl, targets, prices, 'deterministic', initialState);

  const response: SolverWorkerResponse = {
    requestId,
    optimalPlan,
    deterministicPlan,
  };
  self.postMessage(response);
};
