import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { packKey } from "../core/backup.mjs";
import { PACK_INDEX, loadPack, type PackMeta } from "./packs";
import type { Pack } from "./types";

export const PACK_ERROR = "攻略数据加载失败，请刷新重试。";

// Imports are cached by the browser. Publish each requested group atomically,
// in catalog order, even when storage and navigation finish out of order.
export function useBuiltinPacks(gameId: string, fullCatalog: boolean) {
  const [builtins, setBuiltins] = useState<Pack[]>([]);
  const builtinsRef = useRef<Pack[]>([]);
  const [failed, setFailed] = useState(false);
  const required = useMemo(
    () =>
      fullCatalog
        ? PACK_INDEX
        : PACK_INDEX.filter((meta) => meta.game.id === gameId),
    [gameId, fullCatalog],
  );

  const ensureBuiltins = useCallback(async (entries: PackMeta[]) => {
    const cached = new Set(builtinsRef.current.map(packKey));
    const missing = entries.filter((meta) => !cached.has(packKey(meta)));
    if (missing.length) {
      const loaded = await Promise.all(missing.map(loadPack));
      const byKey = new Map(
        [...builtinsRef.current, ...loaded].map((p) => [packKey(p), p]),
      );
      if (byKey.size !== builtinsRef.current.length) {
        const merged = PACK_INDEX.flatMap((m) => byKey.get(packKey(m)) ?? []);
        builtinsRef.current = merged;
        setBuiltins(merged);
      }
    }
    return builtinsRef.current;
  }, []);

  useEffect(() => {
    let current = true;
    setFailed(false);
    void ensureBuiltins(required).catch(() => {
      if (current) setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [required, ensureBuiltins]);

  const ready = useMemo(() => {
    const loaded = new Set(builtins.map(packKey));
    return required.every((m) => loaded.has(packKey(m)));
  }, [builtins, required]);
  return { builtins, builtinsRef, ensureBuiltins, ready, failed };
}
