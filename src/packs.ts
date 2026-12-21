import type { Pack } from "./types";
import index from "./catalog-index.json";

export interface PackMeta {
  id: string;
  revision: number;
  synthetic: boolean;
  game: { id: string; title: string; aliases: string[] };
  release: { id: string; label: string; locale: string };
  routes: { id: string; safeLabel: string; requiredEndingIds: string[] }[];
  endings: { id: string; safeLabel: string }[];
  file: string;
}

export const PACK_INDEX = (index as unknown as { packs: PackMeta[] }).packs;

const packModules = import.meta.glob<Pack>("../data/**/*.route.json", {
  eager: false,
  import: "default",
});

export function loadPack(meta: PackMeta): Promise<Pack> {
  const loader = packModules[meta.file];
  if (!loader) throw new Error(`找不到攻略数据：${meta.file}`);
  return loader();
}

export function loadAllPacks(): Promise<Pack[]> {
  return Promise.all(PACK_INDEX.map((meta) => loadPack(meta)));
}
