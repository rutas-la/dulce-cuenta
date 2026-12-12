import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { SqlDb } from '../data/db';
import { DEFAULT_SETTINGS, Repo, Settings } from '../data/repo';
import { costAll, RecipeCost } from '../domain/costing';
import { todayISO } from '../domain/dates';
import { Ingredient, Order, OrderItem, Recipe, RecipeLine } from '../domain/types';
import { isProActive, onProChange } from '../services/billing';
import { openRepo } from '../services/database';
import { maybeSeedDemo } from '../services/demo';

interface AppValue {
  repo: Repo;
  db: SqlDb;
  settings: Settings;
  ingredients: Ingredient[];
  recipes: Recipe[];
  lines: RecipeLine[];
  orders: Order[];
  items: OrderItem[];
  costs: Map<string, RecipeCost>;
  today: string;
  isPro: boolean;
  reload(): Promise<void>;
  saveSettings(p: Partial<Settings>): Promise<void>;
  setPro(v: boolean): void;
}

const Ctx = createContext<AppValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [handle, setHandle] = useState<{ repo: Repo; db: SqlDb } | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [data, setData] = useState({
    ingredients: [] as Ingredient[],
    recipes: [] as Recipe[],
    lines: [] as RecipeLine[],
    orders: [] as Order[],
    items: [] as OrderItem[],
  });
  const [isPro, setPro] = useState(false);
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState(todayISO());

  const reload = useCallback(async () => {
    if (!handle) return;
    const { repo } = handle;
    const [s, ingredients, recipes, lines, orders, items] = await Promise.all([
      repo.getSettings(),
      repo.listIngredients(),
      repo.listRecipes(),
      repo.listLines(),
      repo.listOrders(),
      repo.listItems(),
    ]);
    setSettings(s);
    setData({ ingredients, recipes, lines, orders, items });
    setToday(todayISO());
  }, [handle]);

  useEffect(() => {
    if (!handle) openRepo().then(setHandle);
  }, [handle]);

  useEffect(() => {
    if (!handle) return;
    (async () => {
      await maybeSeedDemo(handle.repo);
      await reload();
      setReady(true);
      setPro(await isProActive());
    })();
    return onProChange(setPro);
  }, [handle, reload]);

  // "Hoy", "Mañana" and late orders depend on the date: refresh at midnight and when the app comes back
  useEffect(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const t = setTimeout(() => setToday(todayISO()), next.getTime() - now.getTime());
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setToday(todayISO()));
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [today]);

  const costs = useMemo(
    () => costAll(data.recipes, data.lines, data.ingredients, { hourlyRate: settings.hourlyRate, ovenRate: settings.ovenRate, roundTo: settings.roundTo }),
    [data, settings.hourlyRate, settings.ovenRate, settings.roundTo],
  );

  const value = useMemo<AppValue | null>(
    () =>
      handle
        ? {
            repo: handle.repo,
            db: handle.db,
            settings,
            ...data,
            costs,
            today,
            isPro,
            reload,
            saveSettings: async (p) => setSettings(await handle.repo.saveSettings(p)),
            setPro,
          }
        : null,
    [handle, settings, data, costs, today, isPro, reload],
  );

  if (!value || !ready) return null; // native splash stays until local data is loaded
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppProvider');
  return v;
}
